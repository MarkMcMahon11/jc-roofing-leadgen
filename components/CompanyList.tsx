import Link from "next/link";
import type { Db, Org } from "@/lib/types";
import { openCompany } from "@/lib/actions";

export function CompanyList({ title, intro, orgs, stats, back = "/" }: { title: string; intro: string; orgs: Org[]; stats: (o: Org) => { label: string; value: string; tone?: "bad" | "warn" }[]; back?: string; db?: Db }) {
  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <Link href={back} className="inline-flex min-h-11 items-center text-sm text-brand">← All companies</Link>
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="mb-5 text-sm text-mute">{intro}</p>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {orgs.map((o) => (
          <li key={o.id} className="min-w-0">
            <form action={openCompany.bind(null, o.id)}>
              <button className="block w-full overflow-hidden rounded-xl border border-edge bg-card text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                <div className="flex items-center gap-3 px-4 py-3 text-white" style={{ background: o.color }}>
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/15 text-sm font-bold">{o.short.slice(0, 2).toUpperCase()}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{o.name}</span><span className="block text-xs text-white/80">{o.town}</span></span>
                  <span className="shrink-0 text-sm font-semibold">Open →</span>
                </div>
                <div className="grid grid-cols-3 divide-x divide-edge [&>div]:min-w-0">
                  {stats(o).map((s) => (
                    <div key={s.label} className="px-3 py-2.5">
                      <div className={`truncate text-base font-semibold tabular sm:text-lg ${s.tone === "bad" ? "text-bad" : s.tone === "warn" ? "text-warn" : ""}`}>{s.value}</div>
                      <div className="truncate text-[11px] uppercase tracking-wide text-mute">{s.label}</div>
                    </div>
                  ))}
                </div>
              </button>
            </form>
          </li>
        ))}
      </ul>
      <p className="mt-8 text-sm"><Link href="/legal" className="inline-flex min-h-10 items-center font-medium text-brand underline">🔒 Privacy protected · Legal &amp; privacy</Link></p>
    </main>
  );
}
