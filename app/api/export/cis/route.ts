import { cisCsv, lastCisMonth } from "@/lib/biz/money";
import { csvResponse, moneyUser } from "../auth";

// Monthly CIS figures (for the CIS300 return) as CSV: ?m=YYYY-MM = tax month ending the 5th of that month.
export async function GET(req: Request) {
  const me = await moneyUser();
  if (me instanceof Response) return me;
  const m = new URL(req.url).searchParams.get("m") ?? "";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : lastCisMonth(Date.now());
  return csvResponse(cisCsv(me.db, me.orgId, month), `cis-${month}.csv`);
}
