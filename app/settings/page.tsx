import type { Metadata } from "next"
import Settings from "@/components/dashboard/settings"
import DashboardLayout from "@/components/dashboard/layout"

export const metadata: Metadata = {
  title: "Settings",
  description: "Manage your account and application settings",
}

export default function SettingsPage() {
  return (
    <DashboardLayout>
      <Settings />
    </DashboardLayout>
  )
}
