"use client";

import { Jump, jumpHref } from "@/components/admin/Jump";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, Search, Undo2 } from "lucide-react";
import { Badge, Button, Card, CardHeader, Empty, PageHeader, Segmented, Stat } from "@/components/admin/ui";
import { checkFinding } from "@/lib/ops/clock";
import { gbp } from "@/lib/ops/format";
import { checkedFindings, KIND_LABEL, moneyWatch, type MoneyFinding } from "@/lib/ops/moneywatch";
import { anchorOf } from "@/lib/ops/selectors";
import { useOps } from "@/lib/ops/store";
import type { Order } from "@/lib/orders/types";

type View = "open" | "investigate" | "checked";

export default function MoneyWatchPage() {
  const { db, biz, mutate } = useOps();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [view, setView] = useState<View>("open");
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let live = true;
    fetch("/api/admin/orders", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { orders?: Order[] } | null) => { if (live) setOrders(b?.orders ?? []); })
      .catch(() => { if (live) setOrders([]); });
    return () => { live = false; };
  }, []);

  const all = useMemo(() => moneyWatch(db, biz.leads, orders, now), [db, biz.leads, orders, now]);
  const checked = useMemo(() => checkedFindings(db, biz.leads, orders, now), [db, biz.leads, orders, now]);
  const open = all.filter((f) => !f.verdict);
  const looking = all.filter((f) => f.verdict === "investigate");
  const shown = view === "open" ? open : view === "investigate" ? looking : checked;
  const atStake = open.reduce((s, f) => s + (f.amount ?? 0), 0);

  const answer = (f: MoneyFinding, verdict: "ok" | "investigate" | null) => mutate((d) => checkFinding(d, { key: f.key, verdict, title: f.title, now: Date.now() }));

  return (
    <div className="space-y-6">
      <PageHeader title="Money watch" sub="Checks across jobs, enquiries, hours, vans, costs, notices and materials orders, so no money slips through. Each one says why it matters and how to fix it." />

      <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-4">
        <Stat href={jumpHref("/admin/money-watch", "open", "list")} label="To check" value={open.length} tone={open.some((f) => f.level === "high") ? "bad" : undefined} sub={`${open.filter((f) => f.level === "high").length} urgent`} />
        <Stat href={jumpHref("/admin/money-watch", "open", "list")} label="Money at stake" value={gbp(atStake)} sub="Where there's a clear figure" />
        <Stat href={jumpHref("/admin/money-watch", "investigate", "list")} label="Looking into" value={looking.length} sub="Marked to look into" />
        <Stat href={jumpHref("/admin/money-watch", "checked", "list")} label="Checked and fine" value={checked.length} tone="good" sub="You marked these fine" />
      </div>

      <Jump onShow={(s) => { if (s === "open" || s === "investigate" || s === "checked") setView(s); }} />

      <Card id="list">
        <CardHeader title={view === "open" ? "To check" : view === "investigate" ? "Looking into" : "Checked and fine"} sub={orders === null ? "Loading materials orders…" : `${shown.length} item${shown.length === 1 ? "" : "s"}`} />
        <div className="px-5">
          <Segmented
            value={view}
            onChange={setView}
            options={[
              { value: "open", label: "To check", count: open.length },
              { value: "investigate", label: "Looking into", count: looking.length },
              { value: "checked", label: "Checked and fine", count: checked.length },
            ]}
          />
        </div>
        <ul className="divide-y divide-silver">
          {shown.map((f) => (
            <li key={f.key} id={anchorOf(f.key)} className="scroll-mt-24 space-y-2 px-5 py-4 text-sm">
              <div className="flex items-start gap-3">
                <span aria-hidden className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${f.level === "high" ? "bg-danger" : f.level === "medium" ? "bg-amber-500" : "bg-sky-500"}`} />
                <span className="sr-only">{f.level} priority: </span>
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <Badge tone={f.level === "high" ? "red" : f.level === "medium" ? "amber" : "blue"}>{KIND_LABEL[f.kind]}</Badge>
                    {f.verdict === "investigate" && <Badge tone="violet">Looking into it</Badge>}
                    {f.amount ? <span className="text-xs font-semibold tabular-nums text-night">{gbp(f.amount)}</span> : null}
                  </div>
                  <div className="font-medium">{f.title}</div>
                  <p className="mt-1 text-xs text-steel"><b className="text-night">Why it matters:</b> {f.why}</p>
                  <p className="mt-0.5 text-xs text-steel"><b className="text-night">How to fix it:</b> {f.fix}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pl-5">
                <Link href={f.href} className="btn-brand inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-semibold text-white">{f.action} <ArrowRight size={14} aria-hidden /></Link>
                {view === "checked" ? (
                  <Button size="sm" variant="secondary" onClick={() => answer(f, null)}><Undo2 size={14} /> Put back on the list</Button>
                ) : (
                  <>
                    <Button size="sm" variant="secondary" onClick={() => answer(f, "ok")}><Check size={14} /> Checked, it&apos;s fine</Button>
                    {f.verdict === "investigate" ? (
                      <Button size="sm" variant="ghost" onClick={() => answer(f, null)}><Undo2 size={14} /> Not looking into it</Button>
                    ) : (
                      <Button size="sm" variant="ghost" onClick={() => answer(f, "investigate")}><Search size={14} /> Look into it</Button>
                    )}
                  </>
                )}
              </div>
            </li>
          ))}
          {shown.length === 0 && <Empty>{view === "open" ? "Nothing to check. Money watch looks again every time something changes." : view === "investigate" ? "Nothing marked to look into." : "Nothing marked fine yet."}</Empty>}
        </ul>
      </Card>
    </div>
  );
}
