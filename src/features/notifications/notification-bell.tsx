import { Icon } from "@/components/ui/icon";
import { useLocale } from "@/features/localization/locale-provider";
import { useUnreadCount } from "./notifications-store";
import styles from "./notifications.module.css";

/** The bell with the shared unread badge (hidden when there is nothing unread or the count is unknown). */
export function NotificationBell() {
  const unread = useUnreadCount();
  return (
    <span className={styles.bell}>
      <Icon name="bell" />
      {unread != null && unread > 0 && <span className={styles.badge} data-unread-badge aria-hidden="true"><bdi>{unread > 99 ? "99+" : unread}</bdi></span>}
    </span>
  );
}

/** The link's accessible name, including the unread count when there is one. */
export function useNotificationsLabel() {
  const { t } = useLocale();
  const unread = useUnreadCount();
  if (unread == null || unread === 0) return t("Notifications", "الإشعارات");
  return t(`Notifications, ${unread} unread`, `الإشعارات، ${unread} غير مقروءة`);
}
