import { quickbooksCsv, xeroCsv } from "@/lib/biz/money";
import { ymd } from "@/lib/format";
import { csvResponse, moneyUser } from "../auth";

// Sales invoices for the accountant: Xero import CSV, or QuickBooks with ?format=quickbooks.
export async function GET(req: Request) {
  const me = await moneyUser();
  if (me instanceof Response) return me;
  const qb = new URL(req.url).searchParams.get("format") === "quickbooks";
  const day = ymd();
  return qb ? csvResponse(quickbooksCsv(me.db, me.orgId), `invoices-quickbooks-${day}.csv`) : csvResponse(xeroCsv(me.db, me.orgId), `invoices-xero-${day}.csv`);
}
