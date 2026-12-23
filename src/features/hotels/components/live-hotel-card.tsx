import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import type { B2BHotel, B2BHotelSearchResult } from "../api/b2b-hotel-search";
import { bookingAllowed, breakfastAvailability, hotelImageUrl, mealLabel, roomOptions, verifiedPrice } from "../lib/live-hotels";
import styles from "./live-hotel-card.module.css";
import { ViewLocationButton } from "./view-location-button";
import { HeartButton } from "@/features/favourites/heart-button";
import { formatMinor } from "@/features/offline/api/b2b-offline";
import { OfflinePhoto } from "@/features/offline/components/offline-photo";

type ResultFlags = Pick<B2BHotelSearchResult, "pricingVerified" | "bookingEnabled" | "currency">;

/**
 * A hotel from the B2B search, showing only what the API returned. Missing fields are left out or
 * labelled as missing; nothing is filled in. There is no details link and no booking action, because
 * no details endpoint, stable hotel ID or booking flow exists yet.
 */
/** The rooms action: a link when the hotel has a real hid, a short note when it doesn't. */
export type RoomsAction = { href: string; state: unknown } | "unavailable";

export function LiveHotelCard({ hotel, result, variant = "full", eager = false, rooms, showLocation = false, city }: {
  /** Shown on the results page only. */
  rooms?: RoomsAction;
  /** "View location" next to the rooms action; opt-in, search results only (not Home, not similar hotels). */
  showLocation?: boolean;
  /** Destination city, added to the "View location" query. */
  city?: string;
  hotel: B2BHotel;
  result: ResultFlags;
  /** "row": the results list (horizontal when the card has room, stacked otherwise). */
  variant?: "full" | "compact" | "row";
  eager?: boolean;
}) {
  const { t, locale } = useLocale();
  const titleId = useId();
  const [imageFailed, setImageFailed] = useState(false);
  const image = imageFailed ? null : hotelImageUrl(hotel.image);
  const offline = hotel.offline;
  // An offline card's price is the offer's total in its own currency (USD), exactly as the backend priced it.
  const price = offline ? null : verifiedPrice(hotel, result);
  const options = roomOptions(hotel.rooms);
  const breakfast = breakfastAvailability(hotel.rooms);
  const stars = hotel.stars && hotel.stars > 0 ? hotel.stars : null;
  // A short summary: at most two distinct room types, the rest behind "Show more".
  const visibleRooms = variant === "compact" ? 0 : 2;
  const name = hotel.name ?? t("Hotel name not provided", "لم يُذكر اسم الفندق");
  const lang = locale === "ar" ? "ar" : "en";

  return (
    <article className={styles.card} data-variant={variant} aria-labelledby={titleId} data-live-hotel data-offline={offline?.propertyId}>
      <div className={styles.media}>
        {offline ? <OfflinePhoto photoId={offline.photoId} eager={eager} /> : image ? (
          <img src={image} alt="" loading={eager ? "eager" : "lazy"} decoding="async" referrerPolicy="no-referrer" onError={() => setImageFailed(true)} />
        ) : (
          <div className={styles.placeholder} data-image-missing>
            <span className={styles.placeholderIcon} aria-hidden="true"><Icon name="building" /></span>
            <span>{t("No photo provided", "لم تُقدَّم صورة")}</span>
          </div>
        )}
        {hotel.hid && (
          <HeartButton label={name} target={{ kind: "hotel", hotelId: String(hotel.hid), live: { name: hotel.name, address: hotel.address, stars, image: hotel.image, hotelName: null, bedding: null } }} />
        )}
      </div>

      <div className={styles.body}>
        {offline && <p className={styles.status} data-offline-badge><Icon name="building" />{t("Royal offline deal", "عرض رويال المباشر")}</p>}
        {stars !== null && (
          <p className={styles.stars} role="img" aria-label={t(`${stars}-star hotel`, `فندق ${stars} نجوم`)}>
            <span aria-hidden="true">{Array.from({ length: Math.round(stars) }, (_, index) => <Icon key={index} name="star" />)}</span>
            <span className={styles.starText} aria-hidden="true">{t(`${stars}-star`, `${stars} نجوم`)}</span>
          </p>
        )}
        <h3 id={titleId} className={styles.name} data-missing={hotel.name ? undefined : true} title={name}><bdi>{name}</bdi></h3>
        {hotel.address && (
          <p className={styles.address}><Icon name="pin" /><span><bdi>{hotel.address}</bdi></span></p>
        )}

        <ul className={styles.facts} aria-label={t("Room summary", "ملخص الغرف")}>
          <li><Icon name="bed" />{options.length
            ? t(`${options.length} room ${options.length === 1 ? "option" : "options"}`, `${options.length} ${options.length === 1 ? "خيار غرفة" : "خيارات غرف"}`)
            : t("Room details not provided", "لم تُذكر تفاصيل الغرف")}</li>
          {breakfast === "some" && <li data-tone="positive"><Icon name="food" />{t("Breakfast available", "الإفطار متاح")}</li>}
          {breakfast === "none" && <li><Icon name="food" />{t("No breakfast", "بدون إفطار")}</li>}
        </ul>

        {visibleRooms > 0 && options.length > 0 && (
          <div className={styles.rooms}>
            <ul>
              {options.slice(0, visibleRooms).map((option, index) => <RoomLine key={index} option={option} lang={lang} />)}
            </ul>
            {options.length > visibleRooms && (
              <details>
                <summary>{t(`Show ${options.length - visibleRooms} more`, `عرض ${options.length - visibleRooms} أخرى`)}</summary>
                <ul>{options.slice(visibleRooms).map((option, index) => <RoomLine key={index} option={option} lang={lang} />)}</ul>
              </details>
            )}
          </div>
        )}
      </div>

      <footer className={styles.footer}>
        <div className={styles.price} data-price={offline ? "offline" : price ? "verified" : "on-request"}>
          {offline ? (
            <>
              <small>{t("From", "من")}</small>
              <strong><bdi dir="ltr">{formatMinor(offline.priceMinor, offline.currency)}</bdi></strong>
            </>
          ) : price ? (
            <>
              <small>{t("From", "من")}</small>
              <strong><bdi>{new Intl.NumberFormat(locale, { style: "currency", currency: price.currency }).format(price.amount)}</bdi></strong>
            </>
          ) : (
            // Unverified prices are never shown; one general notice above the results explains why.
            <strong className={styles.noPrice}>{t("Price on request", "السعر عند الطلب")}</strong>
          )}
        </div>
        {offline ? <span className={styles.status} data-offline-status><Icon name="hourglass" />{t("Confirmed manually by Royal", "تؤكدها رويال يدويًا")}</span> : bookingAllowed(hotel, result) && (
          <span className={styles.status} data-bookable><Icon name="check" />{t("Bookable · contact us to book", "قابل للحجز · تواصل معنا للحجز")}</span>
        )}
      </footer>
      {(rooms || showLocation) && (
        <div className={styles.roomsAction}>
          <div className={styles.actions}>
            {rooms === "unavailable" ? (
              <p className={styles.roomsUnavailable}>{t("Room rates aren't available for this hotel yet.", "أسعار الغرف غير متاحة لهذا الفندق بعد.")}</p>
            ) : rooms ? (
              <Link to={rooms.href} state={rooms.state} className="button button--primary" aria-describedby={titleId}>
                {offline ? t("View offers", "عرض العروض") : t("View rooms", "عرض الغرف")}<Icon name="arrowRight" />
              </Link>
            ) : null}
            {showLocation && <ViewLocationButton hotel={{ name: hotel.name, address: hotel.address, city, latitude: hotel.latitude, longitude: hotel.longitude }} />}
          </div>
        </div>
      )}
    </article>
  );
}

