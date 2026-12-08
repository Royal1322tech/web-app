import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/ui/icon";
import { SystemState } from "@/components/ui/system-state";
import { b2bSession } from "@/features/auth/b2b-session";
import { Workspace } from "@/features/demo/shared";
import { useLocale } from "@/features/localization/locale-provider";
import {
  classifyNotificationError,
  deleteNotification,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notificationHref,
  type B2BNotification,
  type NotificationFailure,
  type NotificationPage,
} from "./b2b-notifications";
import { notificationsStore, useNotificationsState } from "./notifications-store";
import styles from "./notifications.module.css";

type Filter = "all" | "unread";
type Load = { status: "loading" } | { status: "ready"; data: NotificationPage } | { status: "error"; failure: NotificationFailure };
type Action = "read" | "read-all" | "delete";

const LOAD_ERRORS: Record<NotificationFailure, [string, string]> = {
  signed_out: ["Your session has ended. Sign in again to see your notifications.", "انتهت جلستك. سجّل الدخول مرة أخرى لعرض إشعاراتك."],
  forbidden: ["Your account can't view notifications.", "لا يمكن لحسابك عرض الإشعارات."],
  not_found: ["Notifications aren't available right now.", "الإشعارات غير متاحة حاليًا."],
  rate_limited: ["Too many requests. Wait a moment, then try again.", "طلبات كثيرة. انتظر قليلًا ثم حاول مرة أخرى."],
  network: ["We couldn't reach the server. Check your connection and try again.", "تعذر الوصول إلى الخادم. تحقق من اتصالك وحاول مرة أخرى."],
  unavailable: ["Notifications couldn't be loaded. Please try again.", "تعذر تحميل الإشعارات. يرجى المحاولة مرة أخرى."],
};
const ACTION_ERRORS: Record<Action, [string, string]> = {
  read: ["The notification couldn't be marked as read. Try again.", "تعذر تحديد الإشعار كمقروء. حاول مرة أخرى."],
  "read-all": ["Notifications couldn't be marked as read. Try again.", "تعذر تحديد الإشعارات كمقروءة. حاول مرة أخرى."],
  delete: ["The notification couldn't be deleted. Try again.", "تعذر حذف الإشعار. حاول مرة أخرى."],
};

