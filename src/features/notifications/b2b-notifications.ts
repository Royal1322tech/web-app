import { z } from "zod";
import { ApiError, apiRequest } from "@/lib/api/client";

/*
 * In-app notifications for the signed-in B2B user (auth:sanctum; the user comes from the token).
 * - GET    /api/v1/b2b/notifications?page=&per_page=(1–100)&unread_only=1 → Laravel paginator
 * - GET    /api/v1/b2b/notifications/unread-count → { unread_count }
 * - PATCH  /api/v1/b2b/notifications/{id}/read     → { message, data: notification }
 * - PATCH  /api/v1/b2b/notifications/read-all      → { message, updated_count, unread_count }
 * - DELETE /api/v1/b2b/notifications/{id}
 * A notification: id (UUID), type, title {en, ar}, body {en, ar}, data {}, action_url (nullable),
 * is_read, read_at, created_at. Malformed items are dropped, never guessed.
 */
const localized = z.object({ en: z.string().nullable().optional(), ar: z.string().nullable().optional() }).nullable().optional()
  .transform((value) => ({ en: value?.en?.trim() ?? "", ar: value?.ar?.trim() ?? "" }));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const notificationSchema = z.object({
  id: z.string().regex(UUID),
  type: z.string().max(100).catch("unknown"),
  title: localized,
  body: localized,
  data: z.record(z.string(), z.unknown()).nullable().optional().catch(null).transform((value) => value ?? {}),
  action_url: z.string().nullable().optional().catch(null).transform((value) => value ?? null),
  is_read: z.boolean(),
  read_at: z.string().nullable().optional().catch(null).transform((value) => value ?? null),
  created_at: z.string().nullable().optional().catch(null).transform((value) => value ?? null),
}).refine((item) => item.title.en || item.title.ar || item.body.en || item.body.ar);
export type B2BNotification = z.infer<typeof notificationSchema>;

const pageSchema = z.object({
  data: z.array(z.unknown()),
  current_page: z.number().int().positive(),
  last_page: z.number().int().positive(),
  per_page: z.number().int().positive(),
  total: z.number().int().nonnegative(),
});
export interface NotificationPage { items: B2BNotification[]; page: number; lastPage: number; total: number }
const count = z.number().int().nonnegative();

type Options = { token: string; signal?: AbortSignal };
const base = "api/v1/b2b/notifications";
const parseOne = (value: unknown) => notificationSchema.parse(z.object({ data: z.unknown() }).parse(value).data);

export const NOTIFICATIONS_PER_PAGE = 20;

export function listNotifications(page: number, unreadOnly: boolean, options: Options): Promise<NotificationPage> {
  const params = new URLSearchParams({ page: String(Math.max(1, Math.floor(page))), per_page: String(NOTIFICATIONS_PER_PAGE) });
  if (unreadOnly) params.set("unread_only", "1");
  return apiRequest(`${base}?${params}`, {
    ...options,
    parse: (value) => {
      const data = pageSchema.parse(value);
      const items = data.data.flatMap((item) => { const parsed = notificationSchema.safeParse(item); return parsed.success ? [parsed.data] : []; });
      return { items, page: data.current_page, lastPage: data.last_page, total: data.total };
    },
  });
}

export function fetchUnreadCount(options: Options): Promise<number> {
  return apiRequest(`${base}/unread-count`, { ...options, parse: (value) => z.object({ unread_count: count }).parse(value).unread_count });
}

export function markNotificationRead(id: string, options: Options): Promise<B2BNotification> {
  return apiRequest(`${base}/${encodeURIComponent(id)}/read`, { method: "PATCH", ...options, parse: parseOne });
}

export function markAllNotificationsRead(options: Options): Promise<{ unread: number }> {
  return apiRequest(`${base}/read-all`, { method: "PATCH", ...options, parse: (value) => ({ unread: z.object({ unread_count: count }).parse(value).unread_count }) });
}

export function deleteNotification(id: string, options: Options): Promise<void> {
  return apiRequest(`${base}/${encodeURIComponent(id)}`, { method: "DELETE", ...options, parse: () => undefined });
}

export type NotificationFailure = "signed_out" | "forbidden" | "not_found" | "rate_limited" | "network" | "unavailable";
export function classifyNotificationError(error: unknown): NotificationFailure {
  if (!(error instanceof ApiError)) return "unavailable";
  if (error.kind === "unauthorized") return "signed_out";
  if (error.kind === "forbidden") return "forbidden";
  if (error.status === 404) return "not_found";
  if (error.kind === "rate_limited") return "rate_limited";
  if (error.kind === "network" || error.kind === "timeout") return "network";
  return "unavailable";
}

/*
 * Where a notification may lead. Only same-site paths on this list are followed; anything else
 * (another origin, a protocol such as javascript:, a path outside the list) is ignored. Without a
 * usable action_url, booking notifications with a booking_id open that booking.
 */
const SAFE_PATHS = [/^\/bookings(\/[A-Za-z0-9-]{1,64})?$/, /^\/amendments\/[A-Za-z0-9-]{1,64}$/, /^\/wallet$/, /^\/transactions$/, /^\/points$/, /^\/invoices$/, /^\/profile$/];
// Read here, not through the feature's config module, so this file stays loadable without a Vite environment.
const amendmentsOn = () => import.meta.env?.VITE_BOOKING_AMENDMENTS === "true";
export function notificationHref(item: Pick<B2BNotification, "action_url" | "type" | "data">, origin = window.location.origin): string | null {
  if (item.action_url) {
    try {
      const url = new URL(item.action_url, origin);
      if (url.origin === origin && SAFE_PATHS.some((pattern) => pattern.test(url.pathname)) && !url.username && !url.password) return url.pathname;
    } catch {
      // Unreadable: fall through.
    }
  }
  // A booking amendment notification (data: amendment_id, booking_id, status) opens that amendment when the feature is on.
  const amendmentId = item.data.amendment_id;
  if (item.type === "booking_amendment" && amendmentsOn() && typeof amendmentId === "string" && /^[A-Za-z0-9-]{1,64}$/.test(amendmentId)) return `/amendments/${amendmentId}`;
  const bookingId = item.data.booking_id;
  if (item.type.startsWith("booking.") && (typeof bookingId === "string" || typeof bookingId === "number") && /^[A-Za-z0-9-]{1,64}$/.test(String(bookingId))) {
    return `/bookings/${String(bookingId)}`;
  }
  return null;
}
