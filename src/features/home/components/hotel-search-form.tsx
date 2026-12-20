import { countries } from "@/features/agency-registration/data/countries";
import { isNationalityCode, useTravelPreferences } from "@/features/preferences/travel-preferences";
import type { NationalityCode } from "@/features/preferences/travel-preferences";
import { Link } from "react-router-dom";
import { useNavigate } from "react-router-dom";
import { useLocale } from "@/features/localization/locale-provider";
import { Suspense, useEffect, useRef, useState } from "react";
import { FormProvider, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Icon } from "@/components/ui/icon";
import {
  hotelSearchSchema,
  createRoom,
  type HotelSearchCriteria,
  type HotelSearchFormValues,
} from "../schemas/hotel-search.schema";
import { searchDestinations } from "@/features/hotels/data/destinations";
import { apiHotelSearchEnabled } from "@/features/hotels/hotel-search-config";
import { DestinationAutocomplete } from "@/features/hotels/components/destination-autocomplete";
import { RoomSelector } from "./room-selector";
import { adjustedCheckOut, isCalendarDay, minCheckOut, nightsBetween, stayDateIssue, useLocalToday } from "@/lib/stay-dates";
import { DatePicker } from "@/components/ui/date-picker";
import { HotelNameSearch } from "@/features/hotels/components/hotel-name-search";
import { citySlug, type HotelSuggestion } from "@/features/hotels/api/b2b-hotel-suggest";
import type { OfflineProperty } from "@/features/hotels/api/offline-property";
import { offlineOffersPath } from "@/features/offline/api/offline-cards";
import { persistHotelSummary, roomsPath, type RoomsHotelSummary } from "@/features/hotels/lib/rooms-route";
import { stayQuery } from "@/features/hotels/lib/stay-query";
import { SearchModeSwitch, type SearchMode } from "./search-mode-switch";
import styles from "../home.module.css";

