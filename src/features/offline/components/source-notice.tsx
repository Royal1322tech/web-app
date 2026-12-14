import { useLocale } from "@/features/localization/locale-provider";
import type { SourceStatus } from "../api/offline-cards";
import styles from "./offline.module.css";

/** What a search or map reply didn't cover, from its own source_status. Nothing is guessed. */
export function SourceNotice({ sources, partial }: { sources?: SourceStatus; partial?: boolean }) {
  const { t } = useLocale();
  const notes: [string, string][] = [];
  if (sources?.offline === "location_required") notes.push(["Royal offline deals aren't included: this area has no map point yet.", "عروض رويال المباشرة غير مشمولة: لا توجد لهذه المنطقة نقطة على الخريطة بعد."]);
  if (sources?.offline === "pricing_unavailable") notes.push(["Royal offline deals can't be priced right now, so they aren't included.", "لا يمكن تسعير عروض رويال المباشرة حاليًا، لذلك لم تُدرج."]);
  if (sources?.ratehawk === "unavailable") notes.push(["Supplier hotels aren't available right now.", "فنادق المورد غير متاحة حاليًا."]);
  if (sources?.ratehawk === "filter_data_unavailable") notes.push(["Some supplier hotels can't be checked against these filters and were left out.", "تعذر فحص بعض فنادق المورد وفق عوامل التصفية هذه فاستُبعدت."]);
  if (partial && !notes.length) notes.push(["Some sources couldn't be included.", "تعذر تضمين بعض المصادر."]);
  if (!notes.length) return null;
  return (
    <div className={styles.notice} role="status" data-partial-results={partial || undefined} data-source-notice>
      <p><strong>{t("These results aren't complete.", "هذه النتائج غير كاملة.")}</strong></p>
      {notes.map((note) => <p key={note[0]}>{t(...note)}</p>)}
    </div>
  );
}
