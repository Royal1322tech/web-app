import { useEffect, useId, useState, type KeyboardEvent } from "react";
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
import { useTravelPreferences } from "@/features/preferences/travel-preferences";
import { defaultSearchCriteria } from "@/features/hotels/lib/default-hotel-search";
import { hotelImageUrl } from "@/features/hotels/lib/live-hotels";
import { roomsPath, type RoomsHotelSummary } from "@/features/hotels/lib/rooms-route";
import { stayQuery } from "@/features/hotels/lib/stay-query";
import { apiAuthEnabled } from "@/features/auth/auth-config";
import { b2bSession } from "@/features/auth/b2b-session";
import { ApiError } from "@/lib/api/client";
import { listFavouriteHotels, type FavouriteHotelPage } from "./b2b-favourites";
import { favouriteKey, favourites, useFavourites, type FavouriteItem } from "./favourites-store";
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
  // Real sign-in: saved hotels come from the server (its total), rooms from this browser.
  const [serverTotal, setServerTotal] = useState<number | null>(null);
  const tabs: [Tab, string, number | null][] = [["hotels", t("Hotels", "الفنادق"), apiAuthEnabled ? serverTotal : hotels.length], ["rooms", t("Rooms", "الغرف"), rooms.length]];

  return (
    <Workspace title={t("My Favourites", "مفضلتي")}>
      <div className={styles.page} data-favourites-page>
        <p className={styles.note}><Icon name="info" aria-hidden="true" />{t("Prices aren't saved: check availability for current prices and cancellation terms.", "لا تُحفظ الأسعار: تحقق من التوفر لمعرفة الأسعار وشروط الإلغاء الحالية.")}</p>
        <div className={styles.tabs} role="tablist" aria-label={t("Favourites", "المفضلة")}>
          {tabs.map(([key, label, count]) => (
            <button key={key} id={`${id}-tab-${key}`} type="button" role="tab" aria-selected={tab === key} aria-controls={`${id}-panel`} tabIndex={tab === key ? 0 : -1} className={styles.tab} onClick={() => setTab(key)} onKeyDown={onKey}>
              {label}{(key === "hotels" && apiAuthEnabled ? count != null : state.status === "ready") && <span className={styles.count}>{count}</span>}
            </button>
          ))}
        </div>
        <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${tab}`} className={styles.panel}>
          {apiAuthEnabled && tab === "hotels" ? <ServerHotels onTotal={setServerTotal} /> : <>
          {(state.status === "loading" || state.status === "idle") && <ul className={styles.grid} aria-busy="true" data-favourites-state="loading">{[0, 1, 2].map((n) => <li key={n} className={styles.skeleton} />)}</ul>}
          {state.status === "error" && <div className={styles.state} role="alert" data-favourites-state="error"><h2>{t("Favourites couldn't be loaded", "تعذر تحميل المفضلة")}</h2><button type="button" className="button button--primary" onClick={() => favourites.load(true)}>{t("Try again", "حاول مرة أخرى")}</button></div>}
          {state.status === "ready" && tab === "hotels" && (hotels.length ? <ul className={styles.grid}>{hotels.map((item) => <HotelFavourite key={favouriteKey(item)} item={item} />)}</ul> : <Empty kind="hotels" />)}
          {state.status === "ready" && tab === "rooms" && (rooms.length ? <ul className={styles.grid}>{rooms.map((item) => <RoomFavourite key={favouriteKey(item)} item={item} />)}</ul> : <Empty kind="rooms" />)}
          </>}
        </div>
      </div>
    </Workspace>
  );
}

type ServerLoad = { status: "loading" } | { status: "ready"; data: FavouriteHotelPage } | { status: "error"; rateLimited: boolean };

/** Real sign-in: the saved hotels on the server, a page at a time; a heart removal drops the card. */
function ServerHotels({ onTotal }: { onTotal: (total: number | null) => void }) {
  const { t } = useLocale();
  const { hotels } = useFavourites();
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const key = `${page}|${attempt}`;
  const [result, setResult] = useState<{ key: string; load: ServerLoad } | null>(null);
  const load: ServerLoad = result?.key === key ? result.load : { status: "loading" };
  useEffect(() => {
    const token = b2bSession.token();
    if (!token) return;
    const controller = new AbortController();
    const requestedAt = favourites.clock();
    listFavouriteHotels(page, { token, signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        if (!data.items.length && page > data.lastPage) { setPage(data.lastPage); return; }
        favourites.applyHotelFlags(data.items.map((item) => [item.hid, true] as const), requestedAt);
        setResult({ key, load: { status: "ready", data } });
      })
      .catch((error: unknown) => { if (!controller.signal.aborted) setResult({ key, load: { status: "error", rateLimited: error instanceof ApiError && error.kind === "rate_limited" } }); });
    return () => controller.abort();
  }, [key, page]);
  const shown = load.status === "ready" ? load.data.items.filter((item) => hotels[String(item.hid)] !== false) : [];
  const total = load.status === "ready" ? Math.max(0, load.data.total - (load.data.items.length - shown.length)) : null;
  useEffect(() => { onTotal(total); }, [onTotal, total]);

  if (load.status === "loading") return <ul className={styles.grid} aria-busy="true" data-favourites-state="loading">{[0, 1, 2].map((n) => <li key={n} className={styles.skeleton} />)}</ul>;
  if (load.status === "error") return (
    <div className={styles.state} role="alert" data-favourites-state="error">
      <h2>{load.rateLimited ? t("Too many requests. Wait a minute, then try again.", "طلبات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.") : t("Favourites couldn't be loaded", "تعذر تحميل المفضلة")}</h2>
      <button type="button" className="button button--primary" onClick={() => setAttempt((value) => value + 1)}>{t("Try again", "حاول مرة أخرى")}</button>
    </div>
  );
  if (!shown.length && load.data.lastPage <= 1) return <Empty kind="hotels" />;
  return (
    <>
      <ul className={styles.grid} data-server-favourites>
        {shown.map((item) => <LiveFavourite key={item.hid} item={{ kind: "hotel", hotelId: String(item.hid), savedAt: item.created_at ?? "", live: { name: item.name, address: item.address, stars: item.stars, image: item.image, hotelName: null, bedding: null } }} />)}
      </ul>
      {load.data.lastPage > 1 && (
        <nav className={styles.pager} aria-label={t("Saved hotel pages", "صفحات الفنادق المحفوظة")} data-favourites-pager>
          <button type="button" className="button button--outline" onClick={() => setPage(page - 1)} disabled={page <= 1}>{t("Previous", "السابق")}</button>
          <span aria-live="polite"><bdi>{t(`Page ${load.data.page} of ${load.data.lastPage}`, `صفحة ${load.data.page} من ${load.data.lastPage}`)}</bdi></span>
          <button type="button" className="button button--outline" onClick={() => setPage(page + 1)} disabled={page >= load.data.lastPage}>{t("Next", "التالي")}</button>
        </nav>
      )}
    </>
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

/** A hotel or room saved from the live search: the details its card showed, and a fresh rooms search. */
function LiveFavourite({ item }: { item: FavouriteItem }) {
  const { t } = useLocale();
  const preferences = useTravelPreferences();
  const live = item.live!;
  const hid = Number(item.hotelId);
  const room = item.kind === "room";
  const fallback = room ? t("Saved room", "غرفة محفوظة") : t("Saved hotel", "فندق محفوظ");
  if (!Number.isInteger(hid) || hid <= 0) return <Missing item={item} label={live.name ?? fallback} />;
  const name = live.name ?? fallback;
  const hotelName = room ? live.hotelName : live.name;
  const image = hotelImageUrl(live.image);
  const summary: RoomsHotelSummary = { hid, name: hotelName, address: live.address, stars: live.stars, image: live.image, latitude: null, longitude: null };
  return (
    <li className={styles.card} data-favourite-card={favouriteKey(item)}>
      <div className={styles.media}>
        {image ? <img src={image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" /> : <div className={styles.noPhoto}><Icon name={room ? "bed" : "building"} aria-hidden="true" /></div>}
        <HeartButton target={{ kind: item.kind, hotelId: item.hotelId, roomId: item.roomId, live }} label={name} />
      </div>
      <div className={styles.body}>
        <h3><bdi>{name}</bdi></h3>
        {room && hotelName && <p className={styles.muted}><Icon name="building" aria-hidden="true" /><bdi>{hotelName}</bdi></p>}
        {!room && live.address && <p className={styles.muted}><Icon name="pin" aria-hidden="true" /><bdi>{live.address}</bdi></p>}
        {!room && live.stars && <HotelRating stars={live.stars} />}
        {room && live.bedding && <ul className={styles.facts}><li><Icon name="bed" aria-hidden="true" /><bdi>{live.bedding}</bdi></li></ul>}
        <div className={styles.actions}>
          <Link className="button button--primary" to={roomsPath(hid, stayQuery(defaultSearchCriteria(preferences.nationality)))} state={{ hotel: summary }}>{t("Check availability", "تحقق من التوفر")}</Link>
        </div>
      </div>
    </li>
  );
}

function HotelFavourite({ item }: { item: FavouriteItem }) {
  const { t, locale } = useLocale();
  if (item.live) return <LiveFavourite item={item} />;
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
  if (item.live) return <LiveFavourite item={item} />;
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
