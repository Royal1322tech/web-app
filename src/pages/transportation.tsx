import { RentalLanding } from "@/features/car-rental/rental-landing";
import { CatalogShell } from "@/features/hotels/components/catalog-shell";
import { useLocale } from "@/features/localization/locale-provider";
export default function TransportationPage() {
  const { t } = useLocale();
  return (
    <CatalogShell title={t("Transportation", "خدمات النقل")} showPreview={false} bleed hideBreadcrumb>
      <RentalLanding />
    </CatalogShell>
  );
}
