import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { ACTIVITY_KINDS, companyActivity, type ActivityKind } from "@/lib/biz/activity";
import { clock, when } from "@/lib/format";
import { Badge, Card, Empty } from "@/components/ui";

export const metadata = { title: "Activity" };
const DAY = 86_400_000;

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ kind?: string; days?: string }> }) {
  const { db, org, user } = await requireMe("roofer", ["owner", "office"]);
  const owner = user.role === "owner";
  const sp = await searchParams;
  const kinds = ACTIVITY_KINDS.filter((k) => owner || k.value !== "money");
  const kind = kinds.some((k) => k.value === sp.kind) ? (sp.kind as ActivityKind) : undefined;
  const days = sp.days === "90" ? 90 : sp.days === "7" ? 7 : 30;
  const since = new Date(clock() - days * DAY).toISOString();
  const rows = companyActivity(db, org, { since, owner, kind });
  const label = Object.fromEntries(ACTIVITY_KINDS.map((k) => [k.value, k.label]));
  const href = (k?: string, d = days) => `/r/activity?${new URLSearchParams({ ...(k ? { kind: k } : {}), ...(d !== 30 ? { days: String(d) } : {}) })}`;
  const chip = (on: boolean) => `inline-flex min-h-10 items-center rounded-full px-3.5 text-sm font-medium ring-1 ring-inset ${on ? "bg-brand text-white ring-brand" : "bg-white text-ink ring-edge hover:bg-slate-50"}`;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Activity</h1>
        <p className="text-mute">Everything that&apos;s happened at {org.short}, newest first: jobs, materials, crew, enquiries and vans{owner ? ", and money" : ""}.</p>
      </div>
      <nav aria-label="Show" className="flex flex-wrap gap-2">
        <Link href={href()} className={chip(!kind)} aria-current={!kind ? "page" : undefined}>Everything</Link>
        {kinds.map((k) => <Link key={k.value} href={href(k.value)} className={chip(kind === k.value)} aria-current={kind === k.value ? "page" : undefined}>{k.label}</Link>)}
      </nav>
      <nav aria-label="How far back" className="flex flex-wrap gap-2 text-sm">
        {[7, 30, 90].map((d) => <Link key={d} href={href(kind, d)} className={`inline-flex min-h-10 items-center px-1 ${d === days ? "font-semibold text-ink underline" : "text-brand"}`}>Last {d} days</Link>)}
      </nav>
      <Card>
        {rows.length ? (
          <ol className="-mx-4 divide-y divide-edge text-sm">
            {rows.map((r, i) => (
              <li key={i}>
                <Link href={r.href} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 hover:bg-slate-50">
                  <Badge tone={r.kind === "money" ? "green" : r.kind === "van" ? "amber" : r.kind === "lead" ? "violet" : r.kind === "order" ? "blue" : "gray"}>{label[r.kind]}</Badge>
                  <span className="min-w-0 flex-1">{r.text}</span>
                  <span className="text-xs text-mute">{when(r.at)}{r.who ? ` · ${r.who}` : ""}</span>
                </Link>
              </li>
            ))}
          </ol>
        ) : <Empty>Nothing in the last {days} days.</Empty>}
        {rows.length >= 300 && <p className="mt-2 text-xs text-mute">Showing the latest 300. Pick a kind above to see more of one thing.</p>}
      </Card>
    </div>
  );
}
