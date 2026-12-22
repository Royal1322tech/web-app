import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import styles from "./onboarding.module.css";

/** Long identifiers show their last four characters only; anything shorter is hidden completely. */
export const mask = (value: string | undefined) => {
  const text = (value ?? "").replace(/\s/g, "");
  if (!text) return "";
  return text.length > 4 ? `•••• ${text.slice(-4)}` : "••••";
};
export type Row = [label: string, value: string | undefined, dir?: "ltr"];
export function Rows({ rows }: { rows: Row[] }) {
  return (
    <dl className={styles.rows}>
      {rows.filter(([, value]) => value !== undefined).map(([label, value, dir]) => (
        <div key={label}><dt>{label}</dt><dd>{value ? <bdi dir={dir}>{value}</bdi> : "—"}</dd></div>
      ))}
    </dl>
  );
}
export function ReviewCard({ icon, title, step, onEdit, children, wide }: { icon: IconName; title: string; step: string; onEdit: () => void; children: ReactNode; wide?: boolean }) {
  const { t } = useLocale();
  return (
    <section className={styles.reviewCard} data-review={step} data-wide={wide || undefined}>
      <header><span className={styles.smallBadge}><Icon name={icon} aria-hidden="true" /></span><h3>{title}</h3>
        <button type="button" className={styles.editButton} onClick={onEdit} aria-label={t(`Edit ${title}`, `تعديل ${title}`)}><Icon name="pencil" aria-hidden="true" />{t("Edit", "تعديل")}</button></header>
      {children}
    </section>
  );
}
