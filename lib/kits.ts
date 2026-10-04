// Quick material estimates for common jobs. Rules of thumb only — the roofer always checks the list before sending.
// TODO(Mark): replace these factors with the ones you actually use on site.
export type KitType = "scotch-slate" | "concrete-tile" | "gutters";
export const KIT_LABEL: Record<KitType, string> = {
  "scotch-slate": "Re-slate (Spanish 500×250 on sarking)",
  "concrete-tile": "Re-tile (Marley Modern on battens)",
  gutters: "Gutters & downpipes",
};

export function estimate(type: KitType, area: number, ridge: number): { sku: string; qty: number }[] {
  const clamp = (n: number, max: number) => (Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0);
  const a = clamp(area, 5000);
  const r = clamp(ridge, 1000);
  const up = Math.ceil;
  if (type === "scotch-slate") {
    const slates = up((a * 20 * 1.05) / 50) * 50; // 20/m² at 100 mm headlap, 5% waste, to the nearest 50
    return [
      { sku: "SL-SP-5025", qty: slates },
      { sku: "SK-15020", qty: up((a / 0.72) * 0.25) }, // allow ~25% sarking renewal
      { sku: "MB-PERMO", qty: up(a / 65) },
      { sku: "NL-CU-38", qty: up((slates * 2) / 300) }, // ~300 nails/kg
      { sku: "RD-HR-GY", qty: up(r * 2.2) },
      { sku: "CM-25", qty: up(r / 4) },
      { sku: "LD-C4-150", qty: up(r / 12) },
    ].filter((l) => l.qty > 0);
  }
  if (type === "concrete-tile") {
    return [
      { sku: "TL-MOD-SG", qty: up((a * 10 * 1.05) / 10) * 10 },
      { sku: "BT-2538-48", qty: up(((a * 3.2) / 4.8) * 1.1) },
      { sku: "MB-1F", qty: up(a / 18) },
      { sku: "RD-DRY-6M", qty: up(r / 6) },
      { sku: "RD-HR-GY", qty: up(r * 2.2) },
      { sku: "VG-DRY-UNI", qty: up(Math.sqrt(a) * 1.2) },
      { sku: "NL-ANNULAR", qty: up(a / 40) },
    ].filter((l) => l.qty > 0);
  }
  // gutters: `area` = metres of gutter, `ridge` = number of downpipes
  return [
    { sku: "GT-HR-112", qty: up((a / 4) * 1.05) },
    { sku: "GT-UNION", qty: up(a / 4) },
    { sku: "DP-68-25", qty: up(r) * 2 },
  ].filter((l) => l.qty > 0);
}
