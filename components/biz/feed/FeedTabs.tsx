// The Network feed's tabs (links, so each tab has its own address and the back button works). A short label fits phones.
import Link from "next/link";

export function FeedTabs({ base, tab, tabs }: { base: string; tab: string; tabs: ([string, string] | [string, string, string])[] }) {
  return (
    <nav aria-label="Feed sections" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex w-max gap-1 rounded-full border border-edge bg-card p-1">
        {tabs.map(([id, label, short]) => (
          <li key={id}>
            <Link href={id === "all" ? base : `${base}?tab=${id}`} aria-current={tab === id ? "page" : undefined}
              className={`inline-flex min-h-10 items-center whitespace-nowrap rounded-full px-3 text-sm font-semibold transition sm:px-4 ${tab === id ? "bg-brand text-white shadow-sm" : "text-ink hover:bg-brand-tint"}`}>{short ? <><span className="sm:hidden">{short}</span><span className="hidden sm:inline">{label}</span></> : label}</Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
