import { isPeriod } from "@/lib/biz/statements";
import { sageAuditCsv, sageCustomersCsv } from "@/lib/biz/sage";
import { csvResponse, supplierMoneyUser } from "../auth";

// Supplier manager: ?m=YYYY-MM → that month's statements and payments for Sage 50's audit-trail import;
// ?what=customers → the roofing companies as Sage customer records.
export async function GET(req: Request) {
  const me = await supplierMoneyUser();
  if (me instanceof Response) return me;
  const sp = new URL(req.url).searchParams;
  const slug = me.org.short.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "supplier";
  if (sp.get("what") === "customers") return csvResponse(sageCustomersCsv(me.db, me.org), `sage-customers-${slug}.csv`);
  const m = sp.get("m") ?? "";
  if (!isPeriod(m)) return new Response("Pick a month", { status: 400 });
  return csvResponse(sageAuditCsv(me.db, me.org, m), `sage-${slug}-${m}.csv`);
}
