import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { useLocalToday } from "@/lib/stay-dates";
import { normalizeDays, type AlternativeDatesSource, type AlternativeDay } from "../lib/alternative-dates";
import { AlternativeDatesChart, type ChartState } from "./alternative-dates-chart";
import styles from "./alternative-dates-section.module.css";

/*
 * "Alternative dates — Check prices on nearby dates": collapsed by default. Nothing is requested until
 * the section is opened, once per stay (the parent keys this component by the stay), with one request
 * in flight at a time. It never calls the rooms endpoint per date; the source decides where days come from.
 */
export function AlternativeDatesSection({ source, selectedDate, onSelect }: { source: AlternativeDatesSource; selectedDate: string; onSelect: (date: string) => void }) {
  const { t } = useLocale();
  const today = useLocalToday();
  const [state, setState] = useState<ChartState | null>(null);
  const controller = useRef<AbortController | null>(null);

  const load = useCallback(() => {
    controller.current?.abort();
    const local = new AbortController();
    controller.current = local;
    setState({ status: "loading" });
    source.load(local.signal)
      .then((days: AlternativeDay[]) => { if (!local.signal.aborted) setState({ status: "ready", days: normalizeDays(days, today) }); })
      .catch(() => { if (!local.signal.aborted) setState({ status: "error" }); });
  }, [source, today]);
  useEffect(() => () => controller.current?.abort(), []);

  return (
    <details className={styles.section} data-alternative-dates="chart" onToggle={(event) => { if (event.currentTarget.open && state === null) load(); }}>
      <summary><Icon name="calendar" aria-hidden="true" /><strong>{t("Alternative dates", "تواريخ بديلة")}</strong><span>{t("Check prices on nearby dates", "تحقق من الأسعار في التواريخ القريبة")}</span></summary>
      {state && <AlternativeDatesChart state={state} selectedDate={selectedDate} onSelect={onSelect} onRetry={load} />}
    </details>
  );
}
