"use client"

import { useEffect, useState } from "react"
import { Plus, Edit2, Trash2 } from "lucide-react"
import { createBrowserClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

interface User {
  id: string
  email: string
  created_at: string
}

interface TeamMembersProps {
  organizationId?: string | null
  readonly?: boolean
}

export default function TeamMembers({ organizationId: propOrgId, readonly = false }: TeamMembersProps) {
  const [users, setUsers] = useState<User[]>([])
  const [organizationId, setOrganizationId] = useState<string | null>(propOrgId || null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isAddUserDialogOpen, setIsAddUserDialogOpen] = useState(false)
  const [isEditingUser, setIsEditingUser] = useState<User | null>(null)
  const [newUserEmail, setNewUserEmail] = useState("")
  const [editingEmail, setEditingEmail] = useState("")
  const [isSubmittingUser, setIsSubmittingUser] = useState(false)

  useEffect(() => {
    fetchTeamMembers()
  }, [propOrgId])

  async function fetchTeamMembers() {
    setIsLoading(true)
    setError(null)

    try {
      const supabase = createBrowserClient()

      let orgId = propOrgId

      // If organizationId not provided as prop, fetch from current user's profile
      if (!orgId) {
        const {
          data: { user },
        } = await supabase.auth.getUser()

        if (!user) {
          throw new Error("User not authenticated")
        }

        const { data: profile, error: profileError } = await supabase
          .from("user_profiles")
          .select("organization_id")
          .eq("id", user.id)
          .single()

        if (profileError) throw profileError

        orgId = profile.organization_id
        setOrganizationId(orgId)
      }

      if (!orgId) {
        throw new Error("No organization found")
      }

      // Fetch users for this organization
      const { data: orgUsers, error: usersError } = await supabase
        .from("user_profiles")
        .select("id, email, created_at")
        .eq("organization_id", orgId)

      if (usersError) throw usersError

      setUsers(orgUsers || [])
    } catch (err) {
      console.error("[v0] Error fetching team members:", err)
      const errorMessage = err instanceof Error ? err.message : "Failed to load team members"
      setError(errorMessage)
    } finally {
      setIsLoading(false)
    }
  }

  async function handleAddUser() {
    if (!newUserEmail.trim() || !organizationId) return

    setIsSubmittingUser(true)
    try {
      const supabase = createBrowserClient()

      // In a real app, you'd send an invitation email instead of directly creating
      // For now, this shows the structure for adding a user reference
      const { data: newUser, error } = await supabase
        .from("user_profiles")
        .insert([
          {
            email: newUserEmail.trim(),
            organization_id: organizationId,
          },
        ])
        .select()
        .single()

      if (error) throw error

      setUsers([...users, newUser as User])
      setNewUserEmail("")
      setIsAddUserDialogOpen(false)
    } catch (err) {
      console.error("[v0] Error adding user:", err)
      alert(err instanceof Error ? err.message : "Failed to add user")
    } finally {
      setIsSubmittingUser(false)
    }
  }

  async function handleSaveUserEdit() {
    if (!editingEmail.trim() || !isEditingUser || !organizationId) return

    setIsSubmittingUser(true)
    try {
      const supabase = createBrowserClient()

      const { error } = await supabase
        .from("user_profiles")
        .update({ email: editingEmail.trim() })
        .eq("id", isEditingUser.id)

      if (error) throw error

      // Update local state
      setUsers(users.map((u) => (u.id === isEditingUser.id ? { ...u, email: editingEmail } : u)))
      setIsEditingUser(null)
      setEditingEmail("")
    } catch (err) {
      console.error("[v0] Error updating user:", err)
      alert(err instanceof Error ? err.message : "Failed to update user")
    } finally {
      setIsSubmittingUser(false)
    }
  }

  async function handleDeleteUser(userId: string) {
    if (!confirm("Are you sure you want to remove this user from the organization?")) return

    try {
      const supabase = createBrowserClient()

      const { error } = await supabase.from("user_profiles").delete().eq("id", userId)

      if (error) throw error

      setUsers(users.filter((u) => u.id !== userId))
    } catch (err) {
      console.error("[v0] Error deleting user:", err)
      alert(err instanceof Error ? err.message : "Failed to remove user")
    }
  }

  if (isLoading) {
    return (
      <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 p-6">
        <div className="text-center py-8 text-gray-500 dark:text-gray-400">Loading team members...</div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 p-6">
        <div className="text-center py-8 text-red-600 dark:text-red-400">{error}</div>
      </div>
    )
  }

  return (
    <>
      <div className="bg-white dark:bg-[#1a1a1f] rounded-lg border border-gray-200 dark:border-gray-800 p-6">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h3 className="text-lg font-bold text-gray-900 dark:text-white">Team Members</h3>
            <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">Manage users in your organization</p>
          </div>
          {!readonly && (
            <Button onClick={() => setIsAddUserDialogOpen(true)} className="bg-blue-600 hover:bg-blue-700 gap-2">
              <Plus className="w-4 h-4" />
              Add User
            </Button>
          )}
        </div>

        {/* Users List */}
        {users.length > 0 ? (
          <div className="space-y-2">
            {users.map((user) => (
              <div
                key={user.id}
                className="flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-900/50 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-900 transition-colors"
              >
                <div className="flex-1">
                  <p className="font-medium text-gray-900 dark:text-white">{user.email}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Added {new Date(user.created_at).toLocaleDateString()}
                  </p>
                </div>
                {!readonly && (
                  <div className="flex items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setIsEditingUser(user)
                        setEditingEmail(user.email || "")
                      }}
                      className="text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200"
                    >
                      <Edit2 className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDeleteUser(user.id)}
                      className="text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-8 text-gray-500 dark:text-gray-400">
            {readonly ? "No team members to display." : "No team members yet. Add your first user to get started."}
          </div>
        )}
      </div>

      {/* Add User Dialog */}
      <Dialog open={isAddUserDialogOpen} onOpenChange={setIsAddUserDialogOpen}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Add Team Member</DialogTitle>
            <DialogDescription>Add a new user to your organization</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="user_email">Email Address</Label>
              <Input
                id="user_email"
                type="email"
                placeholder="user@example.com"
                value={newUserEmail}
                onChange={(e) => setNewUserEmail(e.target.value)}
                disabled={isSubmittingUser}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsAddUserDialogOpen(false)}
              disabled={isSubmittingUser}
            >
              Cancel
            </Button>
            <Button type="submit" onClick={handleAddUser} disabled={isSubmittingUser || !newUserEmail.trim()}>
              {isSubmittingUser ? "Adding..." : "Add User"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit User Dialog */}
      <Dialog open={!!isEditingUser} onOpenChange={(open) => !open && setIsEditingUser(null)}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Edit User</DialogTitle>
            <DialogDescription>Update user information</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="edit_email">Email Address</Label>
              <Input
                id="edit_email"
                type="email"
                value={editingEmail}
                onChange={(e) => setEditingEmail(e.target.value)}
                disabled={isSubmittingUser}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setIsEditingUser(null)} disabled={isSubmittingUser}>
              Cancel
            </Button>
            <Button type="submit" onClick={handleSaveUserEdit} disabled={isSubmittingUser || !editingEmail.trim()}>
              {isSubmittingUser ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
