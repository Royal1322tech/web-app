import { useEffect, useId, type KeyboardEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Icon } from "@/components/ui/icon";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { Workspace } from "@/features/demo/shared";
import { HotelRating } from "@/features/hotels/components/hotel-rating";
import { hotels as hotelListings } from "@/features/hotels/data/hotels.fixture";
import { roomsForHotel } from "@/features/hotels/data/rooms.fixture";
import { hotelDisplayAddress, hotelDisplayName } from "@/features/hotels/lib/presentation";
import { useLocale } from "@/features/localization/locale-provider";
import { savedHotelCatalog } from "@/features/preferences/saved-hotel-catalog";
import { favouriteKey, favourites, favouritesAvailable, useFavourites, type FavouriteItem } from "./favourites-store";
import { HeartButton } from "./heart-button";
import styles from "./favourites-page.module.css";

type Tab = "hotels" | "rooms";

/*
 * My Favourites. Shows what was saved, read from the hotel catalogue (never a stored price): a saved
 * item is not an offer, so every action opens the normal search/availability flow for current dates,
 * prices and cancellation terms.
 */
export function FavouritesPage() {
  const { t } = useLocale();
  const state = useFavourites();
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get("tab") === "rooms" ? "rooms" : "hotels";
  const id = useId();
  useEffect(() => { favourites.load(); }, []);
  const hotels = state.items.filter((item) => item.kind === "hotel");
  const rooms = state.items.filter((item) => item.kind === "room");
  const setTab = (next: Tab) => setParams(next === "rooms" ? { tab: "rooms" } : {}, { replace: true });
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = tab === "hotels" ? "rooms" : "hotels";
    setTab(next);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  };
  const tabs: [Tab, string, number][] = [["hotels", t("Hotels", "الفنادق"), hotels.length], ["rooms", t("Rooms", "الغرف"), rooms.length]];

  if (!favouritesAvailable) {
    return <Workspace title={t("My Favourites", "مفضلتي")}><div className={styles.state} data-favourites-state="unavailable"><h2>{t("Favourites aren't available yet", "المفضلة غير متاحة حاليًا")}</h2><p>{t("Saving hotels and rooms to your account is coming soon.", "حفظ الفنادق والغرف في حسابك سيتوفر قريبًا.")}</p><Link className="button button--primary" to="/search">{t("Explore hotels", "استكشف الفنادق")}</Link></div></Workspace>;
  }
  return (
    <Workspace title={t("My Favourites", "مفضلتي")}>
      <div className={styles.page} data-favourites-page>
        <p className={styles.note}><Icon name="info" aria-hidden="true" />{t("Saved on this browser. Prices aren't saved: check availability for current prices and cancellation terms.", "محفوظة في هذا المتصفح. لا تُحفظ الأسعار: تحقق من التوفر لمعرفة الأسعار وشروط الإلغاء الحالية.")}</p>
        <div className={styles.tabs} role="tablist" aria-label={t("Favourites", "المفضلة")}>
          {tabs.map(([key, label, count]) => (
            <button key={key} id={`${id}-tab-${key}`} type="button" role="tab" aria-selected={tab === key} aria-controls={`${id}-panel`} tabIndex={tab === key ? 0 : -1} className={styles.tab} onClick={() => setTab(key)} onKeyDown={onKey}>
              {label}{state.status === "ready" && <span className={styles.count}>{count}</span>}
            </button>
          ))}
        </div>
        <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${tab}`} className={styles.panel}>
          {(state.status === "loading" || state.status === "idle") && <ul className={styles.grid} aria-busy="true" data-favourites-state="loading">{[0, 1, 2].map((n) => <li key={n} className={styles.skeleton} />)}</ul>}
          {state.status === "error" && <div className={styles.state} role="alert" data-favourites-state="error"><h2>{t("Favourites couldn't be loaded", "تعذر تحميل المفضلة")}</h2><button type="button" className="button button--primary" onClick={() => favourites.load(true)}>{t("Try again", "حاول مرة أخرى")}</button></div>}
          {state.status === "ready" && tab === "hotels" && (hotels.length ? <ul className={styles.grid}>{hotels.map((item) => <HotelFavourite key={favouriteKey(item)} item={item} />)}</ul> : <Empty kind="hotels" />)}
          {state.status === "ready" && tab === "rooms" && (rooms.length ? <ul className={styles.grid}>{rooms.map((item) => <RoomFavourite key={favouriteKey(item)} item={item} />)}</ul> : <Empty kind="rooms" />)}
        </div>
      </div>
    </Workspace>
  );
}

function Empty({ kind }: { kind: Tab }) {
  const { t } = useLocale();
  return (
    <div className={styles.state} data-favourites-state="empty">
      <span className={styles.stateIcon} aria-hidden="true"><Icon name="heart" /></span>
      <h2>{kind === "hotels" ? t("No saved hotels yet", "لا توجد فنادق محفوظة بعد") : t("No saved rooms yet", "لا توجد غرف محفوظة بعد")}</h2>
      <p>{kind === "hotels" ? t("Tap the heart on a hotel photo to save it here.", "اضغط على القلب في صورة الفندق لحفظه هنا.") : t("Tap the heart next to a room to save it here.", "اضغط على القلب بجوار الغرفة لحفظها هنا.")}</p>
      <Link className="button button--primary" to="/search">{t("Explore hotels", "استكشف الفنادق")}</Link>
    </div>
  );
}

function Missing({ item, label }: { item: FavouriteItem; label: string }) {
  const { t } = useLocale();
  return (
    <li className={styles.card} data-favourite-card={favouriteKey(item)} data-missing>
      <div className={styles.media}><div className={styles.noPhoto}><Icon name="heart" aria-hidden="true" /></div></div>
      <div className={styles.body}><h3>{label}</h3><p className={styles.muted}>{t("This item is no longer available.", "هذا العنصر لم يعد متاحًا.")}</p>
        <div className={styles.actions}><button type="button" className="button button--outline" onClick={() => void favourites.toggle(item)}>{t("Remove", "إزالة")}</button></div></div>
    </li>
  );
}

function HotelFavourite({ item }: { item: FavouriteItem }) {
  const { t, locale } = useLocale();
  const hotel = savedHotelCatalog.find((entry) => entry.id === item.hotelId);
  if (!hotel) return <Missing item={item} label={t("Saved hotel", "فندق محفوظ")} />;
  const name = hotelDisplayName(hotel.name[locale]);
  const listing = hotelListings.find((entry) => entry.id === hotel.id);
  const photo = hotel.photos[0];
  return (
    <li className={styles.card} data-favourite-card={favouriteKey(item)}>
      <div className={styles.media}>
        {photo && <ResponsiveImage src={photo.src} alt={name} width={photo.width} height={photo.height} sizes="(max-width: 599px) 92vw, (max-width: 1199px) 44vw, 360px" />}
        <HeartButton target={{ kind: "hotel", hotelId: hotel.id }} label={name} />
      </div>
      <div className={styles.body}>
        <h3>{name}</h3>
        <p className={styles.muted}><Icon name="pin" aria-hidden="true" /><bdi>{listing ? `${listing.city[locale]} · ` : ""}{hotelDisplayAddress(hotel.address[locale], locale)}</bdi></p>
        {hotel.stars && <HotelRating stars={hotel.stars} />}
        <div className={styles.actions}>
          <Link className="button button--primary" to={hotel.detailsHref ? `${hotel.detailsHref}#rooms` : "/search"}>{t("Check availability", "تحقق من التوفر")}</Link>
        </div>
      </div>
    </li>
  );
}

