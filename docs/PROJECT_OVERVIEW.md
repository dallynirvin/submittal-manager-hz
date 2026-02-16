# Project Overview: Submit Manager

## What This App Does

Submit Manager is a construction project management application designed to help construction teams track and manage **submittals** - critical deliverables that must be submitted to clients or authorities before specific project milestones.

The core workflow is:
1. Users sign up and create/join an organization
2. Create projects (construction sites/jobs)
3. Add submittals to projects with:
   - An **anchor date** (when the work must be complete)
   - A **lead time** (how many days before the anchor date the submittal must be submitted)
   - The system calculates **due date** = anchor_date - lead_time
4. Track submittal status through lifecycle (Planned → Active → Pending → Approved/Rejected)
5. View organization-wide dashboard with KPIs, calendar, and filtering
6. Collaborate with team members within the organization

## Main User Flows

### Sign-Up & Onboarding
1. **Sign up** (`/auth/sign-up`) - Create account with email/password
2. **Organization setup** (`/auth/organization-setup`) - Create new organization, user becomes Admin
3. **Account setup** (`/auth/account-setup`) - Add personal details (name, phone, timezone, etc.)
4. **Dashboard** (`/dashboard`) - Land on main view

### Dashboard Usage
- View 4 KPI cards: Active, Future, Overdue, In Fulfillment submittals
- See organization-wide submittal table with filtering by:
  - Project
  - Status
  - Date range (7/30/90 days, all future, show all)
- View mini calendar with submittal counts per day
- Create submittals directly from dashboard
- Edit/delete submittals inline

### Project Management
- **Projects list** (`/projects`) - Grid of project cards with stats
- **Create project** - Multi-step wizard (basic info, timeline, additional details)
- **Project detail** (`/projects/[id]`) - Tabbed interface:
  - Submittals tab - Project-specific submittal management
  - Calendar tab - (placeholder, future feature)
  - Gantt tab - (placeholder, future feature)
  - Analytics tab - (placeholder, future feature)
  - Settings tab - Edit project details, archive, delete

### Settings & Team
- **Account settings** - Edit profile, change password
- **Organization settings** - Update org name (Admin only)
- **Team management** - View/add/edit/delete team members, assign roles

## Current Feature Scope

### Fully Implemented
- ✅ Multi-tenant organization structure
- ✅ Role-based access control (Admin, Manager, Member, Viewer)
- ✅ Submittal CRUD with automatic due date calculation
- ✅ Dashboard with filtering, KPIs, and calendar visualization
- ✅ Project management with stats tracking
- ✅ Team member management
- ✅ Settings for account, organization, and notifications preferences
- ✅ Supabase authentication with email/password
- ✅ Middleware-based route protection

### Partially Implemented / Placeholders
- ⚠️ Notification preferences UI exists but doesn't save/function
- ⚠️ Team invitations insert users directly (no email invitation flow)
- ⚠️ Project detail tabs (Calendar, Gantt, Analytics) show "coming soon"
- ⚠️ Timezone support stored but not actively used in date formatting

### Known Gaps & Future Ideas
- ❌ File attachments for submittals
- ❌ Comments/discussion threads on submittals
- ❌ Email notifications for due dates
- ❌ Export functionality (PDF, CSV)
- ❌ Activity history/audit logs
- ❌ Mobile app
- ❌ Gantt chart visualization
- ❌ Budget tracking
- ❌ Resource allocation
- ❌ Integration with external tools (Procore, BIM 360, etc.)

## Technical Philosophy

This is a **Next.js 15 App Router** application with **Supabase** as the backend. The architecture emphasizes:

1. **Server-side rendering** - Protected routes render on server with user context
2. **Client-side interactivity** - Dashboard components handle filtering, editing, and real-time updates
3. **Organization isolation** - All data queries filter by `organization_id` to ensure multi-tenancy
4. **Middleware-based auth** - Route protection and session management at the edge
5. **Type safety** - TypeScript throughout with explicit types for database entities

The app is designed to scale to hundreds of organizations with thousands of submittals each, with careful attention to query performance and data scoping.

## Target Users

- **Primary**: Construction project managers, site coordinators, general contractors
- **Secondary**: Architects, engineers, subcontractors who need submittal visibility
- **Organization size**: Small to medium teams (5-50 people per organization)
- **Use case**: Managing 5-100 active submittals per project, 1-20 concurrent projects
