import { z } from "zod";

/*
 * A published Royal offline property as the discovery endpoints return it (backend contract
 * docs/offline-deals-client-handoff.md, "Discovery changes to existing endpoints"):
 * { source: "offline", property_id, name, address, city, country_code, latitude, longitude }.
 * Offline rows carry no `hid` and no destination `id`. They go to the offline offers page only,
 * never to a supplier (RateHawk) endpoint. Coordinates mark the property, never a city centre.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const nullableText = z.string().trim().min(1).nullable().optional().catch(null).transform((value) => value ?? null);
const coordinate = (limit: number) => z.number().min(-limit).max(limit).nullable().optional().catch(null).transform((value) => value ?? null);

export const offlinePropertySchema = z.object({
  source: z.literal("offline"),
  property_id: z.string().regex(UUID),
  name: z.string().trim().min(1),
  address: nullableText,
  city: nullableText,
  country_code: nullableText,
  latitude: coordinate(90),
  longitude: coordinate(180),
});
export type OfflineProperty = z.infer<typeof offlinePropertySchema>;

/** Keeps the rows that match the contract and drops the rest. Absent or malformed lists are empty. */
export function parseOfflineProperties(value: unknown): OfflineProperty[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((item) => {
    const parsed = offlinePropertySchema.safeParse(item);
    if (!parsed.success) return [];
    const key = parsed.data.property_id.toLowerCase();
    if (seen.has(key)) return [];
    seen.add(key);
    return [parsed.data];
  });
}
