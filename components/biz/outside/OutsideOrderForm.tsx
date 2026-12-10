"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveOutsideSupplier, sendOutsideOrder } from "@/lib/biz/outside-actions";
import { btnGhost, btnPrimary, input, label } from "@/components/ui";

type Sup = { id: string; name: string; how: string };
type JobOpt = { id: string; label: string; siteName: string; address: string; contactName?: string; contactPhone?: string };
type Item = { description: string; qty: string; unit: string };
const UNITS = ["each", "packs", "rolls", "bags", "lengths", "m", "m²", "pallets", "tonnes", "litres", "boxes"];

function NewSupplier({ onAdded }: { onAdded: (id: string) => void }) {
  const [f, setF] = useState({ name: "", contact: "", phone: "", email: "", account: "" });
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="mt-2 rounded-xl border border-edge p-3">
      <p className="text-sm font-semibold">Add a supplier</p>
      <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div><label className={label} htmlFor="ns-name">Name</label><input id="ns-name" className={input} value={f.name} onChange={set("name")} placeholder="Dumfries Timber & Slate" /></div>
        <div><label className={label} htmlFor="ns-contact">Who to ask for (optional)</label><input id="ns-contact" className={input} value={f.contact} onChange={set("contact")} /></div>
        <div><label className={label} htmlFor="ns-phone">Mobile (for the text)</label><input id="ns-phone" className={input} inputMode="tel" value={f.phone} onChange={set("phone")} placeholder="07…" /></div>
        <div><label className={label} htmlFor="ns-email">Email</label><input id="ns-email" className={input} type="email" inputMode="email" value={f.email} onChange={set("email")} /></div>
        <div><label className={label} htmlFor="ns-acct">Your account number with them (optional)</label><input id="ns-acct" className={input} value={f.account} onChange={set("account")} /></div>
      </div>
      <p className="mt-1 text-xs text-mute">A mobile, an email, or both. The order goes to them as a private link — they don&apos;t need an account.</p>
      <button type="button" className={`${btnGhost} mt-2`} disabled={pending} onClick={() => start(async () => {
        setErr("");
        const r = await saveOutsideSupplier(f);
        if (!r.ok) return setErr(r.error);
        router.refresh();
        if (r.id) onAdded(r.id);
      })}>{pending ? "Saving…" : "Save supplier"}</button>
      {err && <p role="alert" className="mt-2 text-sm text-bad">{err}</p>}
    </div>
  );
}

