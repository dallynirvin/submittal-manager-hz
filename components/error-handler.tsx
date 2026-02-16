"use client"

import { useEffect } from "react"

export function ErrorHandler() {
  useEffect(() => {
    // Suppress unhandled promise rejections from Web3/MetaMask libraries
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const error = event.reason
      const errorMsg = typeof error === "string" ? error : error?.message || ""

      // Suppress MetaMask and Web3 connection errors that don't affect the app
      if (
        errorMsg.includes("MetaMask") ||
        errorMsg.includes("Failed to connect") ||
        errorMsg.includes("ethereum") ||
        errorMsg.includes("wallet") ||
        errorMsg.includes("provider")
      ) {
        console.debug("[v0] Suppressed external library error:", errorMsg)
        event.preventDefault()
        return
      }

      // Log other unhandled rejections for debugging
      console.error("[v0] Unhandled promise rejection:", error)
    }

    window.addEventListener("unhandledrejection", handleUnhandledRejection)

    return () => {
      window.removeEventListener("unhandledrejection", handleUnhandledRejection)
    }
  }, [])

  return null
}
