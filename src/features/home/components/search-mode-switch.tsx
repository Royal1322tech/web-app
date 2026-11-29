import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import styles from "../home.module.css";

export type SearchMode = "destination" | "name" | "map";

const LABELS: Record<SearchMode, { en: string; ar: string; icon: "pin" | "building" | "globe" }> = {
  destination: { en: "Search by destination", ar: "البحث بالوجهة", icon: "pin" },
  name: { en: "Hotel name", ar: "اسم الفندق", icon: "building" },
  map: { en: "Map", ar: "الخريطة", icon: "globe" },
};

/** The search modes under the hotel search form. Each mode keeps the form's dates, nationality and guests. */
export function SearchModeSwitch({ modes, value, onChange }: { modes: readonly SearchMode[]; value: SearchMode; onChange: (mode: SearchMode) => void }) {
  const { t } = useLocale();
  return (
    <div className={styles.searchModes} role="group" aria-label={t("Search mode", "طريقة البحث")} data-search-modes>
      {modes.map((mode) => (
        <button key={mode} type="button" aria-pressed={value === mode} data-search-mode={mode} onClick={() => onChange(mode)}>
          <Icon name={LABELS[mode].icon} />
          {t(LABELS[mode].en, LABELS[mode].ar)}
        </button>
      ))}
    </div>
  );
}
