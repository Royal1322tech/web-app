import { z } from "zod";
import { apiRequest } from "@/lib/api/client";
import { b2bSession } from "@/features/auth/b2b-session";
import type { ReverbConfig } from "./realtime-config";

/*
 * Laravel Echo over Reverb (backend reverb-client-handoff, verified against aad16b6), loaded only when
 * enabled. Private channel b2b.company.{companyId}.user.{userId} (wire name private-…), with companyId
 * the lowercase UUID from GET /b2b/me. Authorized by POST /api/v1/broadcasting/auth {socket_id,
 * channel_name} through the shared API client (Bearer header, never the URL); a fresh signature for
 * every socket. The event ".notification.changed" (leading dot: the name is used verbatim) is only a
 * "refetch" hint: its payload is never read. No Pusher cloud: custom host, stats off.
 */
export const NOTIFICATION_EVENT = ".notification.changed";
export const channelName = (companyId: string, userId: string | number) => `b2b.company.${companyId.toLowerCase()}.user.${userId}`;

const authSchema = z.object({ auth: z.string().min(1), channel_data: z.string().optional(), shared_secret: z.string().optional() });

export interface RealtimeHandlers {
  /** The server says notifications changed. */
  onChange: () => void;
  /** Subscribed (first time or after a reconnect): catch up on anything missed. */
  onSubscribed: () => void;
  /** Whether events can be relied on (connected and subscribed); false resumes polling. */
  onLive: (live: boolean) => void;
}

export async function connectReverb(config: ReverbConfig, session: { companyId: string; userId: string | number }, handlers: RealtimeHandlers): Promise<() => void> {
  const [{ default: Echo }, { default: Pusher }] = await Promise.all([import("laravel-echo"), import("pusher-js")]);
  const name = channelName(session.companyId, session.userId);
  const echo = new Echo({
    broadcaster: "reverb",
    key: config.key,
    wsHost: config.host,
    wsPort: config.port,
    wssPort: config.port,
    forceTLS: config.scheme === "https",
    // pusher-js 8.6 needs the "ws" transport even for TLS (forceTLS makes it wss:// only); ["wss"]
    // alone, as in the handoff's sample, leaves no usable transport and the connection fails at once.
    enabledTransports: ["ws", "wss"],
    disableStats: true,
    withoutInterceptors: true,
    Pusher,
    authorizer: (channel: { name: string }) => ({
      authorize: (socketId: string, callback: (error: Error | null, data: z.infer<typeof authSchema> | null) => void) => {
        const token = b2bSession.token();
        if (!token) { callback(new Error("signed out"), null); return; }
        apiRequest("api/v1/broadcasting/auth", { method: "POST", token, timeoutMs: 15000, body: { socket_id: socketId, channel_name: channel.name }, parse: (value) => authSchema.parse(value) })
          .then((data) => callback(null, data), (error: unknown) => callback(error instanceof Error ? error : new Error("authorization failed"), null));
      },
    }),
  });
  const connection = echo.connector.pusher.connection;
  const onState = ({ current }: { current: string }) => { if (current !== "connected") handlers.onLive(false); };
  connection.bind("state_change", onState);
  const channel = echo.private(name);
  channel.listen(NOTIFICATION_EVENT, () => handlers.onChange());
  channel.subscribed(() => { handlers.onLive(true); handlers.onSubscribed(); });
  channel.error(() => handlers.onLive(false));
  return () => {
    connection.unbind("state_change", onState);
    channel.stopListening(NOTIFICATION_EVENT);
    echo.leave(name);
    handlers.onLive(false);
    // Closing in the same task can drop the pusher:unsubscribe frame; let it go out first.
    setTimeout(() => echo.disconnect(), 0);
  };
}