function RoomLine({ option, lang }: { option: ReturnType<typeof roomOptions>[number]; lang: "en" | "ar" }) {
  const { t } = useLocale();
  const meal = option.meal ? mealLabel(option.meal, lang) : option.breakfast === true ? t("Breakfast included", "يشمل الإفطار") : null;
  return (
    <li>
      <span className={styles.roomName}>{option.name ? <bdi>{option.name}</bdi> : t("Room type not provided", "لم يُذكر نوع الغرفة")}</span>
      {(meal || option.bedding) && (
        <span className={styles.roomMeta}>
          {meal && <bdi>{meal}</bdi>}
          {meal && option.bedding && " · "}
          {option.bedding && <bdi>{option.bedding}</bdi>}
        </span>
      )}
    </li>
  );
}

/** Loading placeholders shaped like the cards. */
export function LiveHotelCardSkeleton({ variant = "full" }: { variant?: "full" | "compact" | "row" }) {
  return (
    <div className={styles.card} data-variant={variant} data-skeleton aria-hidden="true">
      <div className={`${styles.media} ${styles.shimmer}`} />
      <div className={styles.body}>
        <span className={`${styles.line} ${styles.shimmer}`} style={{ width: "30%" }} />
        <span className={`${styles.line} ${styles.lineLg} ${styles.shimmer}`} style={{ width: "80%" }} />
        <span className={`${styles.line} ${styles.shimmer}`} style={{ width: "60%" }} />
        <span className={`${styles.line} ${styles.shimmer}`} style={{ width: "45%" }} />
      </div>
      <div className={styles.footer}><span className={`${styles.line} ${styles.shimmer}`} style={{ width: "40%" }} /></div>
    </div>
  );
}
