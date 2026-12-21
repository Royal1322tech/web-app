import { formatMoney } from "@/lib/money";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { HeartButton } from "@/features/favourites/heart-button";
import { liveRoomId } from "@/features/favourites/favourites-store";
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { BackLink } from "@/components/ui/back-link";
import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { useTravelPreferences } from "@/features/preferences/travel-preferences";
import { b2bSession } from "@/features/auth/b2b-session";
import { isB2BSearchCurrency } from "../api/b2b-hotel-search";
import {
  classifyRoomsError,
  roomsRetryAt,
  confirmedPrice,
  fetchHotelRooms,
  isHotelHid,
  prebookHotelRoom,
  rateIsSelectable,
  selectHotelRoom,
  toRoomsRequest,
  type PrebookResult,
  type RatePrice,
  type RoomRate,
  type RoomsFailure,
  type RoomsRequest,
  type RoomsResult,
  type SelectResult,
} from "../api/b2b-hotel-rooms";
import { apiHotelSearchEnabled } from "../hotel-search-config";
import { findDestination } from "../data/destinations";
import { destinationName } from "../lib/destination-name";
import { hotelImageUrl, mealLabel } from "../lib/live-hotels";
import { readHotelSummary, readSimilarHotels, roomsPath, type RoomsHotelSummary } from "../lib/rooms-route";
import type { HotelCoordinates } from "../lib/map-link";
import { HotelSearchForm } from "@/features/home/components/hotel-search-form";
import { CollapsibleSearch } from "./collapsible-search";
import { AlternativeDatesSection } from "./alternative-dates-section";
import { alternativeDatesSource, shiftedStay } from "../lib/alternative-dates";
import { HotelsYouMayLike, LiveHotelIntro } from "./live-hotel-details";
import { readStayQuery, stayQuery } from "../lib/stay-query";
import type { TransferStatus } from "@/features/finance/bank-transfer";
import { minorToDecimal } from "@/features/finance/currency-checkout";
import { BookingDraftForm, type BookingStage } from "./booking-draft-form";
// The original booking flow's cancellation card and policy sections, shown with what the API supplies (nothing yet).
import { CancellationPolicySummary } from "@/features/bookings/live/cancellation-policy-view";
import { policyKind, policyLine } from "@/features/bookings/live/cancellation-policy-model";
import { BookingPolicyCard, PolicyAcknowledgement, type SelectedPolicy } from "./booking-policy-step";
import "@/features/demo/workspace.css";
import type { ConfirmationView } from "@/features/bookings/live/b2b-booking-confirm";
import { CatalogShell } from "./catalog-shell";
import { usePhone } from "@/lib/use-phone";
import styles from "./hotel-rooms-page.module.css";

type Text = [en: string, ar: string];

/**
 * Rooms → select → prebook (price recheck) → review, for one hotel. Every token stays in this
 * component's memory: nothing is written to storage or the URL, and leaving or reloading the page
 * starts the flow again. After the price check, booking follows five steps on this page: Summary,
 * Guest details, Cancellation policy, Payment details and Result (see Review).
 */
export function HotelRoomsPage() {
  const { t, locale } = useLocale();
  const { hid: hidParam } = useParams();
  const [query] = useSearchParams();
  const location = useLocation();
  const preferences = useTravelPreferences();
  const hid = /^\d+$/.test(hidParam ?? "") ? Number(hidParam) : NaN;
  const criteria = readStayQuery(query);
  const currency = isB2BSearchCurrency(preferences.currency) ? preferences.currency : "USD";
  const request = criteria ? toRoomsRequest(criteria, { language: locale === "ar" ? "ar" : "en", currency }) : null;
  const summary = isHotelHid(hid) ? readHotelSummary(location.state, hid) : null;
  const similar = isHotelHid(hid) ? readSimilarHotels(location.state, hid) : null;
  const navigate = useNavigate();
  const altSource = useMemo(() => alternativeDatesSource(), []);
  // The hotel's discovery sections show while rooms are listed; the booking steps take the page after.
  const [browsing, setBrowsing] = useState(true);
  const backToResults = criteria ? `/search?${stayQuery(criteria)}` : "/search";
  // Room names from the real rooms reply, offered on the Reduce Price request.
  const [roomNames, setRoomNames] = useState<string[]>([]);
  // "View location": the search card's coordinates first (router state); on a refresh or a direct link,
  // the rooms reply's cache-only hotel coordinates.
  const [backendLocation, setBackendLocation] = useState<HotelCoordinates | null>(null);
  const hotelLocation = summary && summary.latitude !== null && summary.longitude !== null
    ? { latitude: summary.latitude, longitude: summary.longitude }
    : backendLocation;

  if (!apiHotelSearchEnabled) return <Navigate to="/search" replace />;

  const title = summary?.name ?? t("Hotel rooms", "غرف الفندق");
  return (
    <CatalogShell title={t("Rooms", "الغرف")} trail={[{ to: backToResults, label: t("Search Results", "نتائج البحث") }]}>
      <div className={styles.page} data-rooms-page>
        <BackLink to={backToResults}>{t("Back to search results", "العودة إلى نتائج البحث")}</BackLink>
        {!isHotelHid(hid) || !criteria || !request ? (
          <Notice
            tone="error"
            title={t("These rooms can't be shown", "لا يمكن عرض هذه الغرف")}
            text={!isHotelHid(hid)
              ? t("This hotel link isn't valid. Open the hotel again from your search results.", "رابط الفندق غير صالح. افتح الفندق مرة أخرى من نتائج البحث.")
              : t("The dates, nationality or guests in this link aren't valid. Search again to choose them.", "التواريخ أو الجنسية أو النزلاء في هذا الرابط غير صالحة. ابحث مرة أخرى لاختيارها.")}
            action={<Link className="button button--primary" to={backToResults}>{t("Search hotels", "ابحث عن فنادق")}</Link>}
          />
        ) : (
          <>
            {/* New dates or guests for this hotel: the same rooms request, for the new stay (the hotel details are kept). */}
            <CollapsibleSearch criteria={criteria} showDestination={false}>
              {(close) => <HotelSearchForm compact fixedDestination initialValues={criteria} onSearch={(next) => { close(); navigate(roomsPath(hid, stayQuery({ ...next, destination: criteria.destination })), { state: location.state }); }} />}
            </CollapsibleSearch>
            <LiveHotelIntro hid={hid} title={title} summary={summary} criteria={criteria} request={request} location={hotelLocation} />
            <section className={styles.roomsBoards} aria-labelledby="rooms-boards">
              <div className={styles.roomsBoardsHeading}>
                <span aria-hidden="true"><Icon name="bed" /></span>
                <div><h2 id="rooms-boards">{t("Rooms & Boards", "الغرف والوجبات")}</h2><p>{t("Live rates for your stay. Prices are confirmed by the price check when you choose a room.", "أسعار مباشرة لإقامتك. تتأكد الأسعار بالتحقق من السعر عند اختيار غرفة.")}</p></div>
              </div>
              {/* Alternative dates are hidden for now (production readiness, owner 2026-12-20): nothing is shown, not even a
                  "not available" notice, unless a day source exists. Only the mocked test build has one; the section, its
                  chart and the source code stay in place for when daily prices exist. */}
              {browsing && altSource && <AlternativeDatesSection key={stayQuery(criteria)} source={altSource} selectedDate={criteria.checkIn} onSelect={(date) => navigate(roomsPath(hid, stayQuery(shiftedStay(criteria, date))), { state: location.state })} />}
            {/* Keyed by the request: new dates, guests, language or currency start again and drop every token. */}
            <RoomsFlow
              key={`${hid}:${JSON.stringify(request)}`}
              hid={hid}
              request={request}
              searchHref={backToResults}
              summary={summary}
              onRoomNames={setRoomNames}
              onHotelLocation={setBackendLocation}
              onBrowsing={setBrowsing}
              // Reduce Price sits on each rate: the existing request form, with this hotel, stay and room.
              reducePrice={(rate) => {
                // The rate's current price, only when verified (otherwise it's on request); never derived.
                const current = confirmedPrice(rate.price);
                return { to: `/hotels/rooms/${hid}/reduce-price?${stayQuery(criteria)}`, state: { ...(summary ? { hotel: summary } : {}), ...(rate.room_name ? { room: rate.room_name } : {}), rooms: roomNames, currentPrice: current ? { amount: current.amount, currency: current.currency } : null } };
              }}
            />
            </section>
            {browsing && <HotelsYouMayLike similar={similar} query={stayQuery(criteria)} />}
          </>
        )}
      </div>
    </CatalogShell>
  );
}

