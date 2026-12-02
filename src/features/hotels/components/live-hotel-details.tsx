import { lazy, Suspense, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import type { RoomsRequest } from "../api/b2b-hotel-rooms";
import { findDestination } from "../data/destinations";
import { destinationName } from "../lib/destination-name";
import { hotelImageUrl } from "../lib/live-hotels";
import { roomsActionFor, type RoomsHotelSummary, type SimilarHotels } from "../lib/rooms-route";
import { readCoordinate, type HotelCoordinates } from "../lib/map-link";
import { ViewLocationButton } from "./view-location-button";
import type { readStayQuery } from "../lib/stay-query";
import { MapBoundary } from "./hotel-location";
import { LiveHotelCard } from "./live-hotel-card";

const SingleHotelMap = lazy(() => import("./single-hotel-map"));
import styles from "./live-hotel-details.module.css";

/*
 * The original hotel details layout (gallery, facilities, check-in, overview, alternative dates,
 * price by date, hotels you may like) for a real hotel. The B2B API sends a hotel's name, address,
 * stars and one image from the search, then its rates; there's no hotel content endpoint
 * (GET /b2b/hotels/{hid} isn't built) and no daily-price endpoint. So each section shows what the API
 * sent, or says plainly that it wasn't provided. Nothing here is invented.
 */
type Criteria = NonNullable<ReturnType<typeof readStayQuery>>;

export function LiveHotelIntro({ title, summary, criteria, request, location }: { title: string; summary: RoomsHotelSummary | null; criteria: Criteria; request: RoomsRequest; location?: HotelCoordinates | null }) {
  const { t, locale } = useLocale();
  const [imageFailed, setImageFailed] = useState(false);
  const image = imageFailed ? null : hotelImageUrl(summary?.image ?? null);
  const place = findDestination(criteria.destination);
  const date = (value: string) => new Date(`${value}T00:00:00Z`).toLocaleDateString(locale, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  const lat = readCoordinate(location?.latitude, 90);
  const lng = readCoordinate(location?.longitude, 180);
  const mapPoint = lat !== null && lng !== null ? { latitude: lat, longitude: lng } : null;
  const nights = Math.round((Date.parse(criteria.checkOut) - Date.parse(criteria.checkIn)) / 86_400_000);
  const adults = criteria.rooms.reduce((sum, room) => sum + room.adults, 0);
  const children = criteria.rooms.reduce((sum, room) => sum + room.childAges.length, 0);
  const country = new Intl.DisplayNames([locale], { type: "region" }).of(request.residency.toUpperCase()) ?? request.residency.toUpperCase();
  const stars = summary?.stars ? Math.round(summary.stars) : null;
  return (
    <div className={styles.intro} data-hotel-intro>
      <div className={styles.gallery} data-gallery={image ? "one" : "none"}>
        {image ? (
          <figure className={styles.mainImage}>
            <img src={image} alt={t(`${title}, main photo`, `${title}، الصورة الرئيسية`)} referrerPolicy="no-referrer" onError={() => setImageFailed(true)} />
            <figcaption><bdi dir="ltr">1/1</bdi></figcaption>
          </figure>
        ) : (
          <div className={`${styles.mainImage} ${styles.noPhoto}`} data-image-missing>
            <span aria-hidden="true"><Icon name="building" /></span>
            <small>{t("No photo provided", "لم تُقدَّم صورة")}</small>
          </div>
        )}
        <p className={styles.galleryNote}>{t("More photos aren't provided for this hotel yet.", "لم تُقدَّم صور أخرى لهذا الفندق بعد.")}</p>
      </div>

      <div className={styles.titleRow}>
        <div className={styles.titleBlock}>
          {stars ? <p className={styles.stars} aria-label={t(`${stars}-star hotel`, `فندق ${stars} نجوم`)}><span aria-hidden="true">{"★".repeat(stars)}</span></p> : null}
          <h1 className={styles.title}><bdi>{title}</bdi></h1>
          {(summary?.address || criteria.destination) && (
            <p className={styles.address}><Icon name="pin" /><bdi>{summary?.address ?? (place ? t(place.name.en, place.name.ar) : destinationName(criteria.destination, locale))}</bdi></p>
          )}
          <div className={styles.locationAction} data-hotel-location>
            <ViewLocationButton hotel={{ name: summary?.name, address: summary?.address, city: place?.name.en ?? destinationName(criteria.destination, "en"), latitude: location?.latitude, longitude: location?.longitude }} />
          </div>
          <div className={styles.mapBlock} data-hotel-map>
            {mapPoint ? (
              <MapBoundary fallback={<p className={styles.mapNote} role="status" data-hotel-map-state="failed">{t("The map could not load.", "تعذر تحميل الخريطة.")}</p>}>
                <Suspense fallback={<p className={styles.mapNote} role="status">{t("Loading map…", "جارٍ تحميل الخريطة…")}</p>}>
                  <SingleHotelMap point={mapPoint} label={title} />
                </Suspense>
              </MapBoundary>
            ) : (
              <p className={styles.mapNote} role="status" data-hotel-map-state="no-coordinates">{t("The map isn't available: this hotel's coordinates weren't provided.", "الخريطة غير متاحة: لم تُقدَّم إحداثيات هذا الفندق.")}</p>
            )}
          </div>
          <div className={styles.facilities} data-facilities="not-provided">
            <Icon name="info" aria-hidden="true" />
            <span>{t("Facilities and amenities aren't provided for this hotel yet.", "لم تُقدَّم المرافق والخدمات لهذا الفندق بعد.")}</span>
          </div>
        </div>
        <aside className={styles.sideCard} aria-label={t("Check-in and your stay", "الوصول وإقامتك")}>
          <dl className={styles.times} data-check-times="not-supplied">
            <div><dt>{t("Check-in time", "وقت الوصول")}</dt><dd>{t("Not supplied", "غير متوفر")}</dd></div>
            <div><dt>{t("Check-out time", "وقت المغادرة")}</dt><dd>{t("Not supplied", "غير متوفر")}</dd></div>
          </dl>
          <dl className={styles.stay} aria-label={t("Your stay", "إقامتك")}>
            <div><dt>{t("Check-in", "الوصول")}</dt><dd><bdi>{date(criteria.checkIn)}</bdi></dd></div>
            <div><dt>{t("Check-out", "المغادرة")}</dt><dd><bdi>{date(criteria.checkOut)}</bdi></dd></div>
            <div><dt>{t("Nights", "الليالي")}</dt><dd>{nights}</dd></div>
            <div>
              <dt>{t("Guests", "النزلاء")}</dt>
              <dd>{t(`${criteria.rooms.length} ${criteria.rooms.length === 1 ? "room" : "rooms"}, ${adults} ${adults === 1 ? "adult" : "adults"}${children ? `, ${children} ${children === 1 ? "child" : "children"}` : ""}`,
                `${criteria.rooms.length} غرف، ${adults} بالغين${children ? `، ${children} أطفال` : ""}`)}</dd>
            </div>
            <div><dt>{t("Nationality", "الجنسية")}</dt><dd>{country}</dd></div>
            <div><dt>{t("Currency", "العملة")}</dt><dd><bdi>{request.currency}</bdi></dd></div>
          </dl>
        </aside>
      </div>

      <section className={styles.overview} aria-labelledby="hotel-overview">
        <h2 id="hotel-overview">{t("Overview", "نظرة عامة")}</h2>
        <details>
          <summary>{t("View More", "عرض المزيد")}</summary>
          <p data-overview="not-provided">{t("A description, policies and other hotel information haven't been provided for this hotel yet. Ask Royal Vacation if you need them before booking.", "لم يُقدَّم وصف الفندق وسياساته ومعلوماته الأخرى بعد. اسأل رويال فاكيشن إذا كنت تحتاجها قبل الحجز.")}</p>
        </details>
      </section>
    </div>
  );
}

/** "Alternative Date": nearby dates need daily prices, which the API doesn't provide. */
export function AlternativeDates() {
  const { t } = useLocale();
  return (
    <details className={styles.alternative} data-alternative-dates="unavailable">
      <summary><Icon name="calendar" aria-hidden="true" /><strong>{t("Alternative Date", "تاريخ بديل")}</strong><span>{t("Check prices on nearby dates", "تحقق من الأسعار في التواريخ القريبة")}</span></summary>
      <p>{t("Prices for nearby dates aren't available yet. To compare, change the dates in the search above: rates are loaded for the dates you choose.", "أسعار التواريخ القريبة غير متاحة بعد. للمقارنة، غيّر التواريخ في البحث أعلاه: تُحمَّل الأسعار للتواريخ التي تختارها.")}</p>
    </details>
  );
}

/** "Price by date": the chart needs daily prices; none are drawn without them. */
export function PriceByDate() {
  const { t } = useLocale();
  return (
    <section className={styles.priceByDate} aria-labelledby="price-by-date" data-price-chart="unavailable">
      <h2 id="price-by-date">{t("Price by date", "السعر حسب التاريخ")}</h2>
      <div className={styles.chartEmpty}>
        <span aria-hidden="true" className={styles.chartAxis} />
        <p>{t("Daily prices aren't provided by the supplier yet, so no chart is shown. Listed prices are confirmed only by the price check when you choose a room.", "لا يقدّم المورد الأسعار اليومية بعد، لذلك لا يُعرض رسم بياني. لا تتأكد الأسعار المعروضة إلا بالتحقق من السعر عند اختيار غرفة.")}</p>
      </div>
    </section>
  );
}

/** Other hotels from the same search page (no extra request). Omitted when there are none. */
export function HotelsYouMayLike({ similar, query }: { similar: SimilarHotels | null; query: string }) {
  const { t } = useLocale();
  if (!similar) return null;
  const page = { hotels: similar.hotels, ...similar.flags };
  return (
    <section className={styles.mayLike} aria-labelledby="hotels-may-like" data-similar-hotels>
      <h2 id="hotels-may-like">{t("Hotels You May Like", "فنادق قد تعجبك")}</h2>
      <p className={styles.mayLikeNote}>{t("From the same search: their rooms and prices load when you open one.", "من نفس البحث: تُحمَّل غرفها وأسعارها عند فتح أحدها.")}</p>
      <ul className={styles.mayLikeGrid}>
        {similar.hotels.map((hotel, index) => (
          <li key={`${hotel.hid}-${index}`}><LiveHotelCard hotel={hotel} result={similar.flags} variant="compact" rooms={roomsActionFor(hotel, query, page)} /></li>
        ))}
      </ul>
    </section>
  );
}