export function OutsideOrderForm({ suppliers, jobs, today, initialJob }: { suppliers: Sup[]; jobs: JobOpt[]; today: string; initialJob?: string }) {
  const j0 = jobs.find((j) => j.id === initialJob);
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? "");
  const [adding, setAdding] = useState(!suppliers.length);
  const [jobId, setJobId] = useState(j0?.id ?? "");
  const [site, setSite] = useState({ siteName: j0?.siteName ?? "", address: j0?.address ?? "", contactName: j0?.contactName ?? "", contactPhone: j0?.contactPhone ?? "" });
  const [items, setItems] = useState<Item[]>([{ description: "", qty: "", unit: "each" }]);
  const [deliverBy, setDeliverBy] = useState(today);
  const [win, setWin] = useState<"am" | "pm" | "any">("am");
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const pickJob = (id: string) => {
    setJobId(id);
    const j = jobs.find((x) => x.id === id);
    if (j) setSite({ siteName: j.siteName, address: j.address, contactName: j.contactName ?? "", contactPhone: j.contactPhone ?? "" });
  };
  const setItem = (i: number, k: keyof Item, v: string) => setItems(items.map((x, n) => (n === i ? { ...x, [k]: v } : x)));
  const sup = suppliers.find((s) => s.id === supplierId);

  return (
    <div className="space-y-5">
      <section>
        <h2 className="mb-2 font-semibold">1. Supplier</h2>
        {suppliers.length > 0 && (
          <div><label className={label} htmlFor="oo-sup">Who from</label>
            <select id="oo-sup" className={input} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
            {sup && <p className="mt-1 text-xs text-mute">Goes to them {sup.how}.</p>}
          </div>
        )}
        {adding ? <NewSupplier onAdded={(id) => { setSupplierId(id); setAdding(false); }} /> : <button type="button" className="mt-1 inline-flex min-h-10 items-center text-sm font-medium text-brand" onClick={() => setAdding(true)}>+ Add a supplier</button>}
      </section>

      <section>
        <h2 className="mb-2 font-semibold">2. Where to</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className={label} htmlFor="oo-job">For which job</label>
            <select id="oo-job" className={input} value={jobId} onChange={(e) => pickJob(e.target.value)}><option value="">Not for a job (e.g. the yard)</option>{jobs.map((j) => <option key={j.id} value={j.id}>{j.label}</option>)}</select>
          </div>
          <div><label className={label} htmlFor="oo-site">Site name the driver will see</label><input id="oo-site" className={input} value={site.siteName} onChange={(e) => setSite({ ...site, siteName: e.target.value })} /></div>
          <div><label className={label} htmlFor="oo-addr">Delivery address</label><input id="oo-addr" className={input} value={site.address} onChange={(e) => setSite({ ...site, address: e.target.value })} /></div>
          <div><label className={label} htmlFor="oo-cn">On-site contact (optional)</label><input id="oo-cn" className={input} value={site.contactName} onChange={(e) => setSite({ ...site, contactName: e.target.value })} /></div>
          <div><label className={label} htmlFor="oo-cp">Their phone (optional)</label><input id="oo-cp" className={input} inputMode="tel" value={site.contactPhone} onChange={(e) => setSite({ ...site, contactPhone: e.target.value })} /></div>
        </div>
      </section>

      <section>
        <h2 className="mb-2 font-semibold">3. What&apos;s needed</h2>
        <ul className="space-y-2">
          {items.map((it, i) => (
            <li key={i} className="grid grid-cols-[1fr_5rem_6.5rem_auto] items-end gap-2">
              <div><label className={i ? "sr-only" : label} htmlFor={`oi-d${i}`}>{i ? `Item ${i + 1}` : "Item"}</label><input id={`oi-d${i}`} className={input} value={it.description} onChange={(e) => setItem(i, "description", e.target.value)} placeholder="Spanish slate 500×250" /></div>
              <div><label className={i ? "sr-only" : label} htmlFor={`oi-q${i}`}>{i ? `Quantity ${i + 1}` : "Qty"}</label><input id={`oi-q${i}`} className={input} inputMode="decimal" value={it.qty} onChange={(e) => setItem(i, "qty", e.target.value)} /></div>
              <div><label className={i ? "sr-only" : label} htmlFor={`oi-u${i}`}>{i ? `Unit ${i + 1}` : "Unit"}</label><select id={`oi-u${i}`} className={input} value={it.unit} onChange={(e) => setItem(i, "unit", e.target.value)}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></div>
              <button type="button" className="min-h-10 px-2 text-mute disabled:opacity-30" aria-label={`Remove item ${i + 1}`} disabled={items.length === 1} onClick={() => setItems(items.filter((_, n) => n !== i))}>✕</button>
            </li>
          ))}
        </ul>
        <button type="button" className="mt-1 inline-flex min-h-10 items-center text-sm font-medium text-brand" onClick={() => setItems([...items, { description: "", qty: "", unit: "each" }])}>+ Another item</button>
      </section>

      <section>
        <h2 className="mb-2 font-semibold">4. When</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div><label className={label} htmlFor="oo-by">Needed by</label><input id="oo-by" type="date" className={input} min={today} value={deliverBy} onChange={(e) => setDeliverBy(e.target.value)} /></div>
          <div><label className={label} htmlFor="oo-win">Time</label><select id="oo-win" className={input} value={win} onChange={(e) => setWin(e.target.value as typeof win)}><option value="am">Morning</option><option value="pm">Afternoon</option><option value="any">Any time</option></select></div>
          <div className="sm:col-span-2"><label className={label} htmlFor="oo-notes">Notes for the driver (optional)</label><textarea id="oo-notes" className={`${input} min-h-20 py-2`} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Narrow lane — no artic. Leave on the driveway." /></div>
        </div>
      </section>

      <button type="button" className={`${btnPrimary} w-full sm:w-auto`} disabled={pending || !supplierId} onClick={() => start(async () => {
        setErr("");
        const r = await sendOutsideOrder({
          supplierId, jobId, siteName: site.siteName, address: site.address, contactName: site.contactName, contactPhone: site.contactPhone, notes,
          items: items.filter((x) => x.description.trim() || x.qty.trim()).map((x) => ({ description: x.description, qty: x.qty.trim() === "" ? NaN : Number(x.qty), unit: x.unit })),
          deliverBy, window: win,
        });
        if (!r.ok) return setErr(r.error);
        router.push("/r/orders?sent=1#outside");
      })}>{pending ? "Sending…" : `Send to ${sup?.name ?? "supplier"}`}</button>
      {err && <p role="alert" className="text-sm text-bad">{err}</p>}
    </div>
  );
}
