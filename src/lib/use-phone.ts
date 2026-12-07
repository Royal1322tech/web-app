import { useSyncExternalStore } from "react";

/** Phones (<768px): where the bottom bar, the slim header and the Profile hub apply. */
export const PHONE_QUERY = "(max-width: 767px)";

export function usePhone() {
  return useSyncExternalStore(
    (listener) => { const query = matchMedia(PHONE_QUERY); query.addEventListener("change", listener); return () => query.removeEventListener("change", listener); },
    () => matchMedia(PHONE_QUERY).matches,
    () => false,
  );
}
