import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { findDestination, topRatedDestinations } from "@/features/hotels/data/destinations";
import { LiveHotelCard, LiveHotelCardSkeleton } from "@/features/hotels/components/live-hotel-card";
import { searchFailureMessages } from "@/features/hotels/components/search-failure-messages";
import { DEFAULT_SEARCH_DESTINATION_ID, defaultSearchCriteria, useDefaultHotelSearch } from "@/features/hotels/lib/default-hotel-search";
import { useTopRatedHotels } from "@/features/hotels/lib/top-rated-hotels";
import { TopRatedHotelCard } from "@/features/hotels/components/top-rated-hotel-card";
import { useTravelPreferences } from "@/features/preferences/travel-preferences";
import { stayQuery } from "@/features/hotels/lib/stay-query";
import { roomsActionFor } from "@/features/hotels/lib/rooms-route";
import type { HotelSearchCriteria } from "../schemas/hotel-search.schema";
import { HotelCarousel } from "./featured-deals";
import { HotelCollectionShell, type CollectionItem } from "./hotel-collection";
import styles from "../home.module.css";
import live from "./live-home-hotels.module.css";

const CAROUSEL_COUNT = 10;

function useDates() {
  const { locale } = useLocale();
  return (value: string) => new Date(`${value}T00:00:00Z`).toLocaleDateString(locale, { month: "short", day: "numeric", timeZone: "UTC" });
}

/** "A world of stays": the first hotels of the default search, in the existing carousel. */
export function LiveFeaturedHotels() {
  const { t } = useLocale();
  const date = useDates();
  const { state, criteria, destination, retry } = useDefaultHotelSearch();
  const city = t(destination.name.en, destination.name.ar);
  const scope = t(
    `Available in ${city}, ${date(criteria.checkIn)} – ${date(criteria.checkOut)}, 2 adults`,
    `المتاح في ${city}، ${date(criteria.checkIn)} – ${date(criteria.checkOut)}، شخصان بالغان`,
  );

  const note = (
    <p className={live.scope} data-live-scope>
      <Icon name="pin" />
      <span>{scope}{state.status === "done" && !state.result.pricingVerified && <> · {t("prices not yet verified", "الأسعار غير مؤكدة بعد")}</>}</span>
    </p>
  );

  if (state.status === "error") {
    const message = searchFailureMessages[state.failure];
    return (
      <section className={`${styles.section} ${live.statusSection}`} aria-labelledby="deals-title" data-live-home="featured" data-search-state={state.failure}>
        <h2 id="deals-title" className={styles.dealsTitle}>{t("A world of stays. One workspace.", "عالم من الإقامات. مساحة عمل واحدة.")}</h2>
        {note}
        <div className={live.statusBox} role="alert">
          <strong>{t(...message.title)}</strong>
          <p>{t(...message.description)}</p>
          {message.retry && <button type="button" className="button button--outline" onClick={retry}>{t("Retry", "إعادة المحاولة")}</button>}
        </div>
      </section>
    );
  }

  const hotels = state.status === "done" ? state.result.hotels.slice(0, CAROUSEL_COUNT) : [];
  if (state.status === "done" && hotels.length === 0) {
    return (
      <section className={`${styles.section} ${live.statusSection}`} aria-labelledby="deals-title" data-live-home="featured" data-search-state="empty">
        <h2 id="deals-title" className={styles.dealsTitle}>{t("A world of stays. One workspace.", "عالم من الإقامات. مساحة عمل واحدة.")}</h2>
        {note}
        <div className={live.statusBox}>
          <strong>{t("No hotels found for these dates", "لم يتم العثور على فنادق لهذه التواريخ")}</strong>
          <p>{t("Use the search above to try another destination or other dates.", "استخدم البحث أعلاه لتجربة وجهة أو تواريخ أخرى.")}</p>
        </div>
      </section>
    );
  }

  const slides = state.status === "done"
    ? hotels.map((hotel, index) => ({ key: `live-${hotel.result_index ?? "x"}-${index}`, node: <LiveHotelCard hotel={hotel} result={state.result} variant="compact" eager={index < 2} rooms={roomsActionFor(hotel, stayQuery(criteria), state.result)} /> }))
    : Array.from({ length: 4 }, (_, index) => ({ key: `skeleton-${index}`, node: <LiveHotelCardSkeleton variant="compact" /> }));

  return (
    <div data-live-home="featured" data-search-state={state.status === "done" ? "results" : "loading"}>
      <HotelCarousel
        note={note}
        slides={slides}
        busy={state.status === "loading"}
        label={t(`Hotels in ${city}`, `فنادق في ${city}`)}
        footer={state.status === "done" && (
          <SeeAll criteria={criteria} total={state.result.total} />
        )}
      />
    </div>
  );
}