/** The Reduce Price entry: a promotional call to action under the hotel header. */
export function HotelHeader({ title, summary, criteria, request }: {
  title: string;
  summary: RoomsHotelSummary | null;
  criteria: NonNullable<ReturnType<typeof readStayQuery>>;
  request: RoomsRequest;
}) {
  const { t, locale } = useLocale();
  const date = (value: string) => new Date(`${value}T00:00:00Z`).toLocaleDateString(locale, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  const nights = Math.round((Date.parse(criteria.checkOut) - Date.parse(criteria.checkIn)) / 86_400_000);
  const adults = criteria.rooms.reduce((sum, room) => sum + room.adults, 0);
  const children = criteria.rooms.reduce((sum, room) => sum + room.childAges.length, 0);
  const place = findDestination(criteria.destination);
  const image = hotelImageUrl(summary?.image ?? null);
  const country = new Intl.DisplayNames([locale], { type: "region" }).of(request.residency.toUpperCase()) ?? request.residency.toUpperCase();
  return (
    <header className={styles.header}>
      {image ? (
        <img className={styles.headerImage} src={image} alt="" referrerPolicy="no-referrer" />
      ) : (
        // The same neutral "no photo" frame as the search cards: no stock image stands in for the hotel.
        <div className={`${styles.headerImage} ${styles.headerPlaceholder}`} data-image-missing>
          <span aria-hidden="true"><Icon name="building" /></span>
          <small>{t("No photo provided", "لم تُقدَّم صورة")}</small>
        </div>
      )}
      <div className={styles.headerText}>
        {summary?.stars ? <p className={styles.stars} aria-label={t(`${summary.stars}-star hotel`, `فندق ${summary.stars} نجوم`)}><span aria-hidden="true">{"★".repeat(Math.round(summary.stars))}</span></p> : null}
        <h1 className={styles.title}><bdi>{title}</bdi></h1>
        {(summary?.address || criteria.destination) && (
          <p className={styles.address}><Icon name="pin" /><bdi>{summary?.address ?? (place ? t(place.name.en, place.name.ar) : destinationName(criteria.destination, locale))}</bdi></p>
        )}
      </div>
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
    </header>
  );
}

/* ---------- The flow ---------- */

type Held<T> = { value: T; expiresAt: number };
type RoomsState = { status: "loading" } | { status: "error"; failure: RoomsFailure; retryAt?: number } | { status: "done"; rooms: Held<RoomsResult> };
type Step =
  | { step: "rooms" }
  | { step: "checking"; rate: RoomRate; phase: "select" | "prebook" }
  | { step: "failed"; rate: RoomRate; failure: RoomsFailure; at: "select" | "prebook"; selection: Held<SelectResult> | null; retryAt?: number }
  | { step: "review"; rate: RoomRate; selection: Held<SelectResult>; review: Held<PrebookResult>; accepted: boolean };

const hold = <T extends { expires_in_seconds: number }>(value: T): Held<T> => ({ value, expiresAt: Date.now() + value.expires_in_seconds * 1000 });

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

type ReducePriceLink = (rate: RoomRate) => { to: string; state: unknown };

function RoomsFlow({ hid, request: initialRequest, searchHref, summary, onRoomNames, onHotelLocation, onBrowsing, reducePrice }: { hid: number; request: RoomsRequest; searchHref: string; summary?: RoomsHotelSummary | null; onHotelLocation?: (location: HotelCoordinates | null) => void; onRoomNames?: (names: string[]) => void; onBrowsing?: (browsing: boolean) => void; reducePrice?: ReducePriceLink }) {
  const { t } = useLocale();
  // The parent keys this component by the request, so the first value is the one to keep.
  const [request] = useState(initialRequest);
  const [roomsAttempt, setRoomsAttempt] = useState(0);
  const [settled, setSettled] = useState<{ attempt: number; state: RoomsState } | null>(null);
  const [flow, setFlow] = useState<Step>({ step: "rooms" });
  // Every rooms load or selection gets a new generation; replies from an older one are ignored.
  const generation = useRef(0);
  const busy = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);

  const rooms: RoomsState = settled && settled.attempt === roomsAttempt ? settled.state : { status: "loading" };
  const now = useNow(rooms.status === "done");

  useEffect(() => {
    const attempt = roomsAttempt;
    const local = new AbortController();
    // Deferred so a mount that is immediately undone (React Strict Mode in development) sends nothing.
    const timer = setTimeout(() => {
      const token = b2bSession.token();
      if (!token) { setSettled({ attempt, state: { status: "error", failure: "signed_out" } }); return; }
      fetchHotelRooms(hid, request, { token, signal: local.signal, locale: request.language })
        .then((result) => {
          if (local.signal.aborted) return;
          if (result.hotel_hid !== hid) throw new Error("Rooms reply for another hotel.");
          setSettled({ attempt, state: { status: "done", rooms: hold(result) } });
          onRoomNames?.([...new Set(result.rooms.map((rate) => rate.room_name?.trim()).filter((name): name is string => !!name))]);
          onHotelLocation?.(result.hotel);
        })
        .catch((error: unknown) => { if (!local.signal.aborted) setSettled({ attempt, state: { status: "error", failure: classifyRoomsError(error), retryAt: roomsRetryAt(error) } }); });
    }, 0);
    return () => { clearTimeout(timer); local.abort(); };
  }, [hid, request, roomsAttempt, onRoomNames, onHotelLocation]);

  // Leaving the page cancels whatever is in flight.
  useEffect(() => () => controller.current?.abort(), []);

  useEffect(() => { if (flow.step === "review") reviewHeading.current?.focus(); }, [flow.step]);
  useEffect(() => { onBrowsing?.(flow.step === "rooms"); }, [flow.step, onBrowsing]);

  /** Drops every token and loads fresh rates. */
  function refreshRooms() {
    generation.current += 1;
    controller.current?.abort();
    busy.current = false;
    setFlow({ step: "rooms" });
    setRoomsAttempt((value) => value + 1);
  }

  function chooseAnother() {
    generation.current += 1;
    controller.current?.abort();
    busy.current = false;
    setFlow({ step: "rooms" });
  }

  async function runPrebook(rate: RoomRate, selection: Held<SelectResult>, id: number, signal: AbortSignal, token: string) {
    if (Date.now() >= selection.expiresAt) {
      setFlow({ step: "failed", rate, failure: "expired", at: "prebook", selection: null });
      return;
    }
    setFlow({ step: "checking", rate, phase: "prebook" });
    try {
      const result = await prebookHotelRoom(selection.value.selection_token, { token, signal, locale: request.language });
      if (id !== generation.current) return;
      setFlow({ step: "review", rate, selection, review: hold(result), accepted: false });
    } catch (error) {
      if (id !== generation.current || signal.aborted) return;
      setFlow({ step: "failed", rate, failure: classifyRoomsError(error), at: "prebook", selection, retryAt: roomsRetryAt(error) });
    }
  }

  async function select(rate: RoomRate) {
    if (busy.current || rooms.status !== "done") return;
    if (Date.now() >= rooms.rooms.expiresAt) { refreshRooms(); return; }
    if (!rateIsSelectable(rate)) return;
    const token = b2bSession.token();
    if (!token) { setFlow({ step: "failed", rate, failure: "signed_out", at: "select", selection: null }); return; }
    busy.current = true;
    const id = ++generation.current;
    controller.current?.abort();
    const local = new AbortController();
    controller.current = local;
    setFlow({ step: "checking", rate, phase: "select" });
    try {
      const selected = await selectHotelRoom(rooms.rooms.value.rooms_token, rate.rate_index, { token, signal: local.signal, locale: request.language });
      if (id !== generation.current) return;
      await runPrebook(rate, hold(selected), id, local.signal, token);
    } catch (error) {
      if (id === generation.current && !local.signal.aborted) setFlow({ step: "failed", rate, failure: classifyRoomsError(error), at: "select", selection: null, retryAt: roomsRetryAt(error) });
    } finally {
      if (id === generation.current) busy.current = false;
    }
  }

  async function retryPrebook(rate: RoomRate, selection: Held<SelectResult>) {
    if (busy.current) return;
    const token = b2bSession.token();
    if (!token) { setFlow({ step: "failed", rate, failure: "signed_out", at: "prebook", selection: null }); return; }
    busy.current = true;
    const id = ++generation.current;
    controller.current?.abort();
    const local = new AbortController();
    controller.current = local;
    try {
      await runPrebook(rate, selection, id, local.signal, token);
    } finally {
      if (id === generation.current) busy.current = false;
    }
  }

  return (
    <div className={styles.flow}>
      {flow.step === "rooms" && rooms.status === "loading" && <RatesSkeleton />}

      {flow.step === "rooms" && rooms.status === "error" && (
        <div data-rooms-state={rooms.failure}>
          <FailureNotice failure={rooms.failure} retryAt={rooms.retryAt} context="rooms" onRefresh={refreshRooms} searchHref={searchHref} />
        </div>
      )}

      {flow.step === "rooms" && rooms.status === "done" && (
        <RatesList hid={hid} summary={summary} rooms={rooms.rooms} now={now} onSelect={(rate) => void select(rate)} onRefresh={refreshRooms} searchHref={searchHref} reducePrice={reducePrice} />
      )}

      {flow.step === "checking" && (
        <section className={styles.panel} aria-busy="true" data-rooms-state={flow.phase === "select" ? "selecting" : "rechecking"}>
          <p className={styles.checking} role="status">
            <span className={styles.spinner} aria-hidden="true" />
            {flow.phase === "select"
              ? t("Reserving your choice with the supplier…", "جارٍ تثبيت اختيارك لدى المورد…")
              : t("Checking the latest price with the supplier…", "جارٍ التحقق من أحدث سعر لدى المورد…")}
          </p>
          <RateSummary rate={flow.rate} label={t("Room you chose", "الغرفة التي اخترتها")} price={flow.rate.price} provisional />
        </section>
      )}

      {flow.step === "failed" && (
        <div data-rooms-state={flow.failure}>
          <FailureNotice
            failure={flow.failure}
            retryAt={flow.retryAt}
            context={flow.at}
            onRefresh={refreshRooms}
            onRetry={flow.at === "prebook" && flow.selection && now < flow.selection.expiresAt
              ? () => void retryPrebook(flow.rate, flow.selection!)
              : flow.at === "select" ? () => void select(flow.rate) : undefined}
            onChooseAnother={chooseAnother}
            searchHref={searchHref}
          />
        </div>
      )}

      {flow.step === "review" && (
        <Review
          headingRef={reviewHeading}
          step={flow}
          now={now}
          onAccept={() => setFlow({ ...flow, accepted: true })}
          onChooseAnother={chooseAnother}
          onRefresh={refreshRooms}
          searchHref={searchHref}
          request={request}
          summary={summary}
        />
      )}
    </div>
  );
}

