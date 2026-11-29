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
import { HotelMapSearch } from "@/features/hotels/components/hotel-map-search";
import { citySlug, type HotelSuggestion } from "@/features/hotels/api/b2b-hotel-suggest";
import { roomsPath, type RoomsHotelSummary } from "@/features/hotels/lib/rooms-route";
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
  const searchModes: readonly SearchMode[] = apiHotelSearchEnabled && !compact && !fixedDestination && !onSearch ? ["destination", "name", "map"] : [];
  const [mode, setMode] = useState<SearchMode>("destination");
  const [nameError, setNameError] = useState<string | null>(null);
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
   * Hotel name and map modes: checks the stay with the same schema as the search (no destination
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

  /** Hotel name mode: opens the chosen hotel's rooms page with the stay and a display summary. */
  function openHotel(hotel: HotelSuggestion) {
    const criteria = validateStay(citySlug(hotel.city) || "hotel");
    if (!criteria) {
      setNameError(t("Choose your check-in and check-out dates above first.", "اختر تاريخي الوصول والمغادرة أعلاه أولًا."));
      return;
    }
    setNameError(null);
    const summary: RoomsHotelSummary = { hid: hotel.hid, name: hotel.name, address: hotel.address, stars: hotel.stars, image: hotel.image, latitude: hotel.latitude, longitude: hotel.longitude };
    navigate(roomsPath(hotel.hid, stayQuery(criteria)), { state: { hotel: summary } });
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
          {/* Car Rental opens its own page straight away; there is no intermediate panel. */}
          <Link to="/car-rental">
            <Icon name="car" />
            {t("Car Rental", "تأجير السيارات")}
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
            onSubmit={handleSubmit(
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
            )}
          >
            {fixedDestination ? (
              <input type="hidden" {...register("destination")} />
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
          </form>
        </FormProvider>
        {searchModes.length > 0 && (
          <>
            <SearchModeSwitch modes={searchModes} value={mode} onChange={(next) => { setMode(next); setNameError(null); }} />
            {mode === "name" && (
              <div className={styles.modePanel} data-search-mode-panel="name">
                <div className={styles.searchField}>
                  <label htmlFor="hotel-name">
                    <Icon name="building" />
                    {t("Hotel name", "اسم الفندق")}
                  </label>
                  <HotelNameSearch onSelect={openHotel} error={nameError ?? undefined} />
                </div>
                <p className={styles.modeHint}>{t("Uses the dates, nationality and guests above, then opens the hotel's rooms.", "يستخدم التواريخ والجنسية والنزلاء أعلاه، ثم يفتح غرف الفندق.")}</p>
              </div>
            )}
            {mode === "map" && (
              <div className={styles.modePanel} data-search-mode-panel="map">
                <p className={styles.modeHint}>{t("Pick a city and an area. Hotels use the dates, nationality and guests above.", "اختر مدينة ومنطقة. تُستخدم التواريخ والجنسية والنزلاء أعلاه.")}</p>
                <HotelMapSearch validateStay={() => validateStay("map")} />
              </div>
            )}
          </>
        )}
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