function SeeAll({ criteria, total }: { criteria: HotelSearchCriteria; total: number }) {
  const { t } = useLocale();
  return (
    <p className={live.seeAll}>
      <Link to={`/search?${stayQuery(criteria)}`} className="button button--outline">
        {t(`See all ${total} hotels`, `عرض جميع الفنادق (${total})`)}<Icon name="arrowRight" />
      </Link>
    </p>
  );
}

/**
 * The home collection with live data: the original illustration, toolbar and left-sliding strip,
 * filled with the top star-rated hotels of the chosen destination (GET /topRated). The toolbar's
 * button still runs a real search for that destination.
 */
export function LiveHotelCollection() {
  const { t } = useLocale();
  const navigate = useNavigate();
  const { nationality } = useTravelPreferences();
  const [choice, setChoice] = useState(DEFAULT_SEARCH_DESTINATION_ID);
  const [defaults] = useState(() => defaultSearchCriteria(nationality));
  const criteria: HotelSearchCriteria = { ...defaults, nationality, destination: choice };
  const { state, retry } = useTopRatedHotels(criteria);
  const destination = findDestination(choice)!;
  const city = t(destination.name.en, destination.name.ar);
  const stay = stayQuery(criteria);
  const hotels = state.status === "done" ? state.hotels : [];

  const items: CollectionItem[] = state.status === "done"
    ? hotels.map((hotel, index) => ({ key: `top-${hotel.hid ?? "x"}-${index}`, render: () => <TopRatedHotelCard hotel={hotel} stay={stay} /> }))
    : state.status === "loading"
      ? Array.from({ length: 4 }, (_, index) => ({ key: `skeleton-${index}`, render: () => <LiveHotelCardSkeleton variant="compact" /> }))
      : [];

  // No line under the toolbar while hotels load or show; only a problem or an empty list is explained.
  let note = null;
  if (state.status === "error") {
    const message = searchFailureMessages[state.failure];
    note = (
      <div className={live.statusBox} role="alert">
        <strong>{t(...message.title)}</strong>
        <p>{t(...message.description)}</p>
        {message.retry && <button type="button" className="button button--outline" onClick={retry}>{t("Retry", "إعادة المحاولة")}</button>}
      </div>
    );
  } else if (state.status === "done" && hotels.length === 0) {
    note = <p className={styles.sampleNote} role="status">{t(`No hotels found in ${city}. Choose another destination.`, `لم يتم العثور على فنادق في ${city}. اختر وجهة أخرى.`)}</p>;
  }

  return (
    <div data-live-home="collection" data-search-state={state.status === "done" ? (hotels.length ? "results" : "empty") : state.status === "error" ? state.failure : "loading"}>
      <HotelCollectionShell
        title={t("Top star-rated hotels", "فنادق الأعلى تصنيفًا بالنجوم")}
        description={t("The hotels with the most stars around your chosen destination. Open one to see its rooms and rates.", "الفنادق الأعلى في عدد النجوم حول الوجهة التي تختارها. افتح أي فندق لعرض غرفه وأسعاره.")}
        label={t(`Top star-rated hotels in ${city}`, `فنادق الأعلى تصنيفًا بالنجوم في ${city}`)}
        animate={state.status === "done"}
        note={note}
        items={items}
        toolbar={
          <form onSubmit={(event) => { event.preventDefault(); navigate(`/search?${stay}`); }}>
            <label htmlFor="hotel-city">
              <span className="sr-only">{t("Destination", "الوجهة")}</span>
              <select id="hotel-city" value={choice} onChange={(event) => setChoice(event.target.value)}>
                {topRatedDestinations.map((place) => <option key={place.id} value={place.id}>{t(place.name.en, place.name.ar)}</option>)}
              </select>
            </label>
            <button type="submit" className={styles.primaryButton}>{t("Search", "بحث")}</button>
          </form>
        }
      />
    </div>
  );
}
