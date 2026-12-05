import { lazy, Suspense, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { readCoordinate, type HotelLocationInput } from "../lib/map-link";
import { MapBoundary } from "./map-boundary";
import type { SelectedPlace } from "./hotel-location-dialog";
import styles from "./view-location-button.module.css";

// The map, its styles and routing load only when someone opens a location.
const HotelLocationDialog = lazy(() => import("./hotel-location-dialog"));

/** The place chosen on the results map ("place", "plat", "plng" in the URL), if any. */
function usePlace(): SelectedPlace | null {
  const [params] = useSearchParams();
  const name = params.get("place")?.trim();
  const latitude = readCoordinate(Number(params.get("plat")), 90);
  const longitude = readCoordinate(Number(params.get("plng")), 180);
  return name && latitude !== null && longitude !== null && params.has("plat") && params.has("plng") ? { name, point: { latitude, longitude } } : null;
}

/**
 * "View location": opens the hotel on a map inside the site (no new tab), using the hotel's verified
 * coordinates only. Without them it's shown disabled with the tooltip "Location unavailable" (the
 * tooltip sits on a wrapper because a disabled button doesn't show its own title in every browser).
 */
export function ViewLocationButton({ hotel, className }: { hotel: HotelLocationInput; className?: string }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const place = usePlace();
  const latitude = readCoordinate(hotel.latitude, 90);
  const longitude = readCoordinate(hotel.longitude, 180);
  const label = t("View location", "عرض الموقع");
  const wrap = className ? `${styles.wrap} ${className}` : styles.wrap;

  if (latitude === null || longitude === null) {
    const reason = t("Location unavailable", "الموقع غير متاح");
    return (
      <span className={wrap} title={reason} data-view-location="unavailable">
        <button type="button" data-view-location-action className={`button button--outline ${styles.button}`} disabled aria-label={`${label}: ${reason}`}>
          <Icon name="pin" />{label}
        </button>
      </span>
    );
  }

  const name = hotel.name?.trim() || t("Hotel", "الفندق");
  return (
    <span className={wrap} data-view-location="map">
      <button type="button" data-view-location-action className={`button button--outline ${styles.button}`} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Icon name="pin" />{label}
      </button>
      {open && (
        <MapBoundary fallback={<span className={styles.failed} role="alert">{t("The map could not load.", "تعذر تحميل الخريطة.")}</span>}>
          <Suspense fallback={<span className={styles.loading} role="status">{t("Loading map…", "جارٍ تحميل الخريطة…")}</span>}>
            <HotelLocationDialog hotel={{ name, address: hotel.address?.trim() || null, point: { latitude, longitude } }} place={place} onClose={() => setOpen(false)} />
          </Suspense>
        </MapBoundary>
      )}
    </span>
  );
}
