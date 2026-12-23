import { Component, type ReactNode } from "react";
import { SystemState } from "@/components/ui/system-state";
import { useLocale } from "@/features/localization/locale-provider";

function Failed({ onRetry }: { onRetry: () => void }) {
  const { t } = useLocale();
  return (
    <div role="alert" data-offline-render-error>
      <SystemState title={t("This page couldn't be shown", "تعذر عرض هذه الصفحة")} description={t("Something in the offer details couldn't be displayed. Your search is kept. Try again, or go back to the search results.", "تعذر عرض جزء من تفاصيل العرض. بحثك محفوظ. حاول مرة أخرى أو ارجع إلى نتائج البحث.")} onRetry={onRetry} />
    </div>
  );
}

/**
 * An unexpected rendering error in an offline page stays inside the page, with a retry, instead of
 * replacing the whole app with the generic "Unable to load this page" screen. The error is still logged.
 */
export class OfflineBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error("Offline page failed to render", error);
  }
  render() {
    return this.state.failed ? <Failed onRetry={() => this.setState({ failed: false })} /> : this.props.children;
  }
}
