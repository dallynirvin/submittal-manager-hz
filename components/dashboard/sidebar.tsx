"use client"

import type React from "react"

import { Folder, Settings, HelpCircle, Menu, ChevronRight, User, Building2, Users } from "lucide-react"

import { Home } from "lucide-react"
import Link from "next/link"
import { useState, useEffect } from "react"
import { usePathname } from "next/navigation"
import { createBrowserClient } from "@/lib/supabase/client"
import type { Project } from "@/lib/types/submittal"
import { SidebarDropdown } from "./sidebar-dropdown"

export default function Sidebar() {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const [projects, setProjects] = useState<Project[]>([])
  const [openDropdown, setOpenDropdown] = useState<string | null>(null)
  const pathname = usePathname()

  useEffect(() => {
    fetchProjects()
  }, [])

  async function fetchProjects() {
    try {
      const supabase = createBrowserClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!user) return

      const { data: profile } = await supabase
        .from("user_profiles")
        .select("organization_id")
        .eq("id", user.id)
        .single()

      if (!profile) return

      const { data: projectsData } = await supabase
        .from("projects")
        .select("*")
        .eq("organization_id", profile.organization_id)

      if (projectsData) {
        setProjects(projectsData)
      }
    } catch (err) {
      console.error("Error fetching projects:", err)
    }
  }

  function handleNavigation() {
    setIsMobileMenuOpen(false)
    setOpenDropdown(null)
  }

  function NavItem({
    href,
    icon: Icon,
    children,
  }: {
    href: string
    icon: any
    children: React.ReactNode
  }) {
    const isActive = pathname === href || pathname.startsWith(href + "/")

    return (
      <Link
        href={href}
        onClick={handleNavigation}
        className={`flex items-center px-3 py-2 text-sm rounded-md transition-colors ${
          isActive
            ? "bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 font-medium"
            : "text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-[#1F1F23]"
        }`}
      >
        <Icon className="h-4 w-4 mr-3 flex-shrink-0" />
        {children}
      </Link>
    )
  }

  function ProjectsNavItem() {
    const isActive = pathname === "/projects" || pathname.startsWith("/projects/")

    return (
      <SidebarDropdown
        isOpen={openDropdown === "projects"}
        onOpenChange={(open) => setOpenDropdown(open ? "projects" : null)}
        direction="down"
        onHoverOpen={true}
        trigger={
          <Link
            href="/projects"
            onClick={(e) => {
              e.preventDefault()
            }}
            className={`flex items-center px-3 py-2 text-sm rounded-md transition-colors w-full ${
              isActive
                ? "bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 font-medium"
                : "text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-[#1F1F23]"
            }`}
          >
            <Folder className="h-4 w-4 mr-3 flex-shrink-0" />
            Projects
            <ChevronRight
              className="h-3 w-3 ml-auto transition-transform duration-200"
              style={{ transform: openDropdown === "projects" ? "rotate(90deg)" : "" }}
            />
          </Link>
        }
      >
        {projects.length > 0 ? (
          <div className="py-2">
            {projects.map((project) => (
              <Link
                key={project.id}
                href={`/projects/${project.id}`}
                onClick={handleNavigation}
                className="flex items-center px-6 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
              >
                {project.name}
              </Link>
            ))}
          </div>
        ) : (
          <div className="px-6 py-3 text-sm text-gray-500 dark:text-gray-400">No projects yet</div>
        )}
      </SidebarDropdown>
    )
  }

  function SettingsNavItem() {
    const isActive = pathname === "/settings" || pathname.startsWith("/settings")

    return (
      <SidebarDropdown
        isOpen={openDropdown === "settings"}
        onOpenChange={(open) => setOpenDropdown(open ? "settings" : null)}
        direction="up"
        onHoverOpen={true}
        trigger={
          <button
            className={`flex items-center px-3 py-2 text-sm rounded-md transition-colors w-full text-left ${
              isActive
                ? "bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 font-medium"
                : "text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-[#1F1F23]"
            }`}
          >
            <Settings className="h-4 w-4 mr-3 flex-shrink-0" />
            Settings
            <ChevronRight
              className="h-3 w-3 ml-auto transition-transform duration-200"
              style={{ transform: openDropdown === "settings" ? "rotate(90deg)" : "" }}
            />
          </button>
        }
      >
        <div className="py-2">
          <Link
            href="/settings?section=account"
            onClick={handleNavigation}
            className="flex items-center gap-2 px-6 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
          >
            <User className="w-4 h-4" />
            Account
          </Link>
          <Link
            href="/settings?section=organization"
            onClick={handleNavigation}
            className="flex items-center gap-2 px-6 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
          >
            <Building2 className="w-4 h-4" />
            Organization
          </Link>
          <Link
            href="/settings?section=team"
            onClick={handleNavigation}
            className="flex items-center gap-2 px-6 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
          >
            <Users className="w-4 h-4" />
            Team Management
          </Link>
        </div>
      </SidebarDropdown>
    )
  }

  return (
    <>
      <button
        type="button"
        className="lg:hidden fixed top-4 left-4 z-[70] p-2 rounded-lg bg-white dark:bg-[#0F0F12] shadow-md"
        onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
      >
        <Menu className="h-5 w-5 text-gray-600 dark:text-gray-300" />
      </button>
      <nav
        className={`
                fixed inset-y-0 left-0 z-[70] w-64 bg-white dark:bg-[#0F0F12] transform transition-transform duration-200 ease-in-out
                lg:translate-x-0 lg:static lg:w-64 border-r border-gray-200 dark:border-[#1F1F23]
                ${isMobileMenuOpen ? "translate-x-0" : "-translate-x-full"}
            `}
      >
        <div className="h-full flex flex-col">
          <Link
            href="/dashboard"
            onClick={handleNavigation}
            className="h-16 px-6 flex items-center border-b border-gray-200 dark:border-[#1F1F23]"
          >
            <span className="text-lg font-semibold text-gray-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400">
              Dashboard
            </span>
          </Link>

          <div className="flex-1 overflow-y-auto py-4 px-4">
            <div className="space-y-6">
              <div>
                <div className="px-3 mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  Overview
                </div>
                <div className="space-y-1">
                  <NavItem href="/dashboard" icon={Home}>
                    Dashboard
                  </NavItem>
                  <ProjectsNavItem />
                </div>
              </div>
            </div>
          </div>

          <div className="px-4 py-4 border-t border-gray-200 dark:border-[#1F1F23]">
            <div className="space-y-1">
              <SettingsNavItem />
              <NavItem href="/help" icon={HelpCircle}>
                Help
              </NavItem>
            </div>
          </div>
        </div>
      </nav>

      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 z-[65] lg:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}
    </>
  )
}
