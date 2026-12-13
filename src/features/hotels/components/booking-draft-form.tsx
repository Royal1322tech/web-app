import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { CustomerPicker, validateCustomerChoice, type CustomerChoice, type CustomerErrors } from "@/features/customers/customer-picker";
import { newCustomerBody } from "@/features/customers/b2b-customers";
import { Icon } from "@/components/ui/icon";
import { ApiError } from "@/lib/api/client";
import { useLocale } from "@/features/localization/locale-provider";
import { b2bSession, useB2BSession } from "@/features/auth/b2b-session";
import { BookingConfirmPanel } from "@/features/bookings/live/booking-confirm-panel";
import { BankTransferPanel } from "@/features/finance/bank-transfer-panel";
import { useBankAccounts } from "@/features/finance/use-bank-accounts";
import { SpecialRequestsField } from "@/features/bookings/special-requests-field";
import { combineSpecialRequests, emptySpecialRequests, type SpecialRequestsValue } from "@/features/bookings/special-request-presets";
import type { ConfirmationView } from "@/features/bookings/live/b2b-booking-confirm";
import { formatMoney } from "@/lib/money";
import { formatCalendarDate } from "@/lib/format-date";
import { paymentMethods } from "@/features/demo/payment-methods";
import {
  GUEST_NAME_MAX,
  SPECIAL_REQUESTS_MAX,
  specialRequestsLength,
  classifyDraftError,
  createBookingDraft,
  guestSlots,
  isContactPhone,
  isEmail,
  isGuestName,
  isRetryableDraftFailure,
  newIdempotencyKey,
  type Gender,
  type DraftCreated,
  type DraftCustomer,
  type DraftFailure,
  type DraftGuest,
} from "../api/b2b-booking-draft";
import type { RoomsRequest } from "../api/b2b-hotel-rooms";
import styles from "./hotel-rooms-page.module.css";

/** Wall-clock time for event handlers (kept out of render). */
const clock = () => Date.now();

type Names = Record<string, { first: string; last: string; gender?: Gender }>;
type FieldErrors = Record<string, { first?: string; last?: string }>;
type ContactErrors = { email?: string; phone?: string };
type Text = [string, string];
/** The five booking steps: 1 Summary, 2 Guest details, 3 Cancellation policy, 4 Payment details, 5 Result. */
export type BookingStage = 1 | 2 | 3 | 4 | 5;

const MESSAGES: Record<Exclude<DraftFailure, "validation" | "signed_out">, Text> = {
  forbidden: ["Your account can't create booking drafts.", "لا يمكن لحسابك إنشاء مسودات حجز."],
  customer_missing: ["This customer wasn't found in your company. Choose another customer.", "لم يُعثر على هذا العميل في شركتك. اختر عميلًا آخر."],
  conflict: ["This room can't be drafted anymore. Choose another room or refresh the rates.", "لم يعد من الممكن إنشاء مسودة لهذه الغرفة. اختر غرفة أخرى أو حدّث الأسعار."],
  expired: ["This price check has expired. Refresh the rates and choose the room again.", "انتهت صلاحية التحقق من السعر. حدّث الأسعار واختر الغرفة مرة أخرى."],
  rate_limited: ["Too many requests. Please wait a few minutes before trying again.", "طلبات كثيرة. يرجى الانتظار بضع دقائق قبل المحاولة مرة أخرى."],
  network: ["We couldn't reach the server, so no draft was created. Check your connection and try again.", "تعذر الوصول إلى الخادم، لذلك لم تُنشأ أي مسودة. تحقق من اتصالك وحاول مرة أخرى."],
  timeout: ["The server took too long, so the draft may not have been created. Try again: the same request won't create a second draft.", "استغرق الخادم وقتًا طويلًا، لذلك ربما لم تُنشأ المسودة. حاول مرة أخرى: لن يُنشئ الطلب نفسه مسودة ثانية."],
  unavailable: ["Booking drafts can't be created right now. Please try again later.", "لا يمكن إنشاء مسودات الحجز حاليًا. يرجى المحاولة لاحقًا."],
  unexpected: ["The booking draft couldn't be created. Please try again later.", "تعذر إنشاء مسودة الحجز. يرجى المحاولة لاحقًا."],
};

/**
 * Guest details (step 2) and POST /b2b/bookings/draft (step 4) for a confirmed price review. One lead
 * adult is required. Stays mounted across the steps, so what was entered is kept; moving between steps
 * never sends anything: the draft is created only by "Create booking draft". The Idempotency-Key is
 * reused only when the exact same submission is retried, and replaced as soon as anything in it
 * changes. A draft is never presented as a reservation or payment.
 */
