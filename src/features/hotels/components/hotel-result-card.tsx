import { useFavouriteToggle } from "@/features/favourites/heart-button";
import { hotelDisplayAddress, hotelDisplayName } from "../lib/presentation";
import { stayQuery } from "../lib/stay-query";
import type { HotelSearchCriteria } from "@/features/home/schemas/hotel-search.schema";
import { ResponsiveImage as Image } from "@/components/ui/responsive-image";
import { Link } from "react-router-dom";
import { useId, useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { useHotelPreferences } from "@/features/preferences/use-hotel-preferences";
import type { HotelSummary } from "../types";
import type { StayDates } from "../lib/sample-stay";
import { amenityLabels, hotels } from "../data/hotels.fixture";
import { boardPlanLabels, hotelBoardPlans } from "../lib/board-plans";
import { RoomOptions } from "./room-options";
import { HotelRating } from "./hotel-rating";
import { ReducePriceRequest } from "./reduce-price-request";
import { hotelDisplayRate } from "../lib/display-rate";

import styles from "../hotels.module.css";

export function FavouriteButton({
  hotel,
}: {
  hotel: Pick<HotelSummary, "id" | "name">;
}) {
  const { locale, t } = useLocale();
  const favourite = useFavouriteToggle({ kind: "hotel", hotelId: hotel.id });
  if (!favourite.available) return null;
  const name = hotelDisplayName(hotel.name[locale]);
  return (
    <button
      type="button"
      className={styles.heart}
      aria-pressed={favourite.saved}
      aria-busy={favourite.busy || undefined}
      aria-label={favourite.saved ? t(`Remove ${name} from favourites`, `إزالة ${name} من المفضلة`) : t(`Save ${name} to favourites`, `حفظ ${name} في المفضلة`)}
      title={favourite.saved ? t("Remove from favourites", "إزالة من المفضلة") : t("Save to favourites", "حفظ في المفضلة")}
      data-favourite={`hotel:${hotel.id}`}
      onClick={favourite.onClick}
    >
      <Icon name="heart" fill={favourite.saved ? "currentColor" : "none"} />
    </button>
  );
}
const amenityIcons: Partial<Record<keyof typeof amenityLabels, IconName>> = {
  nonSmoking: "nonSmoking",
  roomService: "bell",
  pool: "pool",
  gym: "gym",
  food: "food",
  spa: "spa",
};
export function HotelResultCard({
  hotel,
  booking,
  distanceBadge,
  favourite = false,
  dates,
  eager = false,
}: {
  hotel: HotelSummary;
  booking?: ReactNode;
  /** Shown while an event location is selected on Hotel Search. */
  distanceBadge?: ReactNode;
  favourite?: boolean;
  dates?: StayDates & Partial<Pick<HotelSearchCriteria, "rooms" | "nationality">>;
  eager?: boolean;
}) {
  const { locale, t } = useLocale();
  const compare = useHotelPreferences("comparison");
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const listing = hotels.find((item) => item.id === hotel.id);
  const rate = hotelDisplayRate(hotel);
  const href =
    hotel.detailsHref ?? ("city" in hotel ? `/hotels/${hotel.id}` : undefined);
  return (
    <div>
      <article className={`${styles.resultCard} ${booking ? styles.bookingCard : ""}`}>
        <div className={styles.cardBody}>
          <div className={styles.cardPhotos}>
            <div className={styles.cover}>
              <Image
                src={hotel.photos[0].src}
                alt={hotel.photos[0].label[locale]}
                width={hotel.photos[0].width}
                height={hotel.photos[0].height}
                sizes="(max-width: 599px) 100px, (max-width: 999px) 160px, 180px"
                eager={eager}
              />
              {!booking && <FavouriteButton hotel={hotel} />}
            </div>
            {hotel.photos.length > 1 && (
              <div className={styles.thumbnails}>
                {hotel.photos.slice(1, 4).map((photo) => (
                  <Image
                    key={photo.src}
                    src={photo.src}
                    alt=""
                    width={photo.width}
                    height={photo.height}
                    sizes="60px"
                  />
                ))}
              </div>
            )}
          </div>
        <div className={styles.cardInfo}>
            {href ? (
              <Link
                to={
                  dates
                    ? `${href}?${stayQuery(dates)}`
                    : href
                }
                className={styles.hotelName}
              >
                {hotelDisplayName(hotel.name[locale])}
              </Link>
            ) : (
              <h2 className={styles.hotelName}>{hotelDisplayName(hotel.name[locale])}</h2>
            )}
            <p className={styles.cardAddress}>
              <Icon name="pin" />
              {hotelDisplayAddress(hotel.address[locale], locale)}
            </p>
            <HotelRating stars={hotel.stars} reviewScore={hotel.reviewScore} />
            {hotel.inventoryType === "demo" && <span className={styles.demoInventory}>{t("Demo inventory", "بيانات تجريبية")}</span>}
            {listing && hotelBoardPlans(listing).length > 0 && <ul className={styles.boardBadges} aria-label={t("Listed board offers", "خطط الوجبات المدرجة")}>{hotelBoardPlans(listing).map(plan => <li key={plan}>{boardPlanLabels[plan][locale]}</li>)}</ul>}
            {distanceBadge}
            <ul className={styles.amenities}>
              {hotel.amenities.slice(0, 2).map((a) => (
                <li key={a}>
                  <Icon name={amenityIcons[a] ?? "check"} />
                  {amenityLabels[a][locale]}
                </li>
              ))}
            </ul>
          </div>
          <div className={styles.cardActions}>
            <strong className={styles.rate}>
              {rate.basis === "offer" && <small className={styles.ratePrefix}>{t("From", "من")}</small>}
              <bdi>${rate.amount}</bdi>
            </strong>
            <div className={styles.cardActionButtons}>
              {favourite && (
                <Link to={href ?? "/search"} className={styles.primary}>
                  {t("View Rooms", "عرض الغرف")}
                </Link>
              )}
              {!booking && (
                <button
                  type="button"
                  className={styles.secondary}
                  aria-pressed={compare.ids.includes(hotel.id)}
                  onClick={() => compare.toggle(hotel.id)}
                >
                  {compare.ids.includes(hotel.id)
                    ? t("Selected", "تم الاختيار")
                    : t("Compare", "قارن")}
                </button>
              )}
              {!booking && <ReducePriceRequest hotel={hotel} criteria={dates} />}
            </div>
          </div>
        </div>
        {!favourite && (
          <div className={styles.cardFooter}>
            <div>
              {booking || (
                <>
                  <p>
                    {hotel.breakfast
                      ? t("Breakfast included", "تشمل الإفطار")
                      : t("Room only", "غرفة فقط")}
                  </p>
                  <small>
                    {rate.basis === "offer"
                      ? t("Lowest available rate per night · USD", "أقل سعر متاح لليلة · دولار")
                      : t("Listed rate per night · USD", "السعر المدرج لليلة · دولار")}
                  </small>
                </>
              )}
            </div>
            <button
              type="button"
              className={styles.primary}
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => setOpen(!open)}
            >
              {t("View Rooms", "عرض الغرف")}
              <Icon
                name="chevron"
                style={{ transform: open ? "rotate(180deg)" : undefined }}
              />
            </button>
          </div>
        )}
      </article>
      {!favourite && (
        <div id={panelId} hidden={!open}>
          {open && <RoomOptions hotel={hotel} dates={dates} />}
        </div>
      )}
    </div>
  );
}
