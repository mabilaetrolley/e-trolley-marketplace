import { createAdminClient } from "@/lib/supabase/server";

export type Leg = {
  storeId: string;
  storeName: string;
  km: number;
  fee: number;
  estimated: boolean; // true when we could not locate an address and used the pilot standard fee
  serviceable: boolean;
};

const UA = "E-Trolley/1.0 (mabilaetrolley@gmail.com)";
const PILOT_STANDARD_KM = 5;

/**
 * Pilot tariff (Kofi's guide): R25 base + R3/km after the first km, i.e. R37 at 5 km.
 * 5-10 km: R37 + R4 per extra km. Beyond 10 km: not serviceable (scheduled / merchant quote).
 */
export function feeForKm(km: number): number | null {
  if (km > 10) return null;
  const fee = km <= 5 ? 25 + 3 * Math.max(0, km - 1) : 37 + 4 * (km - 5);
  return Math.round(fee * 100) / 100;
}

type Coord = { lat: number; lon: number };

async function geocode(q: string): Promise<Coord | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=za&q=${encodeURIComponent(q)}`;
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const j = (await res.json()) as Array<{ lat: string; lon: string }>;
    if (!j[0]) return null;
    return { lat: Number(j[0].lat), lon: Number(j[0].lon) };
  } catch {
    return null;
  }
}

function haversineKm(a: Coord, b: Coord) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

async function roadKm(a: Coord, b: Coord): Promise<number> {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=false`;
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(5000) });
    const j = (await res.json()) as { routes?: Array<{ distance: number }> };
    if (j.routes?.[0]) return j.routes[0].distance / 1000;
  } catch {
    // fall through
  }
  return haversineKm(a, b) * 1.3; // approximate road distance
}

type Place = { id: string; text: string; latitude: number | null; longitude: number | null };

async function locate(table: "addresses" | "stores", place: Place, fallbackText: string): Promise<Coord | null> {
  if (place.latitude != null && place.longitude != null) return { lat: Number(place.latitude), lon: Number(place.longitude) };
  let c = await geocode(`${place.text}, South Africa`);
  if (!c && fallbackText) c = await geocode(`${fallbackText}, South Africa`);
  if (c) {
    await createAdminClient().from(table).update({ latitude: c.lat, longitude: c.lon }).eq("id", place.id);
  }
  return c;
}

export async function quoteLegs(
  address: { id: string; line1: string; locality: string | null; latitude: number | null; longitude: number | null },
  stores: Array<{ id: string; name: string; address: string | null; latitude: number | null; longitude: number | null }>,
): Promise<Leg[]> {
  const dest = await locate(
    "addresses",
    { id: address.id, text: [address.line1, address.locality].filter(Boolean).join(", "), latitude: address.latitude, longitude: address.longitude },
    address.locality ?? "",
  );
  const legs: Leg[] = [];
  for (const s of stores) {
    const origin = dest
      ? await locate("stores", { id: s.id, text: s.address ?? "", latitude: s.latitude, longitude: s.longitude }, "Thohoyandou")
      : null;
    if (!dest || !origin) {
      legs.push({ storeId: s.id, storeName: s.name, km: PILOT_STANDARD_KM, fee: feeForKm(PILOT_STANDARD_KM)!, estimated: true, serviceable: true });
      continue;
    }
    const km = Math.round((await roadKm(origin, dest)) * 10) / 10;
    const fee = feeForKm(km);
    legs.push({ storeId: s.id, storeName: s.name, km, fee: fee ?? 0, estimated: false, serviceable: fee !== null });
  }
  return legs;
}
