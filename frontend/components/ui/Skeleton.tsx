// Shared loading-skeleton primitive (NETKA_IMPROVEMENT.md §3.1) — every page
// audited so far hand-rolled its own `<div>กำลังโหลด...</div>` loading state.
// That plain-text loading message is kept as the accessible label (via
// `role="status"`/aria-live, same convention already used across the app,
// e.g. catalog/page.tsx), the animated bars are a purely visual improvement
// layered on top — never the only signal a page is loading.
export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-gray-200 ${className}`} />;
}

// A handful of stacked skeleton rows — the shape most loading states in this
// app need (a card/table about to be filled with rows of real data), so
// callers don't each re-derive their own row count/height.
export function SkeletonRows({ count = 4, className = "" }: { count?: number; className?: string }) {
  return (
    <div className={`flex flex-col gap-2.5 ${className}`} role="status" aria-live="polite">
      <span className="sr-only">กำลังโหลดข้อมูล...</span>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className="h-4 w-full" />
      ))}
    </div>
  );
}

// Grid of card-shaped skeletons — same visual footprint as the KPI/stat card
// rows used on dashboard/admin/executive/manager pages.
export function SkeletonCards({ count = 4, className = "" }: { count?: number; className?: string }) {
  return (
    <div className={`grid grid-cols-2 md:grid-cols-4 gap-4 ${className}`} role="status" aria-live="polite">
      <span className="sr-only">กำลังโหลดข้อมูล...</span>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="rounded-2xl p-4 border border-gray-200 bg-white">
          <Skeleton className="h-3 w-2/3 mb-3" />
          <Skeleton className="h-6 w-1/2" />
        </div>
      ))}
    </div>
  );
}
