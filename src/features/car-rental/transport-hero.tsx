import type { ReactNode } from "react";
import { Breadcrumb, type BreadcrumbItem } from "@/components/ui/breadcrumb";
import { useLocale } from "@/features/localization/locale-provider";
import styles from "./transport-hero.module.css";

/**
 * The full-width hero shared by the Transportation pages. The picture is never cropped or mirrored: it
 * is height-capped and keeps its ratio beside the text (above it on narrower screens). "showcase" is the
 * 16:9 vehicle photography, whose subject must stay clear of the text fade in both directions.
 */
export function TransportHero({ variant, ratio, media, trail, current, eyebrow, title, titleId, text, children, accentLine, ...rest }: {
  variant: "photo" | "showcase" | "banner";
  /** Width over height of the picture. */
  ratio?: number;
  media: ReactNode;
  trail: readonly BreadcrumbItem[];
  current: string;
  eyebrow?: ReactNode;
  title: ReactNode;
  titleId?: string;
  text?: string;
  children?: ReactNode;
  /** The decorative gold rule beside the text. */
  accentLine?: boolean;
  "data-flow-hero"?: boolean;
  "data-partner-hero"?: boolean;
}) {
  const { t } = useLocale();
  return (
    <div className={`${styles.hero} ${styles[variant]}`} {...rest}>
      <div className={styles.media} style={ratio ? { "--hero-ratio": ratio } as React.CSSProperties : undefined}>{media}</div>
      <div className={`${styles.copy} ${accentLine ? styles.accent : ""}`}>
        <Breadcrumb label={t("Breadcrumb", "مسار التنقل")} homeLabel={t("Home", "الرئيسية")} items={trail} current={current} />
        {eyebrow && <p className={styles.eyebrow}>{eyebrow}</p>}
        <h1 id={titleId}>{title}</h1>
        {text && <p className={styles.text}>{text}</p>}
        {children}
      </div>
    </div>
  );
}
