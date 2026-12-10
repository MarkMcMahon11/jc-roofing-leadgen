// Money watch page body (roofer owner / supplier manager): what was checked automatically and what's waiting for them.
import type { Db, Org } from "@/lib/types";
import { moneyWatch } from "@/lib/biz/moneywatch";
import { MoneyWatchList } from "./MoneyWatchList";
import { Card } from "@/components/ui";

export function MoneyWatchPage({ db, org, now }: { db: Db; org: Org; now: number }) {
  const findings = moneyWatch(db, org, now);
  const done = db.moneyChecks.filter((c) => c.orgId === org.id).slice(-12).reverse();
  const who = (id: string) => db.users.find((u) => u.id === id)?.name ?? "";
  const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold tracking-tight">🛡️ Money watch</h1>
      <p className="mb-4 max-w-3xl text-sm text-mute">
        Every order and delivery is checked automatically, all the time.{" "}
        {org.kind === "roofer" ? "Big or repeat orders placed by your team wait here for your OK before the supplier sees them; deliveries that arrive short, swaps that cost more and jobs where materials cost more than the quote show up here too." : "Stock written off and orders that went out short show up here, so nothing is lost or billed wrong."}{" "}
        Nothing leaves this list until you verify it — and every check is recorded.
      </p>
      <MoneyWatchList findings={findings} />
      {done.length > 0 && (
        <Card title="Checked recently" className="mt-6">
          <ul className="-mx-4 divide-y divide-edge/60 text-sm">
            {done.map((c, i) => <li key={i} className="flex flex-wrap gap-x-3 px-4 py-2"><span className={c.verdict === "ok" ? "text-good" : "text-bad"}>{c.verdict === "ok" ? "✓ Verified" : "⚑ Look into it"}</span><span className="min-w-0 flex-1 truncate text-mute">{c.note ?? c.key.split("|").slice(1).join(" ")}</span><span className="text-mute">{who(c.by)} · {when(c.at)}</span></li>)}
          </ul>
        </Card>
      )}
    </>
  );
}
