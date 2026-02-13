import type React from "react"
import { Inter } from "next/font/google"
import "./globals.css"
import { ThemeProvider } from "@/components/theme-provider"
import { Toaster } from "@/components/ui/toaster"
import { ErrorHandler } from "@/components/error-handler"

const inter = Inter({ subsets: ["latin"] })

export const metadata = {
  title: "Dashboard",
  description: "A modern dashboard with theme switching",
    generator: 'v0.app'
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              // Suppress MetaMask/Web3 errors before React mounts
              window.addEventListener('unhandledrejection', function(event) {
                if (event.reason && 
                    (event.reason.message?.includes('MetaMask') || 
                     event.reason.message?.includes('ethereum') ||
                     event.reason.message?.includes('web3'))) {
                  event.preventDefault();
                  console.log('[v0] Suppressed Web3 library error:', event.reason.message);
                }
              });
            `,
          }}
        />
      </head>
      <body className={inter.className}>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <ErrorHandler />
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  )
}