export function HotelSearchForm({
  compact = false,
  onSearch,
  onEdit,
  initialValues,
  fixedDestination = false,
}: {
  compact?: boolean;
  fixedDestination?: boolean;
  onEdit?: () => void;
  onSearch?: (criteria: HotelSearchCriteria) => void;
  initialValues?: Partial<HotelSearchFormValues>;
}) {
  const { t, locale } = useLocale();
  const preferences = useTravelPreferences();
  const countryNames = new Intl.DisplayNames([locale], { type: "region" });
  const navigate = useNavigate();
  const [notice, setNotice] = useState(false);
  // Extra search modes (API builds, full search form only). Every mode keeps the dates, nationality and guests.
  const searchModes: readonly SearchMode[] = apiHotelSearchEnabled && !compact && !fixedDestination && !onSearch ? ["destination", "name"] : [];
  const [mode, setMode] = useState<SearchMode>("destination");
  const [nameError, setNameError] = useState<string | null>(null);
  // Selected from a suggestion only; editing the text afterwards clears it so a stale hid can never be submitted.
  const [selectedHotel, setSelectedHotel] = useState<HotelSuggestion | null>(null);
  // A Royal offline property picked in the destination list. Typing or choosing a city clears it.
  const [selectedProperty, setSelectedProperty] = useState<OfflineProperty | null>(null);
  const form = useForm<HotelSearchFormValues, unknown, HotelSearchCriteria>({
    resolver: zodResolver(hotelSearchSchema),
    defaultValues: {
      destination: "",
      checkIn: "",
      checkOut: "",
      rooms: [createRoom()],
      ...initialValues,
      nationality: initialValues?.nationality ?? preferences.nationality,
    },
    shouldUnregister: false,
  });
  const {
    register,
    handleSubmit,
    setValue,
    control,
    formState: { errors },
  } = form;
  const nationalityField = register("nationality");
  const destinationValue = useWatch({ control, name: "destination" }) ?? "";
  // Check-in can't be before today (local calendar day); check-out is at least one night later.
  const today = useLocalToday();
  const checkInValue = useWatch({ control, name: "checkIn" }) ?? "";
  const checkOutValue = useWatch({ control, name: "checkOut" }) ?? "";
  const checkInField = register("checkIn");
  const checkOutMin = isCalendarDay(checkInValue) && checkInValue >= today ? minCheckOut(checkInValue) : minCheckOut(today);
  const nights = isCalendarDay(checkInValue) && isCalendarDay(checkOutValue) ? nightsBetween(checkInValue, checkOutValue) : 0;
  const currentNationality = useWatch({ control, name: "nationality" });
  const updateNationalityPreference = preferences.update;
  const hasInitializedNationality = useRef(false);
  useEffect(() => {
    if (!hasInitializedNationality.current) {
      hasInitializedNationality.current = true;
      if (initialValues?.nationality && isNationalityCode(initialValues.nationality) && initialValues.nationality !== preferences.nationality) {
        updateNationalityPreference({ nationality: initialValues.nationality });
      } else if (currentNationality !== preferences.nationality) {
        setValue("nationality", preferences.nationality, { shouldDirty: false });
      }
      return;
    }
    if (currentNationality !== preferences.nationality) {
      setValue("nationality", preferences.nationality, { shouldDirty: false });
    }
  }, [currentNationality, initialValues?.nationality, preferences.nationality, updateNationalityPreference, setValue]);

  /**
   * Hotel name mode: checks the stay with the same schema as the search (no destination
   * needed), shows any date or guest errors on the form, and returns the criteria, or null.
   */
  function validateStay(destination: string): HotelSearchCriteria | null {
    const values = form.getValues();
    const parsed = hotelSearchSchema.safeParse({ ...values, destination: values.destination || destination });
    if (parsed.success) return { ...parsed.data, nationality: parsed.data.nationality ?? preferences.nationality };
    for (const issue of parsed.error.issues) {
      const field = issue.path.join(".");
      if (field && field !== "destination") form.setError(field as Parameters<typeof form.setError>[0], { type: "manual", message: issue.message });
    }
    const dateIssue = (name: string) => parsed.error.issues.some((issue) => issue.path[0] === name);
    document.getElementById(dateIssue("checkOut") && !dateIssue("checkIn") ? "check-out" : "check-in")?.focus();
    return null;
  }

  /** Hotel name mode: a suggestion only selects the hotel (no dates needed yet, nothing is searched). */
  function selectHotel(hotel: HotelSuggestion) {
    setSelectedHotel(hotel);
    setNameError(null);
  }

  /** Search in hotel name mode: requires a selected hotel, then validates dates/guests and opens its rooms. */
  function searchHotel() {
    if (!selectedHotel) {
      setNameError(t("Choose a hotel from the suggestions first.", "اختر فندقًا من الاقتراحات أولًا."));
      document.getElementById("hotel-name")?.focus();
      return;
    }
    const criteria = validateStay(citySlug(selectedHotel.city) || "hotel");
    if (!criteria) return; // validateStay already set the relevant field error(s) and focus
    setNameError(null);
    // A Royal offline property has its own offers page; it never reaches the supplier rooms flow.
    if (selectedHotel.source === "offline") { navigate(offlineOffersPath(selectedHotel.property_id, stayQuery(criteria))); return; }
    const summary: RoomsHotelSummary = { hid: selectedHotel.hid, name: selectedHotel.name, address: selectedHotel.address, stars: selectedHotel.stars, image: selectedHotel.image, latitude: selectedHotel.latitude, longitude: selectedHotel.longitude };
    persistHotelSummary(summary);
    navigate(roomsPath(selectedHotel.hid, stayQuery(criteria)), { state: { hotel: summary } });
  }

  /** Search with an offline property picked in the destination list: validates the stay, then opens its offers. */
  function searchProperty(property: OfflineProperty) {
    const criteria = validateStay(citySlug(property.city) || "hotel");
    if (!criteria) return;
    navigate(offlineOffersPath(property.property_id, stayQuery(criteria)));
  }

  return (
    <section
      id="hotel-search"
      className={compact ? styles.compactSearch : styles.searchSection}
      aria-label={t("Find your stay", "ابحث عن إقامتك")}
    >
      {!compact && (
        <nav className={styles.tabs} aria-label={t("Travel service", "خدمات السفر")}>
          <span aria-current="true">
            <Icon name="buildingFilled" />
            {t("Hotels", "فنادق")}
          </span>
          {/* Transportation opens its own page straight away; there is no intermediate panel. */}
          <Link to="/transportation">
            <Icon name="car" />
            {t("Transportation", "خدمات النقل")}
          </Link>
        </nav>
      )}
      <div
        id="hotels-panel"
        aria-label={t("Hotel search", "بحث الفنادق")}
        role="group"
      >
        <FormProvider {...form}>
          <form
            className={styles.searchForm}
            noValidate
            onChange={onEdit}
            onSubmit={(event) => {
              // Hotel name mode never falls back to a destination-wide search: it only opens the
              // selected hotel's own rooms (or asks the user to pick one / fix the dates).
              if (mode === "name") { event.preventDefault(); searchHotel(); return; }
              if (selectedProperty && !fixedDestination) { event.preventDefault(); searchProperty(selectedProperty); return; }
              void handleSubmit(
                (criteria) => {
                  if (onSearch) onSearch(criteria);
                  else {
                    const query = new URLSearchParams({
                      destination: criteria.destination,
                      nationality: criteria.nationality ?? preferences.nationality,
                      checkIn: criteria.checkIn,
                      checkOut: criteria.checkOut,
                      rooms: JSON.stringify(criteria.rooms),
                    });
                    navigate(`/search?${query}`);
                  }
                  setNotice(true);
                },
                () => setNotice(false),
              )(event);
            }}
          >
            {fixedDestination ? (
              <input type="hidden" {...register("destination")} />
            ) : mode === "name" ? (
              // Hotel name mode: the hotel takes the destination's place (the destination isn't used).
              <div className={styles.searchField} data-search-mode-panel="name">
                <label htmlFor="hotel-name">
                  <Icon name="building" />
                  {t("Hotel name", "اسم الفندق")}
                </label>
                <HotelNameSearch onSelect={selectHotel} onTextChange={() => setSelectedHotel(null)} error={nameError ?? undefined} />
              </div>
            ) : (
              <div className={styles.searchField}>
                <label htmlFor="destination">
                  <Icon name="pin" />
                  {t("Destination", "الوجهة")}
                </label>
                {apiHotelSearchEnabled ? (
                  <>
                    <input type="hidden" {...register("destination")} />
                    <DestinationAutocomplete
                      value={destinationValue}
                      error={errors.destination ? t(errors.destination.message || "Check this field.") : undefined}
                      onChange={(id) => setValue("destination", id, { shouldValidate: !!errors.destination, shouldDirty: true })}
                      onProperty={setSelectedProperty}
                    />
                  </>
                ) : (
                <select
                  id="destination"
                  aria-invalid={!!errors.destination}
                  aria-describedby={
                    errors.destination ? "destination-error" : undefined
                  }
                  {...register("destination")}
                >
                  <option value="">
                    {t("Select destination", "اختر الوجهة")}{" "}
                  </option>
                  {searchDestinations.map((city) => (
                    <option key={city.id} value={city.id}>
                      {t(city.name.en, city.name.ar)}
                    </option>
                  ))}
                </select>
                )}
                {errors.destination && (
                  <p
                    id="destination-error"
                    className={styles.error}
                    role="alert"
                  >
                    {t(errors.destination.message || "Check this field.")}
                  </p>
                )}
              </div>
            )}

            <div className={styles.searchField}>
              <label htmlFor="check-in" id="check-in-label">
                <Icon name="calendar" />
                {t("Check In", "تسجيل الوصول")}{" "}
              </label>
              {/* A calendar, not the native date input: iOS lets any date be picked there whatever `min`
                  says. Past days are disabled buttons here; the form validation stays as a second check. */}
              <input type="hidden" {...checkInField} />
              <DatePicker
                id="check-in"
                labelledBy="check-in-label"
                value={checkInValue}
                min={today}
                locale={locale === "ar" ? "ar" : "en"}
                placeholder={t("Select date", "اختر التاريخ")}
                invalid={!!errors.checkIn}
                describedBy={errors.checkIn ? "check-in-error" : undefined}
                onChange={(next) => {
                  setValue("checkIn", next, { shouldValidate: !!errors.checkIn, shouldDirty: true });
                  // A check-out that's no longer after check-in moves to the next valid day; a valid one stays.
                  if (checkOutValue !== adjustedCheckOut(next, checkOutValue)) {
                    setValue("checkOut", adjustedCheckOut(next, checkOutValue), { shouldValidate: !!errors.checkOut, shouldDirty: true });
                  }
                  onEdit?.();
                }}
              />
              {errors.checkIn && (
                <p id="check-in-error" className={styles.error} role="alert">
                  {t(errors.checkIn.message || "Check this field.")}
                </p>
              )}
            </div>
            <div className={styles.searchField}>
              <label htmlFor="check-out" id="check-out-label">
                <Icon name="calendar" />
                {t("Check Out", "تسجيل المغادرة")}{" "}
              </label>
              <input type="hidden" {...register("checkOut")} />
              <DatePicker
                id="check-out"
                labelledBy="check-out-label"
                align="end"
                value={checkOutValue}
                min={checkOutMin}
                locale={locale === "ar" ? "ar" : "en"}
                placeholder={t("Select date", "اختر التاريخ")}
                invalid={!!errors.checkOut}
                describedBy={errors.checkOut ? "check-out-error" : undefined}
                onChange={(next) => { setValue("checkOut", next, { shouldValidate: !!errors.checkOut, shouldDirty: true }); onEdit?.(); }}
              />
              {errors.checkOut && (
                <p id="check-out-error" className={styles.error} role="alert">
                  {t(errors.checkOut.message || "Check this field.")}
                </p>
              )}
              {/* Nights only for a valid stay (check-in today or later, check-out after it). */}
              {!errors.checkOut && nights > 0 && !stayDateIssue(checkInValue, checkOutValue, today) && (
                <p className={styles.nights} data-nights={nights}>{t(`${nights} ${nights === 1 ? "night" : "nights"}`, nights === 1 ? "ليلة واحدة" : nights === 2 ? "ليلتان" : `${nights} ليالٍ`)}</p>
              )}
            </div>
            <div className={styles.searchField}>
              <label htmlFor="search-nationality"><Icon name="globe" />{t("Nationality", "الجنسية")}</label>
              <select id="search-nationality" {...nationalityField} onChange={event => { preferences.update({ nationality: event.target.value as NationalityCode }); nationalityField.onChange(event); }} aria-invalid={!!errors.nationality} aria-describedby={errors.nationality ? "nationality-error" : undefined}>
                {countries.map(country => <option key={country.value} value={country.value}>{countryNames.of(country.value) ?? country.label}</option>)}
              </select>
              {errors.nationality && <p id="nationality-error" role="alert" className={styles.error}>{t("Select a nationality.", "اختر الجنسية.")}</p>}
            </div>
            <Suspense
              fallback={
                <div className={styles.guestField}>
                  <span className={styles.fieldLabel}>
                    {t("Rooms & Guests", "الغرف والنزلاء")}
                  </span>
                  <button
                    type="button"
                    disabled
                    className={styles.guestTrigger}
                  >
                    Loading rooms…
                  </button>
                </div>
              }
            >
              <RoomSelector />
            </Suspense>
            <button type="submit" className={styles.primaryButton}>
              <Icon name="search" />
              {t("Search", "بحث")}
            </button>
            {searchModes.length > 0 && (
              <div className={styles.modeRow}>
                <SearchModeSwitch modes={searchModes} value={mode} onChange={(next) => { setMode(next); setNameError(null); setSelectedHotel(null); setSelectedProperty(null); }} />
                {mode === "name" && <p className={styles.modeHint}>{t("Choose a hotel from the suggestions, then Search opens its rooms for these dates and guests.", "اختر فندقًا من الاقتراحات، ثم يفتح «بحث» غرفه لهذه التواريخ والنزلاء.")}</p>}
              </div>
            )}
          </form>
        </FormProvider>
        <div role="status" className={styles.searchNotice}>
          {notice && !apiHotelSearchEnabled &&
            t(
              "Illustrative listings · confirm availability with the supplier.",
              "فنادق توضيحية · يرجى تأكيد التوافر مع المورد.",
            )}
        </div>
      </div>
    </section>
  );
}
