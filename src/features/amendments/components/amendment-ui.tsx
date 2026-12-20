import { Link } from "react-router-dom";
import { useLocale } from "@/features/localization/locale-provider";
import { b2bSession, useB2BSession } from "@/features/auth/b2b-session";
import { actionLabel, actorLabel, formatAmount, formatInstant, statusLabel, statusTone } from "../amendment-labels";
import type { Amendment, AmendmentEvent, Quotation } from "../api/b2b-amendments";
import styles from "./amendments.module.css";

/** The signed-in user and company, as one key for per-account browser storage. */
export function useAmendmentScope(): string {
  const session = useB2BSession();
  return session.status === "active" ? `${session.identity.company.id}:${session.identity.user.id}` : "";
}
export const currentToken = () => b2bSession.token();

export function AmendmentStatusBadge({ status }: { status: string }) {
  const { t } = useLocale();
  return <span className={`status-badge status-badge--${statusTone(status)}`} data-amendment-status={status}>{t(...statusLabel(status))}</span>;
}

export function Pager({ page, lastPage, onPage, label }: { page: number; lastPage: number; onPage: (page: number) => void; label: string }) {
  const { t } = useLocale();
  if (lastPage <= 1) return null;
  return (
    <nav className={styles.pager} aria-label={label}>
      <button type="button" className="button button--outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>{t("Previous", "السابق")}</button>
      <span>{t(`Page ${page} of ${lastPage}`, `الصفحة ${page} من ${lastPage}`)}</span>
      <button type="button" className="button button--outline" disabled={page >= lastPage} onClick={() => onPage(page + 1)}>{t("Next", "التالي")}</button>
    </nav>
  );
}

export function AmendmentRow({ amendment }: { amendment: Amendment }) {
  const { t, locale } = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  return (
    <li>
      <Link className={styles.row} to={`/amendments/${encodeURIComponent(amendment.id)}`} data-amendment-id={amendment.id}>
        <span className={styles.rowTop}>
          <AmendmentStatusBadge status={amendment.status} />
          <small className={styles.rowMeta}>{formatInstant(amendment.created_at, lang) ?? ""}</small>
        </span>
        <span className={styles.rowText}><bdi>{amendment.requested_changes}</bdi></span>
        <small className={styles.rowMeta}>{t("View details", "عرض التفاصيل")}</small>
      </Link>
    </li>
  );
}

/** A manual quotation: version, amount and currency as the backend sent them, what it covers, and its expiry in local time. */
export function QuotationFacts({ quote, expired }: { quote: Quotation; expired: boolean }) {
  const { t, locale } = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  const expiry = formatInstant(quote.expires_at, lang);
  return (
    <dl className={styles.facts} data-quotation-version={quote.version}>
      <div><dt>{t("Version", "النسخة")}</dt><dd><bdi dir="ltr">{quote.version}</bdi></dd></div>
      <div><dt>{t("Amount", "المبلغ")}</dt><dd className={styles.amount}><bdi dir="ltr" data-quotation-amount>{formatAmount(quote.amount)} {quote.currency.toUpperCase()}</bdi></dd></div>
      <div><dt>{expired ? t("Expired on", "انتهت في") : t("Valid until", "صالح حتى")}</dt><dd>{expiry ? <bdi dir="ltr">{expiry}</bdi> : t("Not provided", "غير متوفر")}</dd></div>
      <div style={{ gridColumn: "1 / -1" }}><dt>{t("What it covers", "ما يشمله")}</dt><dd>{quote.description ? <bdi>{quote.description}</bdi> : t("Not provided", "غير متوفر")}</dd></div>
    </dl>
  );
}

export function HistoryList({ events }: { events: AmendmentEvent[] }) {
  const { t, locale } = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  if (events.length === 0) return <p className={styles.muted}>{t("No activity yet.", "لا يوجد نشاط بعد.")}</p>;
  return (
    <ol className={styles.timeline} data-amendment-history>
      {events.map((event) => {
        const actor = actorLabel(event.actor_type);
        return (
          <li key={event.id}>
            <strong>{t(...actionLabel(event.action))}{event.quote_version ? <> <bdi dir="ltr">v{event.quote_version}</bdi></> : null}</strong>
            <small>{[actor[0] ? t(...actor) : null, event.to_status && event.to_status !== event.from_status ? t(...statusLabel(event.to_status)) : null, formatInstant(event.created_at, lang)].filter(Boolean).join(" · ")}</small>
            {event.message && <p><bdi>{event.message}</bdi></p>}
          </li>
        );
      })}
    </ol>
  );
}
