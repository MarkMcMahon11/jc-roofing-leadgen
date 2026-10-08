import { loadLattice } from "@/lib/biz/weathermap";
import { packGrid } from "@/lib/biz/wxpack";

// The detailed cloud / rain grid for the weather map. Public weather data, cached for 30 minutes.
export async function GET() {
  const grid = await loadLattice();
  return Response.json(packGrid(grid), { headers: { "Cache-Control": grid.length ? "public, s-maxage=1800, stale-while-revalidate=600" : "no-store" } });
}
