import { ChauffeurServices } from "@/features/car-rental/chauffeur-services";
import { CatalogShell } from "@/features/hotels/components/catalog-shell";
import { useLocale } from "@/features/localization/locale-provider";
export default function TransportationChauffeurPage() {
  const { t } = useLocale();
  return (
    <CatalogShell title={t("Chauffeur Services", "خدمات النقل بسائق")} showPreview={false} hideBreadcrumb bleed>
      <ChauffeurServices />
    </CatalogShell>
  );
}
