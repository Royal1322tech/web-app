import { useState } from "react";
import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import styles from "./partner.module.css";
import type { Item, Values } from "./types";

const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const within = (day: string, ranges: Item[]) => ranges.some((range) => range.from && range.to && day >= range.from && day <= range.to);

/** A read-only month view of the ranges entered below it. Nothing is "Booked": no booking exists yet. */
export function AvailabilityCalendar({ values, periods, blocks }: { values: Values; periods: Item[]; blocks: Item[] }) {
  const { t, locale } = useLocale();
  const [offset, setOffset] = useState(0);
  const language = locale === "ar" ? "ar-EG" : "en-GB";
  const today = new Date();
  const month = new Date(today.getFullYear(), today.getMonth() + offset, 1);
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const names = { available: t("Available", "متاحة"), booked: t("Booked", "محجوزة"), blocked: t("Unavailable / Maintenance", "غير متاحة / صيانة"), closed: t("Not offered", "غير معروضة") };
  const statusOf = (day: string) => (day < iso(today) ? "closed" : within(day, blocks) ? "blocked" : values.availability === "periods" && !within(day, periods) ? "closed" : "available") as keyof typeof names;
  const title = new Intl.DateTimeFormat(language, { month: "long", year: "numeric" }).format(month);
  return (
    <div className={styles.calendar} data-calendar>
      <div className={styles.calendarHead}>
        <button type="button" className={styles.iconButton} disabled={offset <= 0} aria-label={t("Previous month", "الشهر السابق")} onClick={() => setOffset(offset - 1)}><Icon name="back" aria-hidden="true" /></button>
        <strong aria-live="polite">{title}</strong>
        <button type="button" className={styles.iconButton} disabled={offset >= 23} aria-label={t("Next month", "الشهر التالي")} onClick={() => setOffset(offset + 1)}><Icon name="chevronEnd" aria-hidden="true" /></button>
      </div>
      <ul className={styles.days} aria-label={title}>
        {Array.from({ length: 7 }, (_, index) => <li key={`w${index}`} className={styles.weekday} aria-hidden="true">{new Intl.DateTimeFormat(language, { weekday: "narrow" }).format(new Date(2023, 0, 1 + index))}</li>)}
        {Array.from({ length: month.getDay() }, (_, index) => <li key={`e${index}`} aria-hidden="true" />)}
        {Array.from({ length: days }, (_, index) => {
          const day = iso(new Date(month.getFullYear(), month.getMonth(), index + 1));
          const status = statusOf(day);
          return <li key={day} data-day={day} data-status={status} title={names[status]}><span aria-hidden="true">{index + 1}</span><span className={styles.srOnly}>{`${index + 1} ${names[status]}`}</span></li>;
        })}
      </ul>
      <ul className={styles.legend} aria-label={t("Legend", "دليل الألوان")}>{(Object.keys(names) as (keyof typeof names)[]).map((key) => <li key={key} data-status={key}>{names[key]}</li>)}</ul>
    </div>
  );
}
