import Link from "next/link";
import type { Db, Statement } from "@/lib/types";
import { companyName } from "@/lib/biz/common";
import { periodLabel, statementGoods, statementNet, statementStateFor, statementTotal, statementVat } from "@/lib/biz/statements";
import { dateOnly, gbp, num, ymd } from "@/lib/format";
import { Badge } from "@/components/ui";

/** "5 rolls", "3 each", "4 kg": units that don't take an s stay as they are. */
const units = (qty: number, unit: string) => (!unit ? "" : qty === 1 || /^(each|kg|m|m2|m²|l|litre)$|s$/i.test(unit) ? ` ${unit}` : ` ${unit}s`);
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** The printable monthly statement: used by the supplier's office and the roofing company's owner. */
export function StatementDoc({ db, st, now, side }: { db: Db; st: Statement; now: number; side: "supplier" | "roofer" }) {
  const sup = db.orgs.find((o) => o.id === st.supplierId);
  const roofer = db.orgs.find((o) => o.id === st.rooferId);
  const s = statementStateFor(st, now, side);
  const extras = st.adjustments.reduce((t, a) => t + a.amount, 0);
  return (
    <article className="min-w-0 rounded-xl border border-edge bg-white p-4 shadow-sm sm:p-8 print:border-0 print:p-0 print:shadow-none">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-edge pb-4">
        <div className="min-w-0">
          <div className="text-xl font-bold" style={{ color: sup?.color }}>{sup ? companyName(sup) : "Supplier"}</div>
          <div className="text-sm text-mute">{sup?.town}{sup?.phone ? ` · ${sup.phone}` : ""}</div>
        </div>
        <div className="text-left sm:text-right">
          <div className="text-2xl font-bold">Statement</div>
          <div className="text-sm"><b>{st.number}</b> · {periodLabel(st.period)}</div>
          <div className="mt-1 print:hidden"><Badge tone={s.tone}>{s.label}</Badge></div>
        </div>
      </header>
      <section className="grid grid-cols-1 gap-4 py-4 text-sm sm:grid-cols-2">
        <div className="min-w-0">
          <div className="text-xs font-medium uppercase tracking-wide text-mute">Account</div>
          <div className="font-medium">{roofer ? companyName(roofer) : "Roofing company"}</div>
          <div>{roofer?.town}{roofer?.phone ? ` · ${roofer.phone}` : ""}</div>
          <div className="mt-1 text-mute">{st.orders.length} order{st.orders.length === 1 ? "" : "s"} that left the yard in {periodLabel(st.period)}{st.orders.some((o) => o.date < `${st.period}-01`) ? " (and earlier ones not billed before)" : ""}</div>
        </div>
        <dl className="grid grid-cols-[7rem_1fr] gap-x-2 gap-y-1 sm:justify-self-end">
          <dt className="text-mute">Statement date</dt><dd>{st.issuedAt ? dateOnly(ymd(Date.parse(st.issuedAt))) : "Not sent yet"}</dd>
          <dt className="text-mute">Pay by</dt><dd className={s.kind === "overdue" ? "font-semibold text-bad" : ""}>{st.dueAt ? dateOnly(st.dueAt) : "Set when sent"}</dd>
          {st.paidAt && <><dt className="text-mute">Paid</dt><dd>{dateOnly(ymd(Date.parse(st.paidAt)))}{st.paidVia ? ` · ${st.paidVia}` : ""}</dd></>}
          {!st.paidAt && st.rooferSaysPaid && <><dt className="text-mute">{side === "roofer" ? "You said paid" : "They say paid"}</dt><dd>{dateOnly(ymd(Date.parse(st.rooferSaysPaid.at)))} · {st.rooferSaysPaid.method}</dd></>}
        </dl>
      </section>

      <div className="border-t border-edge">
        <div className="hidden grid-cols-[1fr_5rem_5.5rem_6rem] gap-2 py-2 text-xs font-medium uppercase tracking-wide text-mute sm:grid">
          <span>Order and items</span><span className="text-right">Qty</span><span className="text-right">Price</span><span className="text-right">Amount</span>
        </div>
        <ol className="divide-y divide-edge border-t border-edge sm:border-t-0">
          {st.orders.map((o) => (
            <li key={o.orderId} className="break-inside-avoid py-2.5 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="min-w-0"><Link href={`/${side === "supplier" ? "s" : "r"}/orders/${o.orderId}`} className="font-bold text-brand underline-offset-2 hover:underline print:text-ink">{o.orderId}</Link> <span className="text-mute">· {day(o.date)} · {o.jobRef}{o.siteAddress ? ` · ${o.siteAddress}` : ""}</span></span>
                <span className="font-semibold tabular">{gbp(o.net)}</span>
              </div>
              <ul className="mt-1 space-y-0.5 text-xs text-mute sm:text-[13px]">
                {o.items.map((it) => (
                  <li key={it.sku} className="grid grid-cols-[1fr_auto] gap-x-2 sm:grid-cols-[1fr_5rem_5.5rem_6rem]">
                    <span className="min-w-0 truncate pl-3">{it.name}</span>
                    <span className="text-right tabular sm:hidden">{num(it.qty)} × {gbp(it.price)} = {gbp(it.amount)}</span>
                    <span className="hidden text-right tabular sm:block">{num(it.qty)}{units(it.qty, it.unit)}</span>
                    <span className="hidden text-right tabular sm:block">{gbp(it.price)}</span>
                    <span className="hidden text-right tabular sm:block">{gbp(it.amount)}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
          {st.adjustments.map((a, k) => (
            <li key={`a${k}`} className="flex items-baseline justify-between gap-3 py-2.5 text-sm">
              <span className="min-w-0"><b>{a.amount < 0 ? "Credit" : "Charge"}</b> <span className="text-mute">· {a.desc}</span></span>
              <span className={`font-semibold tabular ${a.amount < 0 ? "text-good" : ""}`}>{a.amount < 0 ? `−${gbp(-a.amount)}` : gbp(a.amount)}</span>
            </li>
          ))}
        </ol>
      </div>

      <dl className="ml-auto mt-3 grid max-w-xs grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t border-edge pt-3 text-sm">
        <dt className="text-mute">Goods (ex VAT)</dt><dd className="text-right tabular">{gbp(statementGoods(st))}</dd>
        {extras !== 0 && <><dt className="text-mute">Credits and charges</dt><dd className="text-right tabular">{extras < 0 ? `−${gbp(-extras)}` : gbp(extras)}</dd></>}
        <dt className="text-mute">Net</dt><dd className="text-right tabular">{gbp(statementNet(st))}</dd>
        <dt className="text-mute">VAT at 20%</dt><dd className="text-right tabular">{gbp(statementVat(st))}</dd>
        <dt className="font-semibold">Total to pay</dt><dd className="text-right text-lg font-bold tabular">{gbp(statementTotal(st))}</dd>
      </dl>

      {!st.paidAt && (
        <section className="mt-5 grid grid-cols-1 gap-3 border-t border-edge pt-4 text-sm sm:grid-cols-2">
          <div>
            <div className="font-semibold">Pay by bank transfer</div>
            {sup?.bank ? (
              <div className="text-mute">Account name: {sup.bank.name}<br />Sort code: {sup.bank.sortCode} · Account: {sup.bank.account}<br />Reference: <b className="text-ink">{st.number}</b></div>
            ) : (
              <div className="text-mute">{side === "supplier" ? "Add your bank details on the Statements page so they print here." : `Use reference ${st.number}. Ask ${sup ? companyName(sup) : "your supplier"} for their bank details.`}</div>
            )}
          </div>
          <div>
            <div className="font-semibold">Pay by card</div>
            <button type="button" disabled className="mt-1 inline-flex min-h-10 cursor-not-allowed items-center rounded-lg bg-slate-200 px-3.5 text-sm font-semibold text-slate-500">Pay {gbp(statementTotal(st))} by card</button>
            <div className="mt-1 text-xs text-mute">Card payments switch on when Stripe is connected.</div>
          </div>
        </section>
      )}
    </article>
  );
}
