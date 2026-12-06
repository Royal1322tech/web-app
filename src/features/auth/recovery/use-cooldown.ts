import { useEffect, useState } from "react";

/** Used when a 429 carries no readable, valid Retry-After: a conservative wait, so the form can't be hammered. */
export const FALLBACK_COOLDOWN_SECONDS = 60;

/**
 * A countdown after a 429. The backend's Retry-After wins when it is valid; without one the wait is
 * FALLBACK_COOLDOWN_SECONDS. The backend stays the authority: this only stops repeated submissions.
 */
export function useCooldown() {
  const [until, setUntil] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until === null) return;
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= until) setUntil(null);
    }, 1000);
    return () => clearInterval(timer);
  }, [until]);
  const seconds = until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
  return { seconds, active: seconds > 0, start: (retryAfterSeconds: number | null | undefined) => {
      const wait = retryAfterSeconds && Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0 ? retryAfterSeconds : FALLBACK_COOLDOWN_SECONDS;
      setNow(Date.now());
      setUntil(Date.now() + wait * 1000);
    },
  };
}
export const formatCountdown = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
