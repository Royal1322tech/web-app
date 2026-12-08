import { useEffect, useState, type MouseEvent } from "react";
import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { apiAuthEnabled } from "@/features/auth/auth-config";
import { favouriteKey, favourites, savedIn, useFavourites, type FavouriteTarget } from "./favourites-store";

/** Server-saved hotels (real sign-in) don't wait for the browser list of rooms. */
const waits = (target: FavouriteTarget, status: string) => !(apiAuthEnabled && target.kind === "hotel") && status !== "ready";
import styles from "./favourites.module.css";

/**
 * The heart over a hotel or room image. Outline when not saved, filled when saved. It never opens the
 * card it sits on, and ignores clicks while its request is in flight.
 */
export function HeartButton({ target, label, className = "", variant = "overlay" }: { target: FavouriteTarget; label: string; className?: string; variant?: "overlay" | "inline" }) {
  const { t } = useLocale();
  const state = useFavourites();
  useEffect(() => { favourites.load(); }, []);
  if (!state.signedIn) return null;
  const key = favouriteKey(target);
  const saved = savedIn(state, target);
  const busy = state.pending.includes(key);
  const onClick = (event: MouseEvent) => { event.preventDefault(); event.stopPropagation(); void favourites.toggle(target); };
  return (
    <button type="button" className={`${styles.heart} ${variant === "inline" ? styles.heartInline : ""} ${className}`.trim()} aria-pressed={saved} aria-busy={busy || undefined} disabled={waits(target, state.status)}
      aria-label={saved ? t(`Remove ${label} from favourites`, `إزالة ${label} من المفضلة`) : t(`Save ${label} to favourites`, `حفظ ${label} في المفضلة`)}
      title={saved ? t("Remove from favourites", "إزالة من المفضلة") : t("Save to favourites", "حفظ في المفضلة")} onClick={onClick} data-favourite={key}>
      <Icon name="heart" fill={saved ? "currentColor" : "none"} aria-hidden="true" />
    </button>
  );
}

/** One polite announcement (and a small visible note) after a heart is used. */
export function FavouritesAnnouncer() {
  const { t } = useLocale();
  const { notice, signedIn } = useFavourites();
  const [visible, setVisible] = useState<number | null>(null);
  useEffect(() => {
    if (!notice) return;
    const show = setTimeout(() => setVisible(notice.at), 0);
    const hide = setTimeout(() => setVisible(null), 2600);
    return () => { clearTimeout(show); clearTimeout(hide); };
  }, [notice]);
  if (!signedIn) return null;
  const text = !notice ? "" : notice.text === "failed" ? t("Favourites couldn't be updated. Please try again.", "تعذر تحديث المفضلة. يرجى المحاولة مرة أخرى.")
    : notice.text === "rate_limited" ? t("Too many changes at once. Wait a minute, then try again.", "تغييرات كثيرة في وقت قصير. انتظر دقيقة ثم حاول مرة أخرى.")
    : notice.kind === "room" ? (notice.text === "added" ? t("Room saved to favourites", "تم حفظ الغرفة في المفضلة") : t("Room removed from favourites", "تمت إزالة الغرفة من المفضلة"))
    : notice.text === "added" ? t("Hotel saved to favourites", "تم حفظ الفندق في المفضلة") : t("Hotel removed from favourites", "تمت إزالة الفندق من المفضلة");
  const show = !!notice && visible === notice.at;
  return <div className={styles.toast} aria-live="polite" aria-atomic="true" data-visible={show || undefined} data-tone={notice?.text === "failed" || notice?.text === "rate_limited" ? "error" : undefined} data-favourites-toast>{show ? text : ""}</div>;
}

/** For hearts that keep their existing card styling: state and a click handler that never opens the card. */
export function useFavouriteToggle(target: FavouriteTarget) {
  const state = useFavourites();
  useEffect(() => { favourites.load(); }, []);
  const key = favouriteKey(target);
  return {
    available: state.signedIn,
    saved: savedIn(state, target),
    busy: state.pending.includes(key) || waits(target, state.status),
    onClick: (event: MouseEvent) => { event.preventDefault(); event.stopPropagation(); void favourites.toggle(target); },
  };
}
