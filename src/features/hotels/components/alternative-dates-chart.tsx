import { useLocale } from "@/features/localization/locale-provider";
import { lowestDay, type AlternativeDay } from "../lib/alternative-dates";
import styles from "./alternative-dates-chart.module.css";

/*
 * The bar chart of nearby check-in dates. Presentational: it draws the days it is given and reports a
 * click on an available one. Bar height is only a visual scale of the real prices; nothing is estimated.
 */
export type ChartState = { status: "loading" } | { status: "error" } | { status: "ready"; days: readonly AlternativeDay[] };

const ban = <svg viewBox="0 0 24 24" aria-hidden="true" className={styles.mark}><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M6.5 6.5l11 11" stroke="currentColor" strokeWidth="2" /></svg>;
const unknown = <svg viewBox="0 0 24 24" aria-hidden="true" className={styles.mark}><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="3 3" /><path d="M10 9.5a2 2 0 1 1 3 1.7c-.7.4-1 .8-1 1.6M12 16.2v.1" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>;

export function AlternativeDatesChart({ state, selectedDate, onSelect, onRetry }: { state: ChartState; selectedDate: string; onSelect: (date: string) => void; onRetry: () => void }) {
  const { t, locale } = useLocale();
  if (state.status === "loading") {
    return (
      <div className={styles.chart} role="status" aria-busy="true" aria-label={t("Loading nearby dates", "جارٍ تحميل التواريخ القريبة")} data-alt-state="loading">
        <ul className={styles.columns} aria-hidden="true">
          {[40, 62, 30, 74, 48, 58, 36, 66, 44].map((height, index) => <li key={index} className={styles.column}><span className={styles.plot}><span className={`${styles.bar} ${styles.skeleton}`} style={{ height: `${height}%` }} /></span></li>)}
        </ul>
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <div className={styles.notice} role="alert" data-alt-state="error">
        <p>{t("Nearby date prices couldn't be loaded. Nothing was changed; try again.", "تعذّر تحميل أسعار التواريخ القريبة. لم يتغيّر شيء، حاول مرة أخرى.")}</p>
        <button type="button" onClick={onRetry}>{t("Try again", "حاول مرة أخرى")}</button>
      </div>
    );
  }
  const days = state.days;
  if (!days.length) return <div className={styles.notice} role="status" data-alt-state="empty"><p>{t("No nearby dates to show.", "لا توجد تواريخ قريبة للعرض.")}</p></div>;

  const money = (day: AlternativeDay) => new Intl.NumberFormat(locale, { style: "currency", currency: day.price!.currency }).format(Number(day.price!.amount));
  const full = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString(locale, { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
  const lowest = lowestDay(days);
  const max = Math.max(...days.map((day) => (day.status === "available" ? Number(day.price!.amount) : 0)));

  return (
    <div className={styles.chart} data-alt-state="ready">
      <ul className={styles.columns} aria-label={t("Prices by check-in date", "الأسعار حسب تاريخ الوصول")}>
        {days.map((day) => {
          const selected = day.date === selectedDate;
          const isLowest = lowest?.date === day.date;
          const date = new Date(`${day.date}T00:00:00Z`);
          const label = (
            <span className={styles.date} data-selected={selected || undefined}>
              <span>{date.toLocaleDateString(locale, { day: "2-digit", timeZone: "UTC" })}</span>
              <span>{date.toLocaleDateString(locale, { weekday: "short", timeZone: "UTC" })}</span>
            </span>
          );
          const status = day.status === "available"
            ? `${money(day)}${isLowest ? ` — ${t("lowest price", "أقل سعر")}` : ""}`
            : day.status === "unavailable" ? t("not available", "غير متاح") : t("price couldn't be retrieved", "تعذّر جلب السعر");
          const name = `${full(day.date)}: ${status}${selected ? ` — ${t("selected", "محدد")}` : ""}`;
          const plot = (
            <span className={styles.plot}>
              {day.status === "available" ? (
                <>
                  <span className={styles.value} aria-hidden="true">{money(day)}</span>
                  <span className={styles.bar} data-lowest={isLowest || undefined} data-selected={selected || undefined} style={{ height: `${Math.max(6, (Number(day.price!.amount) / max) * 100)}%` }} />
                </>
              ) : (
                <span className={styles.gap} data-kind={day.status}>{day.status === "unavailable" ? ban : unknown}</span>
              )}
              <span className={styles.tip} aria-hidden="true">{full(day.date)} · {status}</span>
            </span>
          );
          return (
            <li key={day.date} className={styles.column} data-day={day.date} data-status={day.status} data-lowest={isLowest || undefined}>
              {day.status === "available" && !selected ? (
                <button type="button" className={styles.hit} aria-label={name} onClick={() => onSelect(day.date)}>{plot}{label}</button>
              ) : (
                <div className={styles.hit} role="group" aria-label={name} aria-current={selected ? "date" : undefined} tabIndex={day.status === "available" ? 0 : undefined}>{plot}{label}</div>
              )}
            </li>
          );
        })}
      </ul>
      <ul className={styles.legend} aria-label={t("Legend", "دليل الألوان")}>
        <li><i data-key="available" />{t("Available", "متاح")}</li>
        <li><i data-key="lowest" />{t("Lowest price", "أقل سعر")}</li>
        <li><i data-key="selected" />{t("Selected date", "التاريخ المحدد")}</li>
        <li><i data-key="unavailable" />{t("Not available", "غير متاح")}</li>
        <li><i data-key="error" />{t("Price not retrieved", "تعذّر جلب السعر")}</li>
      </ul>
      {lowest && <p className={styles.summary} data-alt-lowest>{t(`Lowest price: ${money(lowest)} · ${full(lowest.date)}`, `أقل سعر: ${money(lowest)} · ${full(lowest.date)}`)}</p>}
      <p className={styles.note}>{t("Prices for the same stay length, rooms and guests. All prices are subject to final price confirmation when you choose a room.", "الأسعار لنفس مدة الإقامة والغرف والضيوف. تخضع جميع الأسعار للتأكيد النهائي عند اختيار غرفة.")}</p>
    </div>
  );
}
