// Tap-to-open row (native <details>, so it works without JavaScript and with the keyboard).
export function Disclosure({ summary, children, className = "", open = false }: { summary: React.ReactNode; children: React.ReactNode; className?: string; open?: boolean }) {
  return (
    <details className={`group ${className}`} open={open}>
      <summary className="flex min-h-10 cursor-pointer list-none items-start gap-2 rounded-lg hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0 flex-1">{summary}</div>
        <span aria-hidden className="mt-1 shrink-0 text-mute transition-transform group-open:rotate-90">›</span>
      </summary>
      <div className="mt-2 rounded-lg bg-slate-50 p-3 text-sm">{children}</div>
    </details>
  );
}

/** Small label / value list used inside the opened panels. */
export function Facts({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[minmax(0,9rem)_1fr] gap-x-3 gap-y-1">
      {items.map(([k, v]) => (
        <div key={k} className="contents"><dt className="text-mute">{k}</dt><dd className="min-w-0 font-medium">{v}</dd></div>
      ))}
    </dl>
  );
}
