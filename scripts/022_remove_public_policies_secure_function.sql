-- Migration 022: Remove {public} role policies and secure is_org_member() function
-- Applied: 2025-01-31
-- 
-- Purpose: Complete the RLS security hardening by:
-- 1. Removing duplicate {public} role policies that were less restrictive
-- 2. Securing the is_org_member() helper function against search_path attacks
--
-- Background:
-- After migration 021, we had duplicate policies - both {public} and {authenticated}
-- roles for the same operations on projects and submittals tables. The {public}
-- role policies were older, less secure versions that should have been removed.
-- Additionally, the is_org_member() SECURITY DEFINER function needed to be
-- hardened with a fixed search_path to prevent potential privilege escalation.

-- ==============================================================================
-- STEP 1: Remove duplicate {public} role policies from projects table
-- ==============================================================================

DROP POLICY IF EXISTS "Allow users to delete organization projects" ON public.projects;
DROP POLICY IF EXISTS "Allow users to insert organization projects" ON public.projects;
DROP POLICY IF EXISTS "Allow users to view organization projects" ON public.projects;
DROP POLICY IF EXISTS "Allow users to update organization projects" ON public.projects;

-- ==============================================================================
-- STEP 2: Remove duplicate {public} role policies from submittals table
-- ==============================================================================

DROP POLICY IF EXISTS "Allow users to delete organization submittals" ON public.submittals;
DROP POLICY IF EXISTS "Allow users to insert organization submittals" ON public.submittals;
DROP POLICY IF EXISTS "Allow users to view organization submittals" ON public.submittals;
DROP POLICY IF EXISTS "Allow users to update organization submittals" ON public.submittals;

-- ==============================================================================
-- STEP 3: Secure is_org_member() function against search_path attacks
-- ==============================================================================

-- Recreate the function with SET search_path to prevent malicious schema injection
CREATE OR REPLACE FUNCTION public.is_org_member(target_org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 
    FROM public.user_profiles 
    WHERE id = auth.uid() 
      AND organization_id = target_org_id
  );
$$;

-- Revoke public access and grant only to authenticated users
REVOKE ALL ON FUNCTION public.is_org_member(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_org_member(uuid) TO authenticated;

-- ==============================================================================
-- VERIFICATION QUERIES
-- ==============================================================================

-- Verify no {public} policies remain
DO $$
DECLARE
  public_policy_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO public_policy_count
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename IN ('projects', 'submittals', 'organizations')
    AND roles = '{public}';
    
  IF public_policy_count > 0 THEN
    RAISE EXCEPTION 'Found % {public} policies still remaining!', public_policy_count;
  ELSE
    RAISE NOTICE '✓ All {public} policies removed successfully';
  END IF;
END $$;

-- Verify function security settings
DO $$
DECLARE
  func_record RECORD;
BEGIN
  SELECT 
    prosecdef AS is_security_definer,
    'search_path=public, pg_temp' = ANY(proconfig) AS has_search_path
  INTO func_record
  FROM pg_proc
  WHERE proname = 'is_org_member'
    AND pronamespace = 'public'::regnamespace;
    
  IF NOT func_record.is_security_definer THEN
    RAISE EXCEPTION 'Function is not SECURITY DEFINER!';
  END IF;
  
  IF NOT func_record.has_search_path THEN
    RAISE EXCEPTION 'Function does not have SET search_path!';
  END IF;
  
  RAISE NOTICE '✓ Function is_org_member() properly secured';
END $$;

-- Final policy summary
SELECT 
  tablename,
  COUNT(*) as total_policies,
  COUNT(*) FILTER (WHERE roles = '{authenticated}') as authenticated_policies,
  COUNT(*) FILTER (WHERE roles = '{public}') as public_policies
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('projects', 'submittals', 'organizations')
GROUP BY tablename
ORDER BY tablename;
