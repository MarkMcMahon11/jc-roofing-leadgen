import "server-only";
// Roof size from the air (Google Solar API), brought over from the original roofer app. Only runs when GOOGLE_MAPS_API_KEY
// is set; otherwise (and whenever Google can't find the building) the quote page uses a typical size for the house type.

/** The whole roof's area in m², or null if it can't be measured. Gives up after 4 seconds so the customer isn't kept waiting. */
export async function measureRoof(address: string, postcode: string): Promise<number | null> {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return null;
  try {
    const signal = AbortSignal.timeout(4000);
    const geo = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?region=uk&address=${encodeURIComponent(`${address}, ${postcode}, UK`)}&key=${key}`, { signal }).then((r) => (r.ok ? r.json() : null));
    const loc = geo?.results?.[0]?.geometry?.location;
    if (typeof loc?.lat !== "number" || typeof loc?.lng !== "number") return null;
    const solar = await fetch(`https://solar.googleapis.com/v1/buildingInsights:findClosest?location.latitude=${loc.lat}&location.longitude=${loc.lng}&requiredQuality=LOW&key=${key}`, { signal }).then((r) => (r.ok ? r.json() : null));
    const area = solar?.solarPotential?.wholeRoofStats?.areaMeters2;
    return typeof area === "number" && area > 20 && area < 600 ? Math.round(area) : null;
  } catch {
    return null;
  }
}
