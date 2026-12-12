import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { HeartButton } from "@/features/favourites/heart-button";
import type { TopRatedHotel } from "../api/top-rated-hotels";
import { hotelImageUrl } from "../lib/live-hotels";
import { roomsPath, type RoomsHotelSummary } from "../lib/rooms-route";
import styles from "./live-hotel-card.module.css";

/**
 * A hotel from GET /topRated, in the live hotel card's frame. The list has no prices or rooms, so the
 * card shows neither; "View rooms" asks for them with the stay in `stay`.
 */
export function TopRatedHotelCard({ hotel, stay }: { hotel: TopRatedHotel; stay: string }) {
  const { t } = useLocale();
  const titleId = useId();
  const [imageFailed, setImageFailed] = useState(false);
  const image = imageFailed ? null : hotelImageUrl(hotel.image_url);
  const stars = hotel.stars && hotel.stars > 0 ? hotel.stars : null;
  const place = hotel.city && !hotel.address?.toLowerCase().includes(hotel.city.toLowerCase())
    ? [hotel.address, hotel.city].filter(Boolean).join(", ")
    : hotel.address;
  const summary: RoomsHotelSummary | null = hotel.hid
    ? { hid: hotel.hid, name: hotel.name, address: hotel.address, stars, image: hotel.image_url, latitude: null, longitude: null }
    : null;

  return (
    <article className={styles.card} data-variant="compact" aria-labelledby={titleId} data-live-hotel>
      <div className={styles.media}>
        {image ? (
          <img src={image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setImageFailed(true)} />
        ) : (
          <div className={styles.placeholder} data-image-missing>
            <span className={styles.placeholderIcon} aria-hidden="true"><Icon name="building" /></span>
            <span>{t("No photo provided", "لم تُقدَّم صورة")}</span>
          </div>
        )}
        {hotel.hid && (
          <HeartButton label={hotel.name} target={{ kind: "hotel", hotelId: String(hotel.hid), live: { name: hotel.name, address: hotel.address, stars, image: hotel.image_url, hotelName: null, bedding: null } }} />
        )}
      </div>

      <div className={styles.body}>
        {stars !== null && (
          <p className={styles.stars} role="img" aria-label={t(`${stars}-star hotel`, `فندق ${stars} نجوم`)}>
            <span aria-hidden="true">{Array.from({ length: Math.round(stars) }, (_, index) => <Icon key={index} name="star" />)}</span>
            <span className={styles.starText} aria-hidden="true">{t(`${stars}-star`, `${stars} نجوم`)}</span>
          </p>
        )}
        <h3 id={titleId} className={styles.name} title={hotel.name}><bdi>{hotel.name}</bdi></h3>
        {place && (
          <p className={styles.address}><Icon name="pin" /><span><bdi>{place}</bdi></span></p>
        )}
      </div>

      <div className={styles.roomsAction}>
        <div className={styles.actions}>
          {summary ? (
            <Link to={roomsPath(summary.hid, stay)} state={{ hotel: summary }} className="button button--primary" aria-describedby={titleId}>
              {t("View rooms", "عرض الغرف")}<Icon name="arrowRight" />
            </Link>
          ) : (
            <p className={styles.roomsUnavailable}>{t("Room rates aren't available for this hotel yet.", "أسعار الغرف غير متاحة لهذا الفندق بعد.")}</p>
          )}
        </div>
      </div>
    </article>
  );
}
