/*
 * Build-time settings for notification updates. Reverb is off unless VITE_REVERB_ENABLED is "true"
 * and the key, host and port are all set: nothing is guessed. Without it the unread count is polled.
 */
export interface ReverbConfig { key: string; host: string; port: number; scheme: "http" | "https" }

export function reverbConfig(env: Partial<ImportMetaEnv> = import.meta.env): ReverbConfig | null {
  if (env.VITE_REVERB_ENABLED !== "true") return null;
  const key = env.VITE_REVERB_APP_KEY?.trim();
  const host = env.VITE_REVERB_HOST?.trim();
  const port = Number(env.VITE_REVERB_PORT);
  const scheme = (env.VITE_REVERB_SCHEME?.trim() || "https") as string;
  if (!key || !host || !/^[A-Za-z0-9.-]+$/.test(host) || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  if (scheme !== "http" && scheme !== "https") return null;
  return { key, host, port, scheme };
}

export function pollIntervalMs(env: Partial<ImportMetaEnv> = import.meta.env): number {
  const seconds = Number(env.VITE_NOTIFICATIONS_POLL_SECONDS);
  return (Number.isFinite(seconds) && seconds >= 15 && seconds <= 600 ? seconds : 60) * 1000;
}
