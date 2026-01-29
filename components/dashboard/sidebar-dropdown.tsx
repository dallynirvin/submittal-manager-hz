"use client"

import type React from "react"
import { useState, useRef, useEffect } from "react"

interface SidebarDropdownProps {
  trigger: React.ReactNode
  children: React.ReactNode
  isOpen?: boolean
  onOpenChange?: (open: boolean) => void
  triggerClassName?: string
  direction?: "down" | "up"
  onHoverOpen?: boolean
  hoverDelay?: number
}

export function SidebarDropdown({
  trigger,
  children,
  isOpen: controlledIsOpen,
  onOpenChange,
  triggerClassName,
  direction = "down",
  onHoverOpen = false,
  hoverDelay = 250,
}: SidebarDropdownProps) {
  const [uncontrolledIsOpen, setUncontrolledIsOpen] = useState(false)
  const isOpen = controlledIsOpen ?? uncontrolledIsOpen
  const setIsOpen = onOpenChange ?? setUncontrolledIsOpen
  const triggerRef = useRef<HTMLDivElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const hoverTimeoutRef = useRef<NodeJS.Timeout>()

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        triggerRef.current &&
        !triggerRef.current.contains(event.target as Node) &&
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false)
      }
    }

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside)
      return () => document.removeEventListener("mousedown", handleClickOutside)
    }
  }, [isOpen, setIsOpen])

  const handleTriggerMouseEnter = () => {
    if (onHoverOpen) {
      if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current)
      hoverTimeoutRef.current = setTimeout(() => {
        setIsOpen(true)
      }, hoverDelay)
    }
  }

  const handleTriggerMouseLeave = () => {
    if (onHoverOpen) {
      if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current)
      hoverTimeoutRef.current = setTimeout(() => {
        setIsOpen(false)
      }, 100)
    }
  }

  const handleDropdownMouseEnter = () => {
    if (onHoverOpen && hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current)
    }
  }

  const handleDropdownMouseLeave = () => {
    if (onHoverOpen) {
      hoverTimeoutRef.current = setTimeout(() => {
        setIsOpen(false)
      }, 100)
    }
  }

  const positioningClasses = direction === "up" ? "bottom-[calc(100%+4px)]" : "top-[calc(100%+4px)]"
  const animationClass = direction === "up" ? "animate-slideUpFade" : "animate-slideDownFade"

  return (
    <div className="relative w-full">
      <div
        ref={triggerRef}
        onClick={() => setIsOpen(!isOpen)}
        onMouseEnter={handleTriggerMouseEnter}
        onMouseLeave={handleTriggerMouseLeave}
        className={triggerClassName}
      >
        {trigger}
      </div>

      {isOpen && (
        <div
          ref={dropdownRef}
          onMouseEnter={handleDropdownMouseEnter}
          onMouseLeave={handleDropdownMouseLeave}
          className={`absolute left-0 ${positioningClasses} w-full bg-white dark:bg-[#1a1a1f] border border-gray-200 dark:border-gray-800 rounded-md shadow-lg z-50 max-h-64 overflow-y-auto ${animationClass}`}
        >
          {children}
        </div>
      )}
    </div>
  )
}
