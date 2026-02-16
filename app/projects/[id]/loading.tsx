import { Skeleton } from "@/components/ui/skeleton"

export default function ProjectDetailLoading() {
  return (
    <div className="flex flex-col h-screen">
      {/* Header skeleton */}
      <div className="border-b border-gray-200 dark:border-[#1F1F23] p-6 bg-white dark:bg-[#0F0F12]">
        <div className="flex items-center justify-between gap-4">
          <div className="flex-1 space-y-3">
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-4 w-96" />
          </div>
          <Skeleton className="h-10 w-32" />
        </div>
      </div>

      {/* Tabs skeleton */}
      <div className="border-b border-gray-200 dark:border-[#1F1F23] px-6 py-4 bg-white dark:bg-[#0F0F12] flex gap-4">
        {[1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-6 w-24" />
        ))}
      </div>

      {/* Content skeleton */}
      <div className="flex-1 overflow-auto bg-gray-50 dark:bg-[#0F0F12] p-6">
        <div className="space-y-4 max-w-5xl">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-32 w-full rounded-lg" />
          ))}
        </div>
      </div>
    </div>
  )
}
