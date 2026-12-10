import { OUTSIDE_STATUS, WINDOW_TEXT } from "@/lib/biz/outside";
import { remindOutsideSupplier, setOutsideOrderStatus } from "@/lib/biz/outside-actions";
import { dateOnly, when } from "@/lib/format";
import { ActButton } from "@/components/ActButton";
import { Badge, Empty, btnDanger, btnGhost, btnPrimary } from "@/components/ui";
import type { Db, OutsideOrder } from "@/lib/types";

/** Orders sent to suppliers who aren't on the network: where each one is up to, with reminders and "it's arrived". */
export function OutsideOrders({ db, orders, manage }: { db: Db; orders: OutsideOrder[]; manage: boolean }) {
  if (!orders.length) return <Empty>No orders to other suppliers yet.</Empty>;
  return (
    <ul className="divide-y divide-edge">
      {orders.map((o) => {
        const s = db.outsideSuppliers.find((x) => x.id === o.supplierId);
        const st = OUTSIDE_STATUS[o.status];
        const open = o.status === "sent" || o.status === "confirmed";
        return (
          <li key={o.id} className="py-3 first:pt-0 last:pb-0 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold"><span className="font-mono">{o.ref}</span> · {s?.name ?? "Supplier"}</div>
                <div className="text-mute">{o.siteName} · {o.items.length} item{o.items.length === 1 ? "" : "s"} · needed {dateOnly(o.deliverBy)} ({WINDOW_TEXT[o.window]})</div>
              </div>
              <Badge tone={st.tone}>{o.status === "confirmed" && o.reply?.date ? `Coming ${dateOnly(o.reply.date)}` : st.label}</Badge>
            </div>
            {o.reply?.note && <p className={`mt-1 ${o.status === "declined" ? "text-bad" : "text-mute"}`}>“{o.reply.note}”</p>}
            {o.status === "confirmed" && o.reply?.date && o.reply.date > o.deliverBy && <p className="mt-1 text-warn">Later than you asked for.</p>}
            <details className="mt-1">
              <summary className="inline-flex min-h-10 cursor-pointer items-center text-brand">Items and history</summary>
              <ul className="mt-1 list-disc pl-5">{o.items.map((i, n) => <li key={n}>{i.qty} {i.unit} {i.description}</li>)}</ul>
              <ol className="mt-2 space-y-0.5 text-xs text-mute">{o.log.map((l, n) => <li key={n}>{when(l.at)} — {l.text}</li>)}</ol>
            </details>
            {open && (
              <div className="mt-2 flex flex-wrap gap-2">
                <ActButton action={setOutsideOrderStatus.bind(null, o.id, "delivered")} className={btnPrimary}>It&apos;s arrived</ActButton>
                {manage && o.status === "sent" && <ActButton action={remindOutsideSupplier.bind(null, o.id)} className={btnGhost}>Send a reminder</ActButton>}
                {manage && s?.phone && <a href={`tel:${s.phone.replace(/\s/g, "")}`} className={btnGhost}>Call {s.name.split(" ")[0]}</a>}
                {manage && <ActButton action={setOutsideOrderStatus.bind(null, o.id, "cancelled")} className={btnDanger} confirm={`Cancel ${o.ref}? ${s?.name ?? "The supplier"} will be told.`}>Cancel</ActButton>}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
