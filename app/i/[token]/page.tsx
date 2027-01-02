import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/store";
import { findInvoiceByToken, invoiceTotal } from "@/lib/biz/money";
import { clock, gbp } from "@/lib/format";
import { InvoiceDoc } from "@/components/biz/money/InvoiceDoc";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your invoice", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** The customer's invoice — no login; the link itself is the key. */
export default async function PublicInvoice({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = await getDb();
  const inv = findInvoiceByToken(db, token);
  if (!inv) notFound();
  const now = clock();
  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      <InvoiceDoc db={db} inv={inv} now={now} />
      {!inv.paidAt ? (
        <p className="text-center text-sm text-mute print:hidden">Please pay {gbp(invoiceTotal(inv))} by bank transfer using the details above, quoting {inv.number}.</p>
      ) : <p className="text-center text-sm text-good">Paid — thank you.</p>}
    </main>
  );
}