/* ---------- Rates ---------- */

function RatesSkeleton() {
  const { t } = useLocale();
  return (
    <div aria-busy="true" data-rooms-state="loading">
      <p className={styles.srOnly} role="status">{t("Loading room rates…", "جارٍ تحميل أسعار الغرف…")}</p>
      <ul className={styles.rates} aria-hidden="true">
        {Array.from({ length: 3 }, (_, index) => (
          <li key={index} className={`${styles.rate} ${styles.rateSkeleton}`}>
            <span className={styles.shimmer} style={{ width: "45%", height: 18 }} />
            <span className={styles.shimmer} style={{ width: "30%", height: 12 }} />
            <span className={styles.shimmer} style={{ width: "20%", height: 24, justifySelf: "end" }} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function RatesList({ hid, summary, rooms, now, onSelect, onRefresh, searchHref, reducePrice }: {
  hid: number;
  summary?: RoomsHotelSummary | null;
  reducePrice?: ReducePriceLink;
  rooms: Held<RoomsResult>;
  now: number;
  onSelect: (rate: RoomRate) => void;
  onRefresh: () => void;
  searchHref: string;
}) {
  const { t, locale } = useLocale();
  const remaining = Math.max(0, Math.round((rooms.expiresAt - now) / 1000));
  const expired = remaining === 0;
  const all = rooms.value.rooms;
  // Board preference: the boards these rates actually have; none chosen shows every rate.
  const [boards, setBoards] = useState<string[]>([]);
  const boardOf = (rate: RoomRate) => rate.meal_name ?? "";
  const boardOptions = [...new Set(all.map(boardOf))];
  const rates = boards.length ? all.filter((rate) => boards.includes(boardOf(rate))) : all;
  if (!all.length) {
    return (
      <div data-rooms-state="empty">
        <Notice
          title={t("No rooms are available for these dates", "لا توجد غرف متاحة لهذه التواريخ")}
          text={t("Try other dates or guests, or choose another hotel.", "جرّب تواريخ أو نزلاء آخرين، أو اختر فندقًا آخر.")}
          action={<Link className="button button--primary" to={searchHref}>{t("Back to search results", "العودة إلى نتائج البحث")}</Link>}
        />
      </div>
    );
  }
  return (
    <section className={styles.ratesSection} aria-labelledby="rates-title" data-rooms-state={expired ? "rates-expired" : "rates"}>
      <div className={styles.ratesHeading}>
        <h2 id="rates-title">{t(`${rates.length} room ${rates.length === 1 ? "rate" : "rates"}`, `${rates.length} أسعار غرف`)}</h2>
        {expired ? (
          <p className={styles.expiredBar} role="alert">
            {t("These rates have expired. Refresh them to see current availability.", "انتهت صلاحية هذه الأسعار. حدّثها لرؤية التوافر الحالي.")}
            <button type="button" className="button button--primary" onClick={onRefresh}>{t("Refresh rates", "تحديث الأسعار")}</button>
          </p>
        ) : (
          // The rooms_token expires; the API doesn't promise to hold rates or availability.
          <p className={styles.timer}><Icon name="clock" />{t("This rate list is valid for", "قائمة الأسعار صالحة لمدة")} <strong><Countdown seconds={remaining} /></strong></p>
        )}
      </div>
      <p className={styles.note}>{t("Prices are provisional until the price check.", "الأسعار مبدئية حتى التحقق من السعر.")}</p>
      {boardOptions.length > 1 && (
        <details className={styles.boardPreference} data-board-preference>
          <summary>{t("Board preference", "تفضيل الوجبات")}{boards.length > 0 && <> · {boards.length}</>}</summary>
          <fieldset>
            <legend className="sr-only">{t("Show rates with these boards", "اعرض الأسعار بهذه الوجبات")}</legend>
            {boardOptions.map((board) => (
              <label key={board || "none"}>
                <input type="checkbox" checked={boards.includes(board)} onChange={(event) => setBoards((current) => event.target.checked ? [...current, board] : current.filter((value) => value !== board))} />
                <span>{board ? mealLabel(board, locale === "ar" ? "ar" : "en") : t("Board not specified", "لم تُحدد الوجبات")}</span>
              </label>
            ))}
            {boards.length > 0 && <button type="button" className="button button--ghost" onClick={() => setBoards([])}>{t("Show all boards", "عرض كل الوجبات")}</button>}
          </fieldset>
        </details>
      )}
      <ul className={styles.rates}>
        {rates.map((rate) => (
          <li key={rate.rate_index}>
            <RateRow hid={hid} summary={summary} rate={rate} disabled={expired} onSelect={() => onSelect(rate)} reducePrice={reducePrice?.(rate)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function RateRow({ hid, summary, rate, disabled, onSelect, reducePrice }: { hid: number; summary?: RoomsHotelSummary | null; rate: RoomRate; disabled: boolean; onSelect: () => void; reducePrice?: { to: string; state: unknown } }) {
  const { t, locale } = useLocale();
  const reasonId = useId();
  const selectable = rateIsSelectable(rate);
  // The price state is already shown in the price block; the reason says why selection is off.
  const reason = disabled
    ? t("Rates expired", "انتهت صلاحية الأسعار")
    : !rate.selectable
      ? t("This rate can't be selected", "لا يمكن اختيار هذا السعر")
      : t("Selectable once the price is confirmed", "يمكن اختياره بعد تأكيد السعر");
  return (
    <article className={styles.rate} data-rate-index={rate.rate_index} data-selectable={selectable && !disabled}>
      <div className={styles.rateInfo}>
        <div className={styles.rateTitle}>
          <h3><bdi>{rate.room_name ?? t("Room type not provided", "لم يُذكر نوع الغرفة")}</bdi></h3>
          {rate.room_name && <HeartButton variant="inline" label={rate.room_name} target={{ kind: "room", hotelId: String(hid), roomId: liveRoomId(rate.room_name), live: { name: rate.room_name, address: summary?.address ?? null, stars: summary?.stars ?? null, image: summary?.image ?? null, hotelName: summary?.name ?? null, bedding: rate.bedding_type } }} />}
        </div>
        <ul className={styles.rateFacts}>
          {rate.meal_name && <li><Icon name="food" /><bdi>{mealLabel(rate.meal_name, locale === "ar" ? "ar" : "en")}</bdi></li>}
          {/* The meal plan already says whether breakfast is included; the flag is shown only without one. */}
          {!rate.meal_name && rate.has_breakfast === true && <li data-tone="positive"><Icon name="check" />{t("Breakfast included", "يشمل الإفطار")}</li>}
          {!rate.meal_name && rate.has_breakfast === false && <li>{t("No breakfast", "بدون إفطار")}</li>}
          {rate.bedding_type && <li><Icon name="bed" /><bdi>{rate.bedding_type}</bdi></li>}
        </ul>
        {rate.cancellation_policy && <CancellationPolicySummary policy={rate.cancellation_policy} compact />}
      </div>
      <PriceBlock price={rate.price} provisional />
      <div className={styles.rateAction}>
        <button
          type="button"
          className="button button--primary"
          onClick={onSelect}
          disabled={!selectable || disabled}
          aria-describedby={!selectable || disabled ? reasonId : undefined}
        >
          {t("Select room", "اختيار الغرفة")}
        </button>
        {(!selectable || disabled) && <p id={reasonId} className={styles.reason}><Icon name="info" />{reason}</p>}
        {/* Available whatever the price state (Price on request included); it never selects the rate. */}
        {reducePrice && (
          <Link className={styles.reducePrice} to={reducePrice.to} state={reducePrice.state} data-reduce-price>
            <Icon name="priceDown" aria-hidden="true" />{t("Reduce Price", "اطلب سعرًا أقل")}
          </Link>
        )}
      </div>
    </article>
  );
}

function PriceBlock({ price, provisional = false, emphasis = false }: { price: RatePrice; provisional?: boolean; emphasis?: boolean }) {
  const { t } = useLocale();
  const confirmed = confirmedPrice(price);
  if (!confirmed) {
    return (
      <div className={styles.price} data-price="unavailable">
        <strong className={styles.priceMissing}>{price.price_on_request ? t("Price on request", "السعر عند الطلب") : t("Price unavailable", "السعر غير متاح")}</strong>
      </div>
    );
  }
  return (
    <div className={styles.price} data-price="confirmed" data-emphasis={emphasis || undefined}>
      <small>{provisional ? t("Customer Price", "سعر العميل") : t("Customer price", "سعر العميل")}</small>
      <strong><Money amount={confirmed.amount} currency={confirmed.currency} /></strong>
      {confirmed.propertyTaxes.length > 0 && (
        <small className={styles.propertyTaxes} data-property-taxes>
          {t("Plus taxes paid at the property:", "بالإضافة إلى ضرائب تُدفع في الفندق:")}{" "}
          {confirmed.propertyTaxes.map((tax, index) => <span key={tax.currency}>{index > 0 && " + "}<Money amount={tax.amount} currency={tax.currency} /></span>)}
        </small>
      )}
    </div>
  );
}

/** The backend's amount with its own currency, shown to two decimals (the value itself is unchanged). */
function Money({ amount, currency }: { amount: string; currency: string }) {
  return <bdi dir="ltr" className={styles.money}>{formatMoney(amount, currency)}</bdi>;
}

/** The price check's remaining validity: the time, and a bar that drains with it. It turns amber in the last minute. The seconds are not announced. */
function PriceTimer({ remaining, total }: { remaining: number; total: number }) {
  const { t } = useLocale();
  const share = total > 0 ? Math.min(100, Math.max(0, (remaining / total) * 100)) : 0;
  return (
    <div className={styles.priceTimer} data-timer data-low={remaining <= 60 || undefined}>
      <p className={styles.timer}><Icon name="clock" />{t("This price check is valid for", "التحقق من السعر صالح لمدة")} <strong><Countdown seconds={remaining} /></strong></p>
      <span className={styles.timerTrack} aria-hidden="true"><i style={{ width: `${share}%` }} /></span>
    </div>
  );
}

function Countdown({ seconds }: { seconds: number }) {
  const minutes = Math.floor(seconds / 60);
  return <bdi dir="ltr">{minutes}:{String(seconds % 60).padStart(2, "0")}</bdi>;
}

/* ---------- Review ---------- */

function RateSummary({ rate, label, price, provisional = false }: { rate: RoomRate; label: string; price: RatePrice; provisional?: boolean }) {
  const { t, locale } = useLocale();
  return (
    <div className={styles.summary}>
      <div>
        <p className={styles.summaryLabel}>{label}</p>
        <p className={styles.summaryRoom}><bdi>{rate.room_name ?? t("Room type not provided", "لم يُذكر نوع الغرفة")}</bdi></p>
        {rate.meal_name && <p className={styles.summaryMeta}><bdi>{mealLabel(rate.meal_name, locale === "ar" ? "ar" : "en")}</bdi></p>}
      </div>
      <PriceBlock price={price} provisional={provisional} />
    </div>
  );
}

const BOOKING_STEPS: Text[] = [["Summary", "الملخص"], ["Guest details", "بيانات الضيوف"], ["Cancellation Policy", "سياسة الإلغاء"], ["Payment Details", "بيانات الدفع"], ["Result", "النتيجة"]];

/** The five booking steps. Steps already reached can be revisited until the draft is created. */
function BookingProgress({ current, reached, locked, onGo }: { current: BookingStage; reached: BookingStage; locked: boolean; onGo: (stage: BookingStage) => void }) {
  const { t } = useLocale();
  return (
    <ol className={styles.bookingSteps} aria-label={t("Booking progress", "مراحل الحجز")}>
      {BOOKING_STEPS.map((label, index) => {
        const position = (index + 1) as BookingStage;
        const state = position === current ? "current" : position < current ? "done" : "next";
        const content = <><span className={styles.bookingStepMark} aria-hidden="true">{state === "done" ? <Icon name="check" /> : position}</span><span>{t(...label)}</span></>;
        const canGo = !locked && position !== current && position <= reached && position <= 4;
        return (
          <li key={label[0]} data-state={state} aria-current={state === "current" ? "step" : undefined}>
            {canGo ? <button type="button" onClick={() => onGo(position)}>{content}</button> : <span className={styles.bookingStepStatic}>{content}</span>}
          </li>
        );
      })}
    </ol>
  );
}

function Review({ headingRef, step, now, onAccept, onChooseAnother, onRefresh, searchHref, request, summary }: {
  request: RoomsRequest;
  summary?: RoomsHotelSummary | null;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  step: Extract<Step, { step: "review" }>;
  now: number;
  onAccept: () => void;
  onChooseAnother: () => void;
  onRefresh: () => void;
  searchHref: string;
}) {
  const { t, locale } = useLocale();
  const ackId = useId();
  // Phones: the stay summary is a compact panel above the steps, opened on demand.
  const phone = usePhone();
  const [summaryOpen, setSummaryOpen] = useState(false);
  const summaryCollapsed = phone && !summaryOpen;
  const [ticked, setTicked] = useState(false);
  const review = step.review.value;
  const latest = confirmedPrice(review.price);
  const before = confirmedPrice(step.selection.value.price) ?? confirmedPrice(step.rate.price);
  const remaining = Math.max(0, Math.round((step.review.expiresAt - now) / 1000));
  const expired = remaining === 0;
  const changed = review.price_changed;
  const roomName = review.room_name ?? step.selection.value.room_name ?? step.rate.room_name;
  const hotelImage = hotelImageUrl(summary?.image ?? null);
  const hotelStars = summary?.stars ? Math.round(summary.stars) : null;
  const [stage, setStage] = useState<BookingStage>(1);
  const [reached, setReached] = useState<BookingStage>(1);
  const [draftCreated, setDraftCreated] = useState(false);
  // A wallet payment goes straight to the Result step: the confirmation is already on its way.
  const [paidWith, setPaidWith] = useState<"wallet" | "bank_transfer" | "pay_later" | null>(null);
  const [confirmView, setConfirmView] = useState<ConfirmationView>("draft");
  // A receipt that is in (pending, approved or rejected) is the end of the payment step, whatever the booking says yet.
  const [transferStatus, setTransferStatus] = useState<TransferStatus | null>(null);
  // Step 3's terms: the price check's, else the selected rate's. One reading for every step.
  const checkedPolicy = review.cancellation_policy ?? step.rate.cancellation_policy;
  const kind = policyKind(checkedPolicy, now);
  const selectedPolicy: SelectedPolicy = { policy: checkedPolicy, kind, source: review.cancellation_policy ? "prebook" : "rate" };
  // The acknowledgement belongs to exactly these terms: a new price check, rate or term (a passed
  // deadline included) clears it.
  const policySignature = JSON.stringify([review.review_token, step.rate.rate_index, kind, checkedPolicy?.type, checkedPolicy?.is_refundable, checkedPolicy?.free_cancellation_until, checkedPolicy?.timezone, checkedPolicy?.message]);
  const [acknowledged, setAcknowledged] = useState<string | null>(null);
  const policyReviewed = acknowledged === policySignature;
  if (stage === 4 && !policyReviewed && !draftCreated) setStage(3);
  const policySummary = policyLine(checkedPolicy, kind, locale, t);
  const stageHeading = useRef<HTMLHeadingElement>(null);
  // The Result step opens when the backend reports a receipt received, or a booking that is no longer a plain draft. It never says "confirmed" by itself.
  const resultReady = confirmView !== "draft" || paidWith === "wallet" || paidWith === "pay_later" || (transferStatus !== null && transferStatus !== "instructions");
  const shown: BookingStage = draftCreated && resultReady ? 5 : draftCreated ? 4 : stage;
  const go = useCallback((next: BookingStage) => { setStage(next); setReached((current) => (next > current ? next : current)); }, []);
  const onCreated = useCallback((method: "wallet" | "bank_transfer" | "pay_later") => { setPaidWith(method); setDraftCreated(true); setReached(4); }, []);
  // Moving between steps puts focus on the new step's heading (the first view keeps it on the page heading).
  const firstStage = useRef(true);
  useEffect(() => {
    if (firstStage.current) { firstStage.current = false; return; }
    if (shown === 1 || shown === 3) stageHeading.current?.focus();
    if (shown === 2) document.querySelector<HTMLElement>("[data-booking-step=guests] [data-step-heading]")?.focus();
  }, [shown]);
  const canContinue = !expired && (!changed || step.accepted);

  if (!latest) {
    // The recheck came back without a confirmed price: nothing can go forward.
    return (
      <section className={styles.panel} data-rooms-state="review-unverified">
        <h2 ref={headingRef} tabIndex={-1} className={styles.reviewTitle}>{t("This price can't be confirmed", "لا يمكن تأكيد هذا السعر")}</h2>
        <p>{t("The supplier didn't confirm a price for this room. Choose another room or refresh the rates.", "لم يؤكد المورد سعرًا لهذه الغرفة. اختر غرفة أخرى أو حدّث الأسعار.")}</p>
        <div className={styles.actions}>
          <button type="button" className="button button--primary" onClick={onRefresh}>{t("Refresh rates", "تحديث الأسعار")}</button>
          <button type="button" className="button button--outline" onClick={onChooseAnother}>{t("Choose another room", "اختيار غرفة أخرى")}</button>
        </div>
      </section>
    );
  }

  const nights = Math.round((Date.parse(request.checkout) - Date.parse(request.checkin)) / 86_400_000);
  const date = (value: string) => new Date(`${value}T00:00:00Z`).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const adults = request.guests.reduce((sum, room) => sum + room.adults, 0);
  const children = request.guests.reduce((sum, room) => sum + room.children.length, 0);
  const stateName = expired && !draftCreated ? "review-expired" : changed && !step.accepted ? "review-price-changed" : "review";
  return (
    <section className={`${styles.panel} ${styles.bookingFlow}`} aria-labelledby="review-title" data-rooms-state={stateName} data-booking-stage={shown}>
      <h2 id="review-title" ref={headingRef} tabIndex={-1} className={styles.reviewTitle}>
        {changed && !step.accepted ? t("The price has changed", "تغيّر السعر") : t("Review your room", "راجع غرفتك")}
      </h2>
      <BookingProgress current={shown} reached={policyReviewed ? reached : (Math.min(reached, 3) as BookingStage)} locked={draftCreated} onGo={go} />

      {expired && !draftCreated ? (
        <p className={styles.expiredBar} role="alert">
          {t("This price check has expired. Refresh the rates and choose the room again.", "انتهت صلاحية التحقق من السعر. حدّث الأسعار واختر الغرفة مرة أخرى.")}
          <button type="button" className="button button--primary" onClick={onRefresh}>{t("Refresh rates", "تحديث الأسعار")}</button>
        </p>
      ) : !draftCreated && (
        // The review_token expires; this isn't a price hold or a reservation.
        <PriceTimer remaining={remaining} total={review.expires_in_seconds} />
      )}

      <div className={styles.bookingGrid} data-result={shown === 5 || undefined}>
        <div className={styles.bookingMain}>
          {shown === 1 && (
            <section className={styles.stepCard} data-booking-step="summary" aria-labelledby={`${ackId}-summary`}>
              <p className={styles.stepEyebrow}>{t("01 · BOOKING SUMMARY", "٠١ · ملخص الحجز")}</p>
              <h3 id={`${ackId}-summary`} ref={stageHeading} tabIndex={-1}>{t("Check the room and price", "تحقق من الغرفة والسعر")}</h3>
              {summary?.name && (
                <div className={styles.summaryHotel}>
                  {hotelImage ? <img src={hotelImage} alt="" referrerPolicy="no-referrer" /> : <span className={styles.summaryHotelNoImage} aria-hidden="true"><Icon name="building" /></span>}
                  <div>
                    <p className={styles.summaryHotelName}><bdi>{summary.name}</bdi>{hotelStars ? <span className={styles.summaryHotelStars} aria-label={t(`${hotelStars}-star hotel`, `فندق ${hotelStars} نجوم`)}>{"★".repeat(hotelStars)}</span> : null}</p>
                    {summary.address && <p className={styles.summaryHotelAddress}><Icon name="pin" /><bdi>{summary.address}</bdi></p>}
                  </div>
                </div>
              )}
              {changed && (
                <div className={styles.changed} role="alert">
                  <p className={styles.changedLead}><Icon name="info" />{t("The supplier returned a new price for this room.", "أعاد المورد سعرًا جديدًا لهذه الغرفة.")}</p>
                  <dl className={styles.compare}>
                    {before && <div><dt>{t("Previous price", "السعر السابق")}</dt><dd><s><Money amount={before.amount} currency={before.currency} /></s></dd></div>}
                    <div data-new><dt>{t("New price", "السعر الجديد")}</dt><dd><Money amount={latest.amount} currency={latest.currency} /></dd></div>
                  </dl>
                  {!step.accepted && !expired && (
                    <form className={styles.ack} onSubmit={(event) => { event.preventDefault(); if (ticked) onAccept(); }}>
                      <label htmlFor={ackId}>
                        <input id={ackId} type="checkbox" checked={ticked} onChange={(event) => setTicked(event.target.checked)} />
                        <span>{t("I accept the new price of", "أوافق على السعر الجديد")} <Money amount={latest.amount} currency={latest.currency} /></span>
                      </label>
                      <button type="submit" className="button button--primary" disabled={!ticked}>{t("Accept new price", "قبول السعر الجديد")}</button>
                    </form>
                  )}
                  {step.accepted && <p className={styles.accepted} role="status"><Icon name="check" />{t("New price accepted.", "تم قبول السعر الجديد.")}</p>}
                </div>
              )}
              <div className={styles.reviewBody} data-locale={locale}>
                <dl className={styles.reviewList}>
                  <div><dt>{t("Room", "الغرفة")}</dt><dd><bdi>{roomName ?? t("Room type not provided", "لم يُذكر نوع الغرفة")}</bdi></dd></div>
                  {step.rate.meal_name && <div><dt>{t("Meals", "الوجبات")}</dt><dd><bdi>{mealLabel(step.rate.meal_name, locale === "ar" ? "ar" : "en")}</bdi></dd></div>}
                  {step.rate.bedding_type && <div><dt>{t("Bedding", "الأسرّة")}</dt><dd><bdi>{step.rate.bedding_type}</bdi></dd></div>}
                  <div><dt>{t("Price check", "التحقق من السعر")}</dt><dd>{changed ? t("Price changed", "تغيّر السعر") : t("Price confirmed", "تم تأكيد السعر")}</dd></div>
                </dl>
                <PriceBlock price={review.price} emphasis />
              </div>
              <p className={styles.bookingNotice} role="note">
                <Icon name="info" />
                <span>{t("This is a price check, not a reservation. Continuing only moves to the next step; nothing is sent or charged.", "هذا تحقق من السعر وليس حجزًا. المتابعة تنقلك إلى الخطوة التالية فقط، ولا يُرسل أو يُخصم أي شيء.")}</span>
              </p>
              <div className={styles.stepActions}>
                <button type="button" className="button button--outline" onClick={onChooseAnother}>{t("Choose another room", "اختيار غرفة أخرى")}</button>
                <Link className="button button--ghost" to={searchHref}>{t("Back to search results", "العودة إلى نتائج البحث")}</Link>
                <button type="button" className="button button--primary" disabled={!canContinue} onClick={() => go(2)}>{t("Continue to guest details", "المتابعة إلى بيانات الضيوف")}</button>
              </div>
            </section>
          )}

          {shown === 3 && (
            <section className={styles.policyStep} data-booking-step="policy" aria-labelledby={`${ackId}-policy`}>
              <div className={styles.policyIntro}>
                <p className={styles.stepEyebrow}>{t("03 · CANCELLATION POLICY", "٠٣ · سياسة الإلغاء")}</p>
                <h3 id={`${ackId}-policy`} ref={stageHeading} tabIndex={-1} className={styles.policyTitle}>{t("Cancellation Policy", "سياسة الإلغاء")}</h3>
                <p className={styles.note}>{t("Review the conditions supplied for your selected room and rate.", "راجع الشروط المقدمة للغرفة والسعر المحددين.")}</p>
              </div>
              <BookingPolicyCard selected={selectedPolicy} now={now} checkin={request.checkin} roomName={roomName ?? t("Room type not provided", "لم يُذكر نوع الغرفة")} mealName={step.rate.meal_name ? mealLabel(step.rate.meal_name, locale === "ar" ? "ar" : "en") : null} />
              <PolicyAcknowledgement selected={selectedPolicy} checked={policyReviewed} onChange={(checked) => setAcknowledged(checked ? policySignature : null)}>
                <div className={styles.stepActions} data-policy-actions>
                  <button type="button" className="button button--outline" onClick={() => go(2)}>{t("Back to guest details", "العودة إلى بيانات الضيوف")}</button>
                  <button type="button" className="button button--primary" disabled={expired || !policyReviewed} onClick={() => go(4)}>{t("Continue to Payment Details", "المتابعة إلى بيانات الدفع")}</button>
                </div>
              </PolicyAcknowledgement>
            </section>
          )}

          {/* Mounted for every step once the price is accepted, so guest details are kept; it shows steps 2, 4 and 5. */}
          {(!changed || step.accepted) && (
            <BookingDraftForm
              reviewToken={review.review_token}
              occupancy={request.guests}
              nationality={request.residency}
              expired={expired}
              onRefresh={onRefresh}
              stage={shown}
              onStage={go}
              onCreated={onCreated}
              onConfirmView={setConfirmView}
              onTransferStatus={setTransferStatus}
              prices={{ customer: latest.amount, agency: latest.agencyAmount ?? null, currency: latest.currency }}
              checkout={review.checkout}
              paymentOptions={review.payment_options}
              stay={{ roomName: roomName ?? null, hotelName: summary?.name ?? null, hotelAddress: summary?.address ?? null, hotelImage: hotelImage ?? null, mealName: step.rate.meal_name ? mealLabel(step.rate.meal_name, locale === "ar" ? "ar" : "en") : null, checkin: request.checkin, checkout: request.checkout, cancellation: [policySummary.title, policySummary.detail].filter(Boolean).join(" · "), policy: { kind, title: policySummary.title, detail: policySummary.detail, message: checkedPolicy?.message ?? null } }}
            />
          )}
        </div>

        {/* The Result step carries the whole booking itself, so the summary isn't repeated beside it. */}
        {shown !== 5 && <aside className={styles.bookingSidebar} aria-label={t("Your booking", "حجزك")} data-booking-summary data-collapsed={summaryCollapsed || undefined}>
          {phone && (
            <button type="button" className={styles.sidebarToggle} aria-expanded={!summaryCollapsed} aria-controls={`${ackId}-stay`} onClick={() => setSummaryOpen((open) => !open)} data-summary-toggle>
              <span className={styles.sidebarToggleText}>
                <strong>{t("Your selected stay", "إقامتك المختارة")}</strong>
                <small><bdi>{roomName ?? t("Room type not provided", "لم يُذكر نوع الغرفة")}</bdi></small>
              </span>
              <span className={styles.sidebarTogglePrice}><Money amount={latest.amount} currency={latest.currency} /></span>
              <Icon name="chevron" aria-hidden="true" className={styles.sidebarToggleIcon} />
            </button>
          )}
          <div id={`${ackId}-stay`} className={styles.sidebarBody} hidden={summaryCollapsed}>
          {summary?.name && (
            <div className={styles.sidebarHotel}>
              {hotelImage && <img src={hotelImage} alt="" referrerPolicy="no-referrer" />}
              <div>
                <p className={styles.sidebarHotelName}><bdi>{summary.name}</bdi></p>
                {hotelStars ? <span className={styles.sidebarHotelStars} aria-label={t(`${hotelStars}-star hotel`, `فندق ${hotelStars} نجوم`)}>{"★".repeat(hotelStars)}</span> : null}
                {summary.address && <p className={styles.sidebarHotelAddress}><Icon name="pin" /><bdi>{summary.address}</bdi></p>}
              </div>
            </div>
          )}
          <p className={styles.stepEyebrow}>{t("YOUR SELECTED STAY", "إقامتك المختارة")}</p>
          <p className={styles.sidebarRoom}><bdi>{roomName ?? t("Room type not provided", "لم يُذكر نوع الغرفة")}</bdi></p>
          {step.rate.meal_name && <p className={styles.summaryMeta}><bdi>{mealLabel(step.rate.meal_name, locale === "ar" ? "ar" : "en")}</bdi></p>}
          <dl className={styles.sidebarFacts}>
            <div><dt>{t("Check-in", "الوصول")}</dt><dd><bdi>{date(request.checkin)}</bdi></dd></div>
            <div><dt>{t("Check-out", "المغادرة")}</dt><dd><bdi>{date(request.checkout)}</bdi></dd></div>
            <div><dt>{t("Rooms / nights", "الغرف / الليالي")}</dt><dd><bdi dir="ltr">{request.guests.length} / {nights}</bdi></dd></div>
            <div><dt>{t("Adults / children", "البالغون / الأطفال")}</dt><dd><bdi dir="ltr">{adults} / {children}</bdi></dd></div>
          </dl>
          {/* The checked price, exactly as sent (the step's own price block carries the details). */}
          <dl className={styles.sidebarFacts} data-sidebar-price>
            <div className={styles.sidebarTotal}><dt>{t("Customer price", "سعر العميل")}</dt><dd><Money amount={latest.amount} currency={latest.currency} /></dd></div>
            {review.checkout && review.checkout.currency === latest.currency && review.checkout.currency !== "USD" && (
              <div data-sidebar-wallet-charge><dt>{t("Charged to your wallet (USD)", "يُخصم من محفظتك (دولار)")}</dt><dd><Money amount={minorToDecimal(review.checkout.wallet_amount_minor)} currency="USD" /></dd></div>
            )}
          </dl>
          <div className={styles.sidebarPolicy} data-sidebar-policy={kind}>
            <strong>{t("Cancellation terms", "شروط الإلغاء")}</strong>
            <span>{policySummary.title}</span>
            {policySummary.detail && <span>{policySummary.detail}</span>}
          </div>
          </div>
        </aside>}
      </div>
    </section>
  );
}

/* ---------- Notices ---------- */

function Notice({ title, text, action, tone = "info" }: { title: string; text: string; action?: React.ReactNode; tone?: "info" | "error" }) {
  return (
    <section className={styles.notice} data-tone={tone} role={tone === "error" ? "alert" : undefined}>
      <h2>{title}</h2>
      <p>{text}</p>
      {action && <div className={styles.actions}>{action}</div>}
    </section>
  );
}

const failureText: Record<RoomsFailure, { title: Text; text: Text }> = {
  signed_out: { title: ["Your session has ended", "انتهت جلستك"], text: ["Sign in again to see room rates.", "سجّل الدخول مرة أخرى لرؤية أسعار الغرف."] },
  forbidden: { title: ["Hotel rooms aren't enabled for your account", "غرف الفنادق غير مفعّلة لحسابك"], text: ["Your company account doesn't have access to hotel rooms. Contact us to enable it.", "لا يملك حساب شركتك صلاحية الوصول إلى غرف الفنادق. تواصل معنا لتفعيلها."] },
  token_invalid: { title: ["This room choice is no longer valid", "لم يعد هذا الاختيار صالحًا"], text: ["Refresh the rates and choose the room again.", "حدّث الأسعار واختر الغرفة مرة أخرى."] },
  unbookable: { title: ["This rate can't be booked anymore", "لم يعد بالإمكان حجز هذا السعر"], text: ["Refresh the rates or choose another room.", "حدّث الأسعار أو اختر غرفة أخرى."] },
  expired: { title: ["These rates have expired", "انتهت صلاحية هذه الأسعار"], text: ["Refresh the rates to see current availability.", "حدّث الأسعار لرؤية التوافر الحالي."] },
  validation: { title: ["Check your stay details", "راجع تفاصيل إقامتك"], text: ["The dates, nationality or guests weren't accepted. Change your search and try again.", "لم يتم قبول التواريخ أو الجنسية أو النزلاء. عدّل البحث وحاول مرة أخرى."] },
  supplier_unavailable: { title: ["The supplier isn't responding", "المورد لا يستجيب"], text: ["Please try again in a moment.", "يرجى المحاولة مرة أخرى بعد قليل."] },
  network: { title: ["Can't reach the hotel service", "تعذر الوصول إلى خدمة الفنادق"], text: ["Check your internet connection and try again.", "تحقق من اتصالك بالإنترنت وحاول مرة أخرى."] },
  rate_limited: { title: ["Too many requests", "طلبات كثيرة"], text: ["The hotel service is limiting requests. Please wait a moment before trying again.", "خدمة الفنادق تحدّ من الطلبات حاليًا. يرجى الانتظار قليلًا قبل المحاولة مرة أخرى."] },
  timeout: { title: ["The supplier took too long", "استغرق المورد وقتًا طويلًا"], text: ["Please try again.", "يرجى المحاولة مرة أخرى."] },
  unexpected: { title: ["Room rates can't be displayed", "تعذر عرض أسعار الغرف"], text: ["We received a response we couldn't read. Please try again.", "تلقينا ردًا لم نتمكن من قراءته. يرجى المحاولة مرة أخرى."] },
};

function FailureNotice({ failure, retryAt, context, onRefresh, onRetry, onChooseAnother, searchHref }: {
  failure: RoomsFailure;
  retryAt?: number;
  context: "rooms" | "select" | "prebook";
  onRefresh: () => void;
  onRetry?: () => void;
  onChooseAnother?: () => void;
  searchHref: string;
}) {
  const { t } = useLocale();
  // For the rooms list itself, a missing token can only mean the hotel's rooms weren't found.
  const copy = context === "rooms" && failure === "token_invalid"
    ? { title: ["Rooms for this hotel weren't found", "لم يتم العثور على غرف لهذا الفندق"] as Text, text: ["Choose another hotel from your search results.", "اختر فندقًا آخر من نتائج البحث."] as Text }
    : failureText[failure];
  const restart = failure === "token_invalid" || failure === "unbookable" || failure === "expired";
  const retryable = failure === "supplier_unavailable" || failure === "network" || failure === "timeout" || failure === "rate_limited" || failure === "unexpected";
  // While a rate limit is active, retrying would only be refused again: wait out Retry-After.
  const now = useNow(!!retryAt);
  const retryIn = retryAt ? Math.max(0, Math.ceil((retryAt - now) / 1000)) : 0;
  const waiting = retryIn > 0;
  return (
    <section className={styles.notice} data-tone="error" role="alert">
      <h2>{t(...copy.title)}</h2>
      <p>{t(...copy.text)}</p>
      {waiting && <p role="status" data-retry-in={retryIn}>{t(`You can try again in ${retryIn} seconds.`, `يمكنك المحاولة مرة أخرى بعد ${retryIn} ثانية.`)}</p>}
      <div className={styles.actions}>
        {failure === "signed_out" && <Link className="button button--primary" to="/login">{t("Sign in", "تسجيل الدخول")}</Link>}
        {failure === "validation" && <Link className="button button--primary" to={searchHref}>{t("Change search", "تعديل البحث")}</Link>}
        {context !== "rooms" && restart && <button type="button" className="button button--primary" onClick={onRefresh}>{t("Refresh rates", "تحديث الأسعار")}</button>}
        {context === "rooms" && (restart && failure !== "token_invalid" || retryable) && <button type="button" className="button button--primary" disabled={waiting} onClick={onRefresh}>{t("Try again", "إعادة المحاولة")}</button>}
        {context !== "rooms" && retryable && onRetry && <button type="button" className="button button--primary" disabled={waiting} onClick={onRetry}>{t("Try again", "إعادة المحاولة")}</button>}
        {context !== "rooms" && retryable && !onRetry && <button type="button" className="button button--primary" disabled={waiting} onClick={onRefresh}>{t("Refresh rates", "تحديث الأسعار")}</button>}
        {onChooseAnother && failure !== "signed_out" && <button type="button" className="button button--outline" onClick={onChooseAnother}>{t("Choose another room", "اختيار غرفة أخرى")}</button>}
        {context === "rooms" && failure !== "validation" && <Link className="button button--ghost" to={searchHref}>{t("Back to search results", "العودة إلى نتائج البحث")}</Link>}
      </div>
    </section>
  );
}