/*
 * The guest details being entered, kept in memory only (never storage) for one stay of one user, so a
 * language change (which re-asks the supplier and re-checks the price) doesn't lose them. Cleared
 * once a draft is created and whenever the session ends.
 */
interface DraftMemo { contact: { email: string; phone: string } | null; customer: CustomerChoice; names: Names; lead: string; requests: SpecialRequestsValue }
let remembered: { scope: string; value: DraftMemo } | null = null;
b2bSession.subscribe(() => { if (b2bSession.getSnapshot().status !== "active") remembered = null; });

export function BookingDraftForm({ reviewToken, occupancy, nationality, expiresAt, expired, onRefresh, stage, onStage, onCreated, onConfirmView, prices, stay }: {
  reviewToken: string;
  occupancy: RoomsRequest["guests"];
  /** The stay's nationality (search residency), sent as each guest's nationality_code. */
  nationality: string;
  /** When the prebook expires; drafts and confirmations must happen before then. */
  expiresAt: number;
  expired: boolean;
  onRefresh: () => void;
  /** The booking step on screen; this renders guest details (2), payment details (4) and the outcome (4–5). */
  stage: BookingStage;
  onStage: (stage: BookingStage) => void;
  onCreated: () => void;
  onConfirmView: (view: ConfirmationView) => void;
  /** The confirmed prices from the price check, exactly as sent (null when not provided). */
  prices: { customer: string; agency: string | null; currency: string };
  /** Display only, for the payment step's booking review; no business logic depends on it. */
  stay?: { roomName: string | null; checkin: string; checkout: string; cancellation?: string };
}) {
  const { t, locale } = useLocale();
  const b2b = useB2BSession();
  const identity = b2b.status === "active" ? b2b.identity : null;
  // What was entered survives the room re-selection a language change causes (the supplier is asked
  // again in that language, so the price check is redone); see `remembered` below.
  const [scope] = useState(() => `${identity?.user.id ?? ""}|${window.location.pathname}${window.location.search}`);
  const [restored] = useState(() => (remembered?.scope === scope ? remembered.value : null));
  const [contact, setContact] = useState<{ email: string; phone: string } | null>(restored?.contact ?? null);
  const contactValue = contact ?? { email: identity?.user.email ?? "", phone: (identity?.user as { phone?: string | null } | undefined)?.phone ?? "" };
  const [contactErrors, setContactErrors] = useState<ContactErrors>({});
  // Optional presets and own text, combined in English preset labels only when sent.
  const [requests, setRequests] = useState<SpecialRequestsValue>(restored?.requests ?? emptySpecialRequests);
  const [requestsErrors, setRequestsErrors] = useState<string[]>([]);
  const slots = guestSlots(occupancy);
  const adults = slots.filter((slot) => slot.type === "adult");
  const [names, setNames] = useState<Names>(restored?.names ?? {});
  const [lead, setLead] = useState(restored && adults.some((slot) => slot.key === restored.lead) ? restored.lead : adults[0]?.key ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<{ kind: DraftFailure; text: string; retryAfter?: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<DraftCreated | null>(null);
  // The test bank transfer: chosen before the draft, with the account to pay into.
  const [method, setMethod] = useState<"wallet" | "bank">("wallet");
  const [accountId, setAccountId] = useState<number | null>(null);
  const [transferAccount, setTransferAccount] = useState<number | null>(null);
  const [transferHold, setTransferHold] = useState(true);
  const bankAccounts = useBankAccounts(method === "bank" && stage === 4 && !created, locale === "ar" ? "ar" : "en");
  const bankUnavailable = bankAccounts.state.status === "unavailable";
  const bank = method === "bank" && !bankUnavailable;
  const accounts = bankAccounts.state.status === "ready" ? bankAccounts.state.accounts : [];
  const account = accounts.find((item) => item.id === accountId) ?? (accounts.length === 1 ? accounts[0] : undefined);
  const [customer, setCustomer] = useState<CustomerChoice>(restored?.customer ?? { mode: "existing", customer: null });
  useEffect(() => {
    remembered = created ? null : { scope, value: { contact, customer, names, lead, requests } };
  }, [scope, created, contact, customer, names, lead, requests]);
  const [customerErrors, setCustomerErrors] = useState<CustomerErrors>({});
  const [now, setNow] = useState(clock);
  const pending = useRef(false);
  const submitted = useRef<{ payload: string; key: string } | null>(null);
  const formId = useId();
  const successRef = useRef<HTMLHeadingElement>(null);
  const paymentRef = useRef<HTMLHeadingElement>(null);
  // A field to focus once the guest details are back on screen (after a check from the payment step).
  const pendingFocus = useRef<(() => HTMLElement | null) | null>(null);

  const waitUntil = failure?.kind === "rate_limited" && failure.retryAfter ? failure.retryAfter : 0;
  const wait = Math.max(0, Math.ceil((waitUntil - now) / 1000));
  useEffect(() => {
    if (!wait) return;
    const timer = setInterval(() => setNow(clock()), 1000);
    return () => clearInterval(timer);
  }, [wait]);
  useEffect(() => { if (created) successRef.current?.focus(); }, [created]);
  useEffect(() => {
    if (stage === 2 && pendingFocus.current) { pendingFocus.current()?.focus(); pendingFocus.current = null; }
    if (stage === 4 && !created) paymentRef.current?.focus();
  }, [stage, created]);

  if (created) {
    const reference = <p className={styles.draftReference}>{t("Booking number", "رقم الحجز")}: <bdi dir="ltr">{created.booking_no}</bdi>{created.order_no && <> · {t("Order", "الطلب")}: <bdi dir="ltr">{created.order_no}</bdi></>}</p>;
    const viewBooking = <Link className="button button--outline" to={`/bookings/${encodeURIComponent(created.booking_id)}`}>{t("View booking", "عرض الحجز")}</Link>;
    const result = stage === 5;
    return (
      <div className={styles.draftDoneGroup} data-booking-step={result ? "result" : "payment"}>
        <p className={styles.stepEyebrow}>{result ? t("05 · RESULT", "٠٥ · النتيجة") : t("04 · PAYMENT DETAILS", "٠٤ · بيانات الدفع")}</p>
        {/* Result: the backend's status (below) is the outcome; the draft notice would contradict it. */}
        <section className={styles.draftDone} data-draft-state="created" aria-labelledby={`${formId}-done`} hidden={result}>
          {/* Compact: the confirmation panel below states that nothing is confirmed or charged yet. */}
          <span className={styles.draftDoneIcon} aria-hidden="true"><Icon name="check" /></span>
          <div className={styles.draftDoneText}>
            <h3 id={`${formId}-done`} ref={successRef} tabIndex={-1}>{t("Booking Draft Created", "تم إنشاء مسودة الحجز")}</h3>
            {reference}
          </div>
          {viewBooking}
        </section>
        {transferAccount !== null && (
          <BankTransferPanel
            bookingId={created.booking_id}
            amount={created.agency_purchase_price}
            customerTotal={created.customer_total}
            currency={created.currency}
            bankAccountId={transferAccount}
            onRefreshRates={onRefresh}
            onHold={setTransferHold}
          />
        )}
        {created.next_step === "confirm" && (transferAccount === null || !transferHold) && (
          <BookingConfirmPanel
            bookingId={created.booking_id}
            agencyPurchasePrice={created.agency_purchase_price}
            customerTotal={created.customer_total}
            currency={created.currency}
            initial={null}
            expiresAt={expiresAt}
            onRefreshRates={onRefresh}
            onViewChange={onConfirmView}
          />
        )}
        {result && (
          <section className={styles.stepCard} data-booking-reference>
            {reference}
            <div className={styles.actions}>{viewBooking}</div>
          </section>
        )}
      </div>
    );
  }
  // The parent shows the expiry and a refresh; a form for an expired price check would only fail.
  if (expired) return null;

  const label = (slot: (typeof slots)[number]) => slot.type === "adult"
    ? t(`Adult ${slot.number}`, `بالغ ${slot.number}`)
    : t(`Child ${slot.number}`, `طفل ${slot.number}`);
  const set = (key: string, part: "first" | "last", value: string) => {
    setNames((current) => ({ ...current, [key]: { ...current[key], first: current[key]?.first ?? "", last: current[key]?.last ?? "", [part]: value } }));
    if (errors[key]?.[part]) setErrors((current) => ({ ...current, [key]: { ...current[key], [part]: undefined } }));
  };
  const setGender = (key: string, gender: Gender | "") => setNames((current) => ({ ...current, [key]: { first: current[key]?.first ?? "", last: current[key]?.last ?? "", gender: gender || undefined } }));
  const nationalityCode = /^[a-z]{2}$/i.test(nationality) ? nationality.toUpperCase() : undefined;

  /** Checks every field locally (nothing is sent). Returns the draft body, or null after showing the errors. */
  function validate(focus: (target: () => HTMLElement | null) => void) {
    const found: FieldErrors = {};
    const guests: DraftGuest[] = slots.map((slot) => {
      const first = (names[slot.key]?.first ?? "").trim();
      const last = (names[slot.key]?.last ?? "").trim();
      const issue: { first?: string; last?: string } = {};
      const nameIssue = (value: string, missing: string) => !value ? missing
        : value.length > GUEST_NAME_MAX ? t(`Use ${GUEST_NAME_MAX} characters or fewer.`, `استخدم ${GUEST_NAME_MAX} حرفًا أو أقل.`)
        : !isGuestName(value) ? t("Use letters, spaces and . ' - only.", "استخدم الحروف والمسافات و . ' - فقط.") : undefined;
      issue.first = nameIssue(first, t("Enter the first name.", "أدخل الاسم الأول."));
      issue.last = nameIssue(last, t("Enter the last name.", "أدخل اسم العائلة."));
      if (issue.first || issue.last) found[slot.key] = issue;
      const gender = names[slot.key]?.gender;
      return {
        first_name: first,
        last_name: last,
        guest_type: slot.type,
        room_index: slot.room - 1,
        is_lead: slot.key === lead,
        ...(slot.type === "child" && slot.age !== undefined ? { age: slot.age } : {}),
        ...(gender ? { gender } : {}),
        ...(nationalityCode ? { nationality_code: nationalityCode } : {}),
      };
    });
    const email = contactValue.email.trim(), phone = contactValue.phone.trim();
    const foundContact: ContactErrors = {
      email: !email ? t("Enter the agency contact email.", "أدخل بريد التواصل للوكالة.") : !isEmail(email) ? t("Enter a valid email address.", "أدخل بريدًا إلكترونيًا صحيحًا.") : undefined,
      phone: !phone ? t("Enter the agency contact phone.", "أدخل هاتف التواصل للوكالة.") : !isContactPhone(phone) ? t("Use 5–35 digits, spaces, + ( ) or -.", "استخدم من 5 إلى 35 رقمًا أو مسافة أو + ( ) -.") : undefined,
    };
    setContactErrors(foundContact);
    const requestsText = combineSpecialRequests(requests);
    const foundRequests = requestsText && specialRequestsLength(requestsText) > SPECIAL_REQUESTS_MAX ? t(`Use ${SPECIAL_REQUESTS_MAX} characters or fewer.`, `استخدم ${SPECIAL_REQUESTS_MAX} حرفًا أو أقل.`) : undefined;
    setRequestsErrors(foundRequests ? [foundRequests] : []);
    const foundCustomer = validateCustomerChoice(customer, t);
    setErrors(found);
    setCustomerErrors(foundCustomer);
    setFailure(null);
    if (Object.keys(foundCustomer).length) {
      focus(() => document.querySelector<HTMLElement>("[data-customer-picker] input"));
      return null;
    }
    if (foundContact.email || foundContact.phone) {
      focus(() => document.getElementById(`${formId}-contact-${foundContact.email ? "email" : "phone"}`));
      return null;
    }
    if (Object.keys(found).length) {
      focus(() => document.getElementById(`${formId}-${Object.keys(found)[0]}-${found[Object.keys(found)[0]].first ? "first" : "last"}`));
      return null;
    }
    if (foundRequests) {
      focus(() => document.getElementById(`${formId}-requests`));
      return null;
    }
    const draftCustomer: DraftCustomer = customer.mode === "existing"
      ? { customer_id: customer.customer!.id }
      : { customer: newCustomerBody(customer) };
    return { guests, draftCustomer, draftContact: { contact_email: email, contact_phone: phone }, specialRequests: requestsText };
  }

  /** Step 2: "Continue" checks the details locally and moves on; nothing is sent. */
  function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (validate((target) => target()?.focus())) onStage(3);
  }

  /** From another step, a field to fix: show the guest details, then focus it. */
  const backToGuests = (target: () => HTMLElement | null) => { pendingFocus.current = target; onStage(2); };

  /** Step 4: "Create booking draft", the only action here that sends anything (a draft; nothing is charged). */
  async function createDraft() {
    if (pending.current || wait > 0 || (bank && !account)) return;
    const body = validate(backToGuests);
    if (!body) return;
    const { guests, draftCustomer, draftContact, specialRequests } = body;
    const token = b2bSession.token();
    if (!token) return;
    // Same submission (unchanged after a failure that's safe to retry): same key. Anything else: new key.
    const payload = JSON.stringify([reviewToken, guests, draftCustomer, draftContact, specialRequests]);
    const key = submitted.current?.payload === payload ? submitted.current.key : newIdempotencyKey();
    submitted.current = { payload, key };
    pending.current = true;
    setBusy(true);
    try {
      setTransferAccount(bank ? account!.id : null);
      setCreated(await createBookingDraft(reviewToken, guests, draftCustomer, draftContact, specialRequests, key, { token, locale: locale === "ar" ? "ar" : "en" }));
      onCreated();
    } catch (error) {
      const kind = classifyDraftError(error);
      // A failure that can't succeed on retry: the next attempt, even unchanged, gets a new key.
      if (!isRetryableDraftFailure(kind)) submitted.current = null;
      if (kind === "validation") {
        const fields = error instanceof ApiError ? error.fieldErrors : {};
        const mapped: FieldErrors = {};
        for (const field of Object.keys(fields)) {
          const match = /^guests\.(\d+)\.(first_name|last_name)$/.exec(field);
          const slot = match ? slots[Number(match[1])] : undefined;
          if (slot) mapped[slot.key] = { ...mapped[slot.key], [match![2] === "first_name" ? "first" : "last"]: t("Check this name.", "تحقق من هذا الاسم.") };
        }
        const customerFields: CustomerErrors = {};
        for (const field of Object.keys(fields)) {
          if (field === "customer_id" || field === "customer") customerFields.customer = t("Choose a customer or enter a new one.", "اختر عميلًا أو أدخل عميلًا جديدًا.");
          if (field === "customer.first_name") customerFields.first_name = t("Check this name.", "تحقق من هذا الاسم.");
          if (field === "customer.last_name") customerFields.last_name = t("Check this name.", "تحقق من هذا الاسم.");
          if (field === "customer.email" || field === "customer.phone") customerFields.contact = t("Check the email or phone.", "تحقق من البريد أو الهاتف.");
        }
        setContactErrors({
          email: fields.contact_email ? t("Check the contact email.", "تحقق من بريد التواصل.") : undefined,
          phone: fields.contact_phone ? t("Check the contact phone.", "تحقق من هاتف التواصل.") : undefined,
        });
        setCustomerErrors(customerFields);
        // Every message the API sent for this field, otherwise a general one; presets and text are kept.
        const requestsMessages = [...new Set((fields.special_requests ?? []).filter((message): message is string => typeof message === "string" && message.trim().length > 0))];
        setRequestsErrors(fields.special_requests ? (requestsMessages.length ? requestsMessages : [t(`Check the special requests (${SPECIAL_REQUESTS_MAX} characters or fewer).`, `تحقق من الطلبات الخاصة (${SPECIAL_REQUESTS_MAX} حرفًا أو أقل).`)]) : []);
        setErrors(mapped);
        setFailure({ kind, text: t("Check the details: contact email and phone, a first and last name for every guest as on the passport, and exactly one lead guest.", "تحقق من البيانات: بريد وهاتف التواصل، واسم أول واسم عائلة لكل ضيف كما في جواز السفر، وضيف رئيسي واحد فقط.") });
        // The fields to fix are in the guest details.
        backToGuests(() => document.querySelector<HTMLElement>(`[data-draft-state=form] [aria-invalid=true]`) ?? document.getElementById(`${formId}-title`));
      } else if (kind !== "signed_out") {
        const retryAfter = kind === "rate_limited" && error instanceof ApiError && error.retryAfterSeconds ? clock() + error.retryAfterSeconds * 1000 : undefined;
        setNow(clock());
        setFailure({ kind, text: t(...MESSAGES[kind]), retryAfter });
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const leadName = [names[lead]?.first, names[lead]?.last].filter(Boolean).join(" ");
  const reviewRequests = combineSpecialRequests(requests);
  const rooms = [...new Set(slots.map((slot) => slot.room))];
  const failureNote = (
    <div role="alert">
      {failure && (
        <p className={styles.draftError} data-draft-failure={failure.kind}>
          {failure.text}
          {wait > 0 && <> {t("You can try again in", "يمكنك المحاولة مرة أخرى بعد")} <bdi dir="ltr">{Math.floor(wait / 60)}:{String(wait % 60).padStart(2, "0")}</bdi></>}
        </p>
      )}
    </div>
  );
  // A visible marker only; each field's own validation says what's missing.
  const required = <span className={styles.requiredMark} aria-hidden="true"> *</span>;
  const refreshInstead = failure?.kind === "expired" || failure?.kind === "conflict";
  const money = (amount: string) => <bdi dir="ltr">{formatMoney(amount, prices.currency)}</bdi>;
  return (
    <>
    {/* Kept mounted (hidden) on the other steps, so the details and the customer list stay as entered. */}
    <form className={styles.draftForm} noValidate onSubmit={next} aria-busy={busy} aria-labelledby={`${formId}-title`} data-draft-state="form" data-booking-step="guests" hidden={stage !== 2}>
      <p className={styles.stepEyebrow}>{t("02 · GUEST DETAILS", "٠٢ · بيانات الضيوف")}</p>
      <h3 id={`${formId}-title`} tabIndex={-1} data-step-heading={stage === 2 || undefined}>{t("Who’s travelling?", "من المسافر؟")}</h3>
      <p className={styles.note}>{t("Enter every guest's name as on their passport, and choose the lead guest. Nothing is sent until you create the booking draft in Payment Details.", "أدخل اسم كل ضيف كما في جواز سفره، واختر الضيف الرئيسي. لا يُرسل أي شيء حتى تنشئ مسودة الحجز في بيانات الدفع.")}</p>
      <CustomerPicker value={customer} onChange={(next) => { setCustomer(next); setCustomerErrors({}); }} errors={customerErrors} disabled={busy} />
      <fieldset className={styles.draftRoom} disabled={busy} data-draft-contact>
        <legend>{t("Guest & contact information", "معلومات الضيف والتواصل")}</legend>
        <div className={styles.contactRow}>
          {(["email", "phone"] as const).map((field) => (
            <label key={field} className={styles.guestField}>
              <span>{field === "email" ? t("Contact email", "بريد التواصل") : t("Contact phone", "هاتف التواصل")}{required}</span>
              <input
                id={`${formId}-contact-${field}`}
                className="input"
                type={field === "email" ? "email" : "tel"}
                dir="ltr"
                autoComplete={field === "email" ? "email" : "tel"}
                maxLength={field === "email" ? 254 : 35}
                value={contactValue[field]}
                aria-invalid={!!contactErrors[field]}
                aria-describedby={contactErrors[field] ? `${formId}-contact-${field}-error` : undefined}
                onChange={(event) => { setContact({ ...contactValue, [field]: event.target.value }); setContactErrors((current) => ({ ...current, [field]: undefined })); }}
              />
              {contactErrors[field] && <span id={`${formId}-contact-${field}-error`} className="field-error" role="alert">{contactErrors[field]}</span>}
            </label>
          ))}
        </div>
      </fieldset>
      {rooms.map((room) => (
        <fieldset key={room} className={styles.draftRoom} disabled={busy}>
          <legend>{rooms.length > 1 ? t(`Room ${room} guests`, `ضيوف الغرفة ${room}`) : t("Guests", "الضيوف")}</legend>
          {slots.filter((slot) => slot.room === room).map((slot) => (
            <div key={slot.key} className={styles.guestRow} data-guest={slot.key} data-guest-type={slot.type} data-lead={lead === slot.key || undefined}>
              <div className={styles.guestHead}>
                <p className={styles.guestLabel}>
                  <span className={styles.guestBadge} data-type={slot.type}>{slot.type === "adult" ? t("Adult", "بالغ") : t("Child", "طفل")}</span>
                  <span>{label(slot)}{slot.type === "child" && slot.age !== undefined && <> · {t(`Age ${slot.age}`, `العمر ${slot.age}`)}</>}</span>
                </p>
                {slot.type === "adult" && (
                  <label className={styles.leadChoice}>
                    <input type="radio" name={`${formId}-lead`} checked={lead === slot.key} onChange={() => setLead(slot.key)} />
                    {lead === slot.key && <Icon name="check" aria-hidden="true" />}
                    <span>{t("Lead guest", "الضيف الرئيسي")}</span>
                  </label>
                )}
              </div>
              <div className={styles.guestFields}>
                <label className={styles.guestField}>
                  <span>{t("First name", "الاسم الأول")}{required}</span>
                  <input id={`${formId}-${slot.key}-first`} className="input" autoComplete="off" maxLength={GUEST_NAME_MAX} value={names[slot.key]?.first ?? ""} aria-invalid={!!errors[slot.key]?.first} aria-describedby={errors[slot.key]?.first ? `${formId}-${slot.key}-first-error` : undefined} onChange={(event) => set(slot.key, "first", event.target.value)} />
                  {errors[slot.key]?.first && <span id={`${formId}-${slot.key}-first-error`} className="field-error" role="alert">{errors[slot.key]!.first}</span>}
                </label>
                <label className={styles.guestField}>
                  <span>{t("Last name", "اسم العائلة")}{required}</span>
                  <input id={`${formId}-${slot.key}-last`} className="input" autoComplete="off" maxLength={GUEST_NAME_MAX} value={names[slot.key]?.last ?? ""} aria-invalid={!!errors[slot.key]?.last} aria-describedby={errors[slot.key]?.last ? `${formId}-${slot.key}-last-error` : undefined} onChange={(event) => set(slot.key, "last", event.target.value)} />
                  {errors[slot.key]?.last && <span id={`${formId}-${slot.key}-last-error`} className="field-error" role="alert">{errors[slot.key]!.last}</span>}
                </label>
                <label className={styles.guestField}>
                  <span>{t("Gender (optional)", "النوع (اختياري)")}</span>
                  <select className="input" value={names[slot.key]?.gender ?? ""} onChange={(event) => setGender(slot.key, event.target.value as Gender | "")}>
                    <option value="">{t("Not specified", "غير محدد")}</option>
                    <option value="female">{t("Female", "أنثى")}</option>
                    <option value="male">{t("Male", "ذكر")}</option>
                    <option value="unknown">{t("Prefer not to say", "أفضّل عدم الذكر")}</option>
                  </select>
                </label>
              </div>
            </div>
          ))}
        </fieldset>
      ))}
      {/* Sent with the draft as special_requests (optional, up to 256 characters in all). */}
      <SpecialRequestsField value={requests} onChange={(next) => { setRequests(next); setRequestsErrors([]); }} errors={requestsErrors} disabled={busy} textareaId={`${formId}-requests`} />
      <p className={styles.requiredNote}><span aria-hidden="true">*</span> {t("Required", "مطلوب")}</p>
      {/* One live message at a time: here on the guest details, otherwise on the payment step. */}
      {stage === 2 && failureNote}
      <div className={styles.stepActions}>
        <button type="button" className="button button--outline" onClick={() => onStage(1)}>{t("Back to summary", "العودة إلى الملخص")}</button>
        <button type="submit" className="button button--primary" disabled={busy}>{t("Continue to cancellation policy", "المتابعة إلى سياسة الإلغاء")}</button>
      </div>
    </form>
    {stage === 4 && (
      <section className={styles.stepCard} data-booking-step="payment" aria-labelledby={`${formId}-payment`} aria-busy={busy}>
        <p className={styles.stepEyebrow}>{t("04 · PAYMENT DETAILS", "٠٤ · بيانات الدفع")}</p>
        <h3 id={`${formId}-payment`} ref={paymentRef} tabIndex={-1} data-step-heading>{t("Review your booking", "راجع حجزك")}</h3>
        <dl className={styles.reviewDetails}>
          {stay?.roomName && <div><dt>{t("Room", "الغرفة")}</dt><dd><bdi>{stay.roomName}</bdi></dd></div>}
          {stay && <div><dt>{t("Dates", "التواريخ")}</dt><dd><bdi dir="ltr">{formatCalendarDate(stay.checkin, locale)} – {formatCalendarDate(stay.checkout, locale)}</bdi></dd></div>}
          {stay?.cancellation && <div data-payment-policy><dt>{t("Cancellation terms", "شروط الإلغاء")}</dt><dd><bdi>{stay.cancellation}</bdi></dd></div>}
          <div><dt>{t("Lead guest", "الضيف الرئيسي")}</dt><dd>{leadName ? <bdi>{leadName}</bdi> : t("Not entered yet", "لم يُدخل بعد")}</dd></div>
          {reviewRequests && <div data-review-requests className={styles.reviewWide}><dt>{t("Special requests", "طلبات خاصة")}</dt><dd className={styles.reviewText} dir="auto">{reviewRequests}</dd></div>}
          <div><dt>{t("Contact", "التواصل")}</dt><dd><bdi dir="ltr">{[contactValue.email, contactValue.phone].filter(Boolean).join(" · ") || t("Not entered yet", "لم يُدخل بعد")}</bdi></dd></div>
        </dl>
        <p className={styles.stepEyebrow}>{t("PAYMENT METHOD", "طريقة الدفع")}</p>
        {/* The original method cards. Agency Credit (the company wallet, charged at confirmation) and the
            test bank transfer work with the API; the others are shown as not available yet. */}
        <fieldset className={styles.paymentMethods}>
          <legend>{t("Available methods", "الطرق المتاحة")}</legend>
          {paymentMethods.map((method) => {
            const supported = method.id === "agency_credit";
            return (
              <label key={method.id} className={styles.paymentMethod} data-payment-method={supported ? "wallet" : method.id} data-supported={(supported && !bank) || undefined} aria-disabled={!supported || undefined}>
                <input type="radio" name={`${formId}-payment-method`} value={method.id} checked={supported && !bank} disabled={!supported || busy} onChange={() => setMethod("wallet")} />
                <Icon name={method.icon} aria-hidden="true" />
                <span>
                  <strong>{t(method.label.en, method.label.ar)}{supported && <> · {t("Company wallet", "محفظة الشركة")}</>}</strong>
                  <small>{supported
                    ? t("Your company wallet is debited only when you confirm the booking.", "يُخصم المبلغ من محفظة شركتك عند تأكيد الحجز فقط.")
                    : t(method.description.en, method.description.ar)}</small>
                  {!supported && <em className={styles.paymentSoon}>{t("Not available yet", "غير متاحة بعد")}</em>}
                </span>
                {supported && !bank && <Icon name="check" aria-hidden="true" className={styles.paymentCheck} />}
              </label>
            );
          })}
          <label className={styles.paymentMethod} data-payment-method="bank-test" data-supported={bank || undefined} aria-disabled={bankUnavailable || prices.currency !== "USD" || undefined}>
            <input type="radio" name={`${formId}-payment-method`} value="bank-test" checked={bank} disabled={bankUnavailable || prices.currency !== "USD" || busy} onChange={() => setMethod("bank")} />
            <Icon name="building" aria-hidden="true" />
            <span>
              <strong>{t("Bank Transfer — Test", "تحويل بنكي — تجريبي")}</strong>
              <small>{t("Test only: no real money. Royal Admin reviews the receipt.", "للتجربة فقط: بدون أموال حقيقية. تراجع إدارة رويال الإيصال.")}</small>
            </span>
            {bank && <Icon name="check" aria-hidden="true" className={styles.paymentCheck} />}
          </label>
        </fieldset>
        {bankUnavailable && <p className={styles.note} role="status" data-bank-unavailable>{t("Test bank transfer is currently unavailable", "التحويل البنكي التجريبي غير متاح حاليًا")}</p>}
        {bank && bankAccounts.state.status === "loading" && <p className={styles.note} role="status">{t("Loading bank accounts…", "جارٍ تحميل الحسابات البنكية…")}</p>}
        {bank && bankAccounts.state.status === "error" && (
          <div className={styles.stepActions} role="alert">
            <p className={styles.draftError}>{t("The bank accounts couldn't be loaded.", "تعذر تحميل الحسابات البنكية.")}</p>
            <button type="button" className="button button--outline" onClick={bankAccounts.retry}>{t("Try again", "حاول مرة أخرى")}</button>
          </div>
        )}
        {bank && accounts.length > 0 && (
          <fieldset className={styles.paymentMethods} data-bank-accounts>
            <legend>{t("Pay into", "التحويل إلى")}</legend>
            {accounts.map((item) => (
              <label key={item.id} className={styles.paymentMethod} data-supported={account?.id === item.id || undefined}>
                <input type="radio" name={`${formId}-bank-account`} value={item.id} checked={account?.id === item.id} disabled={busy} onChange={() => setAccountId(item.id)} />
                <Icon name="building" aria-hidden="true" />
                <span><strong><bdi>{item.bank_name}</bdi></strong><small><bdi>{item.account_name}</bdi></small></span>
                {account?.id === item.id && <Icon name="check" aria-hidden="true" className={styles.paymentCheck} />}
              </label>
            ))}
          </fieldset>
        )}
        <p className={styles.note} data-payment-unavailable>{t("InstaPay, Fawry and card payments aren't connected for online bookings yet.", "إنستا باي وفوري والدفع بالبطاقة غير مربوطة بالحجز عبر الإنترنت بعد.")}</p>
        <dl className={styles.paymentPrices}>
          <div data-price="customer-preview"><dt>{t("Customer selling price", "سعر البيع للعميل")}</dt><dd>{money(prices.customer)}</dd></div>
        </dl>
        {prices.currency !== "USD" && <p className={styles.note} data-confirm-blocked="currency">{t("Confirmation is available for USD bookings only.", "التأكيد متاح لحجوزات الدولار الأمريكي فقط.")}</p>}
        <ol className={styles.paymentSteps}>
          <li>{t("Create the booking draft: nothing is charged and nothing is reserved.", "أنشئ مسودة الحجز: لا يتم أي خصم ولا يُحجز أي شيء.")}</li>
          <li>{bank
            ? t("Send the test transfer receipt. After Admin approval the booking continues automatically.", "أرسل إيصال التحويل التجريبي. بعد موافقة الإدارة يستمر الحجز تلقائيًا.")
            : t("Confirm the booking. Your wallet is charged only then.", "أكّد الحجز. لا تُخصم محفظتك إلا عندها.")}</li>
        </ol>
        {failureNote}
        <div className={styles.stepActions}>
          <button type="button" className="button button--outline" disabled={busy} onClick={() => onStage(3)}>{t("Back", "رجوع")}</button>
          {refreshInstead
            ? <button type="button" className="button button--primary" onClick={onRefresh}>{t("Refresh rates", "تحديث الأسعار")}</button>
            : <button type="button" className="button button--primary" disabled={busy || wait > 0 || (bank && !account)} onClick={() => void createDraft()}>{busy ? t("Creating draft…", "جارٍ إنشاء المسودة…") : bank ? t("Create draft and transfer request", "إنشاء المسودة وطلب التحويل") : t("Create booking draft", "إنشاء مسودة حجز")}</button>}
        </div>
      </section>
    )}
    </>
  );
}