function RoomFavourite({ item }: { item: FavouriteItem }) {
  const { t, locale } = useLocale();
  const hotel = hotelListings.find((entry) => entry.id === item.hotelId);
  const room = hotel ? roomsForHotel(hotel.id).find((entry) => entry.id === item.roomId) : undefined;
  if (!hotel || !room) return <Missing item={item} label={t("Saved room", "غرفة محفوظة")} />;
  const hotelName = hotelDisplayName(hotel.name[locale]);
  const photo = room.photos[0];
  return (
    <li className={styles.card} data-favourite-card={favouriteKey(item)}>
      <div className={styles.media}>
        {photo && <ResponsiveImage src={photo.src} alt={room.name[locale]} width={photo.width} height={photo.height} sizes="(max-width: 599px) 92vw, (max-width: 1199px) 44vw, 360px" />}
        <HeartButton target={{ kind: "room", hotelId: hotel.id, roomId: room.id }} label={room.name[locale]} />
      </div>
      <div className={styles.body}>
        <h3>{room.name[locale]}</h3>
        <p className={styles.muted}><Icon name="building" aria-hidden="true" /><bdi>{hotelName}</bdi></p>
        <ul className={styles.facts}>
          <li><Icon name="bed" aria-hidden="true" />{room.bed[locale]}</li>
          <li><Icon name="size" aria-hidden="true" /><bdi>{room.size} m²</bdi></li>
          <li><Icon name="users" aria-hidden="true" />{t(`Up to ${room.occupancy.maxAdults} adults`, `حتى ${room.occupancy.maxAdults} بالغين`)}</li>
        </ul>
        <div className={styles.actions}>
          <Link className="button button--primary" to={`/hotels/${hotel.id}#rooms`}>{t("Check availability", "تحقق من التوفر")}</Link>
        </div>
      </div>
    </li>
  );
}
