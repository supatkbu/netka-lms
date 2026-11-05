export function EmptyState({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-[14px] border border-dashed border-v2-border bg-v2-muted px-4 py-6 text-center text-[13px] text-v2-sub">
      {children}
    </div>
  );
}