/** Notifications for real sign-in: GET/PATCH/DELETE /api/v1/b2b/notifications. */
export function LiveNotificationsPage() {
  const { t, locale } = useLocale();
  const { unread, version } = useNotificationsState();
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  // The last finished load and what it was for; a different key means a new load is under way.
  const [result, setResult] = useState<{ key: string; filter: Filter; load: Load } | null>(null);
  const [attempt, setAttempt] = useState(0);
  // One mutation per notification (and one "mark all") at a time.
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const busy = useRef(new Set<string>());
  const [confirming, setConfirming] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const loadKey = `${filter}|${page}|${version}|${attempt}`;
  // While reloading the same filter, the current list stays on screen; otherwise show loading.
  const load: Load = result && (result.key === loadKey || (result.filter === filter && result.load.status === "ready")) ? result.load : { status: "loading" };
  const setLoad = (change: (current: Load) => Load) => setResult((current) => (current ? { ...current, load: change(current.load) } : current));

  useEffect(() => {
    const token = b2bSession.token();
    if (!token) return;
    const controller = new AbortController();
    const key = loadKey;
    // Aborted on any change, so a late reply never replaces a newer one.
    listNotifications(page, filter === "unread", { token, signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        // A page past the end (after deletions elsewhere): show the last one.
        if (!data.items.length && page > data.lastPage) { setPage(data.lastPage); return; }
        setResult({ key, filter, load: { status: "ready", data } });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setResult({ key, filter, load: { status: "error", failure: classifyNotificationError(error) } });
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loadKey covers filter, page, version and retries.
  }, [loadKey]);

  // Each mutation remembers the account that sent it, so a late result never touches another account.
  const run = async (id: string, action: Action, request: (token: string, owner: string | null) => Promise<void>) => {
    const token = b2bSession.token();
    const owner = notificationsStore.owner();
    if (!token || busy.current.has(id)) return;
    busy.current.add(id);
    setPending(new Set(busy.current));
    setActionError(null);
    try {
      await request(token, owner);
    } catch {
      if (notificationsStore.owner() === owner) setActionError(t(...ACTION_ERRORS[action]));
    } finally {
      busy.current.delete(id);
      setPending(new Set(busy.current));
    }
  };

  const updateItems = (change: (items: B2BNotification[]) => B2BNotification[], totalDelta = 0) =>
    setLoad((current) => (current.status === "ready" ? { status: "ready", data: { ...current.data, items: change(current.data.items), total: Math.max(0, current.data.total + totalDelta) } } : current));

  const markRead = (item: B2BNotification) => run(item.id, "read", async (token, owner) => {
    const updated = await markNotificationRead(item.id, { token });
    if (filter === "unread") updateItems((items) => items.filter((entry) => entry.id !== item.id), -1);
    else updateItems((items) => items.map((entry) => (entry.id === item.id ? updated : entry)));
    if (!item.is_read) notificationsStore.adjust(-1, owner);
  });

  const markAll = () => run("*", "read-all", async (token, owner) => {
    const result = await markAllNotificationsRead({ token });
    notificationsStore.setUnread(result.unread, owner);
    if (filter === "unread") setAttempt((value) => value + 1);
    else updateItems((items) => items.map((entry) => ({ ...entry, is_read: true })));
  });

  const remove = (item: B2BNotification) => run(item.id, "delete", async (token, owner) => {
    await deleteNotification(item.id, { token });
    setConfirming(null);
    updateItems((items) => items.filter((entry) => entry.id !== item.id), -1);
    if (!item.is_read) notificationsStore.adjust(-1, owner);
    // Refill the page from the server (or step back when it is now empty).
    setAttempt((value) => value + 1);
  });

  const pick = (next: Filter) => { if (next !== filter) { setFilter(next); setPage(1); setConfirming(null); } };
  const localized = (value: { en: string; ar: string }) => (locale === "ar" ? value.ar || value.en : value.en || value.ar);
  const when = (value: string | null) => {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : { iso: value, text: new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date) };
  };

  return (
    <Workspace title={t("Notifications", "الإشعارات")}>
      <div className={styles.toolbar} data-notifications-toolbar>
        <div className={styles.filters} role="group" aria-label={t("Show notifications", "عرض الإشعارات")}>
          <button type="button" aria-pressed={filter === "all"} onClick={() => pick("all")} data-filter="all">{t("All", "الكل")}</button>
          <button type="button" aria-pressed={filter === "unread"} onClick={() => pick("unread")} data-filter="unread">
            {t("Unread", "غير مقروءة")}{unread != null && unread > 0 && <span className={styles.count}><bdi>{unread > 99 ? "99+" : unread}</bdi></span>}
          </button>
        </div>
        <button type="button" className="button button--outline" onClick={markAll} disabled={!unread || pending.has("*")} aria-busy={pending.has("*") || undefined} data-mark-all>
          <Icon name="check" aria-hidden="true" />{t("Mark all as read", "تحديد الكل كمقروء")}
        </button>
      </div>
      {actionError && <p className={styles.actionError} role="alert" data-notifications-error>{actionError}</p>}

      {load.status === "loading" && (
        <div className={styles.loading} role="status" data-notifications-state="loading">
          <span className="sr-only">{t("Loading notifications…", "جارٍ تحميل الإشعارات…")}</span>
          {[0, 1, 2].map((index) => <span key={index} className={styles.skeleton} aria-hidden="true" />)}
        </div>
      )}
      {load.status === "error" && (
        <div data-notifications-state="error">
          <SystemState title={t("Notifications unavailable", "الإشعارات غير متاحة")} description={t(...LOAD_ERRORS[load.failure])} onRetry={load.failure === "signed_out" || load.failure === "forbidden" ? undefined : () => { setResult(null); setAttempt((value) => value + 1); }} />
        </div>
      )}
      {load.status === "ready" && !load.data.items.length && (
        <div data-notifications-state="empty">
          {filter === "unread"
            ? <SystemState title={t("You’re all caught up", "كل الإشعارات مقروءة")} description={t("There are no unread notifications.", "لا توجد إشعارات غير مقروءة.")} />
            : <SystemState title={t("No notifications yet", "لا توجد إشعارات بعد")} description={t("Booking, wallet and points updates will appear here.", "ستظهر هنا تحديثات الحجوزات والمحفظة والنقاط.")} />}
        </div>
      )}
      {load.status === "ready" && load.data.items.length > 0 && (
        <>
          <ul className={styles.list} aria-label={t("Notifications", "الإشعارات")} data-notifications-list>
            {load.data.items.map((item) => {
              const href = notificationHref(item);
              const title = localized(item.title) || localized(item.body);
              const body = localized(item.title) ? localized(item.body) : "";
              const time = when(item.created_at);
              const working = pending.has(item.id);
              return (
                <li key={item.id} className={styles.item} data-notification={item.id} data-unread={!item.is_read || undefined} aria-busy={working || undefined}>
                  <span className={styles.dot} aria-hidden="true" />
                  <div className={styles.content}>
                    <p className={styles.title} dir="auto">
                      {!item.is_read && <span className="sr-only">{t("Unread: ", "غير مقروء: ")}</span>}
                      {href ? <Link to={href} onClick={() => { if (!item.is_read) void markRead(item); }}>{title}</Link> : title}
                    </p>
                    {body && <p className={styles.body} dir="auto">{body}</p>}
                    {time && <time className={styles.time} dateTime={time.iso}>{time.text}</time>}
                  </div>
                  {confirming === item.id ? (
                    <div className={styles.confirm} role="group" aria-label={t("Delete this notification?", "حذف هذا الإشعار؟")} data-delete-confirm>
                      <span>{t("Delete this notification?", "حذف هذا الإشعار؟")}</span>
                      <button type="button" className="button button--danger" onClick={() => void remove(item)} disabled={working} aria-busy={working || undefined} data-confirm-delete>{t("Delete", "حذف")}</button>
                      <button type="button" className="button button--outline" onClick={() => setConfirming(null)} disabled={working}>{t("Keep", "إبقاء")}</button>
                    </div>
                  ) : (
                    <div className={styles.actions}>
                      {!item.is_read && <button type="button" className={styles.iconButton} onClick={() => void markRead(item)} disabled={working} aria-label={t("Mark as read", "تحديد كمقروء")} title={t("Mark as read", "تحديد كمقروء")} data-mark-read><Icon name="check" /></button>}
                      <button type="button" className={styles.iconButton} onClick={() => { setActionError(null); setConfirming(item.id); }} disabled={working} aria-label={t("Delete notification", "حذف الإشعار")} title={t("Delete notification", "حذف الإشعار")} data-delete><Icon name="trash" /></button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {load.data.lastPage > 1 && (
            <nav className={styles.pager} aria-label={t("Notification pages", "صفحات الإشعارات")} data-notifications-pager>
              <button type="button" className="button button--outline" onClick={() => setPage(page - 1)} disabled={page <= 1}>{t("Previous", "السابق")}</button>
              <span aria-live="polite"><bdi>{t(`Page ${load.data.page} of ${load.data.lastPage}`, `صفحة ${load.data.page} من ${load.data.lastPage}`)}</bdi></span>
              <button type="button" className="button button--outline" onClick={() => setPage(page + 1)} disabled={page >= load.data.lastPage}>{t("Next", "التالي")}</button>
            </nav>
          )}
        </>
      )}
    </Workspace>
  );
}
