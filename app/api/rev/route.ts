import { getDb } from "@/lib/store";

// Polled by open pages: a tiny "has anything changed?" check (a counter, nothing personal). Pages only re-render when it moves.
export async function GET() {
  const db = await getDb();
  return Response.json({ rev: `${db.seededAt}#${db.rev}` }, { headers: { "Cache-Control": "no-store" } });
}
