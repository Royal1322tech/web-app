import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { googleMapsUrl, type HotelCoordinates } from "../lib/map-link";
import styles from "./view-location-button.module.css";

/**
 * "View location": opens Google Maps in a new tab at the hotel's coordinates. Without valid
 * coordinates it is shown disabled with the tooltip "Location unavailable" (the tooltip sits on a
 * wrapper because a disabled button doesn't show its own title in every browser).
 */
export function ViewLocationButton({ coordinates, className }: { coordinates: HotelCoordinates | null; className?: string }) {
  const { t } = useLocale();
  const href = googleMapsUrl(coordinates?.latitude, coordinates?.longitude);
  const label = t("View location", "عرض الموقع");
  const wrap = className ? `${styles.wrap} ${className}` : styles.wrap;

  if (!href) {
    const reason = t("Location unavailable", "الموقع غير متاح");
    return (
      <span className={wrap} title={reason} data-view-location="unavailable">
        <button type="button" data-view-location-action className={`button button--outline ${styles.button}`} disabled aria-label={`${label}: ${reason}`}>
          <Icon name="pin" />{label}
        </button>
      </span>
    );
  }

  return (
    <span className={wrap} data-view-location="available">
      <a data-view-location-action href={href} target="_blank" rel="noopener noreferrer" className={`button button--outline ${styles.button}`}>
        <Icon name="pin" />{label}
      </a>
    </span>
  );
}
