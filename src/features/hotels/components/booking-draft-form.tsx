import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { CustomerPicker, validateCustomerChoice, type CustomerChoice, type CustomerErrors } from "@/features/customers/customer-picker";
import { newCustomerBody } from "@/features/customers/b2b-customers";
import { Icon } from "@/components/ui/icon";
import { ApiError } from "@/lib/api/client";
import { useLocale } from "@/features/localization/locale-provider";
import { b2bSession, useB2BSession } from "@/features/auth/b2b-session";
import { BankAccountChoice, chosenAccount } from "@/features/finance/bank-account-choice";
import { amountToCents, type TransferStatus } from "@/features/finance/bank-transfer";
import { PaymentMethods, type PaymentMethod } from "@/features/finance/payment-methods";
import { WALLET_PAYMENT_CURRENCY, useWalletBalance, walletChargeCents, walletIsStale, walletReadinessFor } from "@/features/finance/wallet-balance";
import { minorToDecimal, payLaterOption, sameCheckout, type Checkout, type PaymentOption } from "@/features/finance/currency-checkout";
import { writeStaySnapshot } from "@/features/bookings/lib/stay-snapshot";
import type { ConfirmedStay } from "@/features/bookings/live/booking-confirmed-view";
import { WalletBookingResult } from "@/features/bookings/live/wallet-booking-result";
import { BankTransferPanel } from "@/features/finance/bank-transfer-panel";
import { useBankAccounts } from "@/features/finance/use-bank-accounts";
import { SpecialRequestsField } from "@/features/bookings/special-requests-field";
import { combineSpecialRequests, emptySpecialRequests, type SpecialRequestsValue } from "@/features/bookings/special-request-presets";
import type { ConfirmationView } from "@/features/bookings/live/b2b-booking-confirm";
import { formatMoney } from "@/lib/money";
import { formatCalendarDate } from "@/lib/format-date";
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

export function BookingDraftForm({ reviewToken, occupancy, nationality, expired, onRefresh, stage, onStage, onCreated, onConfirmView, onTransferStatus, prices, checkout: reviewCheckout, paymentOptions, stay }: {
  reviewToken: string;
  occupancy: RoomsRequest["guests"];
  /** The stay's nationality (search residency), sent as each guest's nationality_code. */
  nationality: string;
  expired: boolean;
  onRefresh: () => void;
  /** The booking step on screen; this renders guest details (2), payment details (4) and the outcome (4–5). */
  stage: BookingStage;
  onStage: (stage: BookingStage) => void;
  /** Told which payment method the created draft is for, so the Result step can open. */
  onCreated: (method: PaymentMethod) => void;
  onConfirmView: (view: ConfirmationView) => void;
  /** Told the bank transfer's status, so the Result step can open once a receipt is in. */
  onTransferStatus?: (status: TransferStatus) => void;
  /** The confirmed prices from the price check, exactly as sent (null when not provided). */
  prices: { customer: string; agency: string | null; currency: string };
  /** The price check's server settlement (selected currency plus the USD wallet charge); null on a review made before multi-currency. */
  checkout?: Checkout | null;
  /** The payment modes the price check advertises. Pay Later is offered only when it is listed. */
  paymentOptions?: PaymentOption[];
  /** Display only, for the payment step's booking review; no business logic depends on it. */
  stay?: { roomName: string | null; hotelName?: string | null; hotelAddress?: string | null; hotelImage?: string | null; mealName?: string | null; checkin: string; checkout: string; cancellation?: string; policy?: ConfirmedStay["policy"] };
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
  // Royal Wallet and Bank Transfer are the two ways to pay (owner, 2026-12-20). Choosing one sends nothing:
  // the draft is created only by the pay button, and the bank account is chosen before it.
  // The server's settlement is used only when it agrees with the price that was reviewed; otherwise it counts as absent.
  const checkout = reviewCheckout && reviewCheckout.currency === prices.currency ? reviewCheckout : null;
  // Without a settlement only a USD review can be paid (wallet or bank); EGP/SAR need the server's frozen amounts.
  const payCurrency = checkout?.currency ?? (prices.currency === "USD" ? "USD" : null);
  const usd = payCurrency !== null;
  const chargeCents = walletChargeCents(checkout, prices.customer, prices.currency);
  const chargeUsd = chargeCents === null ? null : minorToDecimal(chargeCents);
  const [choice, setChoice] = useState<PaymentMethod | null>(null);
  const [payWith, setPayWith] = useState<PaymentMethod | null>(null);
  // The created wallet booking is held back, not confirmed, when its price differs from the one the customer accepted.
  const [priceChanged, setPriceChanged] = useState(false);
  const [walletNotice, setWalletNotice] = useState<"changed" | "unavailable" | null>(null);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [transferAccount, setTransferAccount] = useState<number | null>(null);
  const [transferCheckout, setTransferCheckout] = useState<Checkout | null>(null);
  const bankAccounts = useBankAccounts(usd && stage === 4 && !created, locale === "ar" ? "ar" : "en", payCurrency ?? "USD");
  const account = chosenAccount(bankAccounts.state, accountId);
  const canTransfer = usd && bankAccounts.state.status === "ready";
  const loadingAccounts = usd && (bankAccounts.state.status === "idle" || bankAccounts.state.status === "loading");
  const walletSupported = chargeCents !== null;
  const { balance, refresh: refreshBalance } = useWalletBalance(walletSupported && stage === 4 && !created);
  const bankBlocked = !usd || bankAccounts.state.status === "unavailable";
  // Pay Later: only when the price check lists it with a deadline still ahead, and the USD charge is known.
  const [payLaterNow] = useState(clock);
  const payLater = walletSupported ? payLaterOption(paymentOptions ?? [], payLaterNow) : null;
  // One usable method needs no choosing; with several, nothing is chosen until the customer does.
  const usable = [walletSupported && "wallet", !bankBlocked && "bank_transfer", payLater && "pay_later"].filter(Boolean) as PaymentMethod[];
  const method: PaymentMethod | null = choice && usable.includes(choice) ? choice : usable.length === 1 ? usable[0] : null;
  const walletCurrencyOk = balance.status !== "ready" || balance.currency === WALLET_PAYMENT_CURRENCY;
  const readiness = balance.status !== "ready" ? null : !walletCurrencyOk ? "insufficient" as const : walletReadinessFor(balance.availableCents, chargeCents);
  const walletBlocksPay = readiness === "insufficient" || readiness === "zero" || balance.status === "loading" || balance.status === "idle" || balance.status === "error";
  const [customer, setCustomer] = useState<CustomerChoice>(restored?.customer ?? { mode: "existing", customer: null });
  useEffect(() => {
    remembered = created ? null : { scope, value: { contact, customer, names, lead, requests } };
  }, [scope, created, contact, customer, names, lead, requests]);
  const [customerErrors, setCustomerErrors] = useState<CustomerErrors>({});
  const [now, setNow] = useState(clock);
  const pending = useRef(false);
  const submitted = useRef<{ payload: string; key: string } | null>(null);
  const formId = useId();
  const snapshotScope = identity ? `${identity.company.id}:${identity.user.id}` : "";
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
  // A wallet balance older than two minutes is flagged as possibly out of date.
  useEffect(() => {
    if (method !== "wallet" || balance.status !== "ready") return;
    const timer = setInterval(() => setNow(clock()), 30_000);
    return () => clearInterval(timer);
  }, [method, balance.status]);
  const balanceStale = balance.status === "ready" && walletIsStale(balance.readAt, now);
  useEffect(() => { if (created) successRef.current?.focus(); }, [created]);
  useEffect(() => {
    if (stage === 2 && pendingFocus.current) { pendingFocus.current()?.focus(); pendingFocus.current = null; }
    if (stage === 4 && !created) paymentRef.current?.focus();
  }, [stage, created]);

  const leadName = [names[lead]?.first, names[lead]?.last].filter(Boolean).join(" ");
  const reviewRequests = combineSpecialRequests(requests);
  const nightCount = stay ? Math.round((Date.parse(stay.checkout) - Date.parse(stay.checkin)) / 86_400_000) : null;
  const confirmedStay: ConfirmedStay | null = stay ? {
    hotelName: stay.hotelName ?? null,
    address: stay.hotelAddress ?? null,
    image: stay.hotelImage ?? null,
    roomName: stay.roomName,
    mealName: stay.mealName ?? null,
    checkin: stay.checkin,
    checkout: stay.checkout,
    nights: nightCount && Number.isFinite(nightCount) && nightCount > 0 ? nightCount : null,
    rooms: occupancy.length,
    adults: occupancy.reduce((sum, room) => sum + room.adults, 0),
    children: occupancy.reduce((sum, room) => sum + room.children.length, 0),
    leadGuest: leadName || null,
    requests: reviewRequests || null,
    policy: stay.policy ?? null,
  } : null;
  if (created && (payWith === "wallet" || payWith === "pay_later") && confirmedStay) {
    return (
      <div className={styles.draftDoneGroup} data-booking-step="result">
        <p className={styles.stepEyebrow}>{t("05 · RESULT", "٠٥ · النتيجة")}</p>
        <WalletBookingResult
          bookingId={created.booking_id}
          bookingNo={created.booking_no}
          orderNo={created.order_no}
          customerTotal={checkout?.amount ?? prices.customer}
          currency={checkout?.currency ?? created.currency ?? prices.currency}
          method={payWith}
          stay={confirmedStay}
          priceChanged={priceChanged}
          onRefreshRates={onRefresh}
          onViewChange={onConfirmView}
        />
      </div>
    );
  }
  if (created) {
    const reference = (
      <dl className={styles.draftReference}>
        <div><dt>{t("Booking number", "رقم الحجز")}</dt><dd><bdi dir="ltr">{created.booking_no}</bdi></dd></div>
        {created.order_no && <div><dt>{t("Order reference", "مرجع الطلب")}</dt><dd><bdi dir="ltr">{created.order_no}</bdi></dd></div>}
      </dl>
    );
    const viewBooking = <Link className="button button--outline" to={`/bookings/${encodeURIComponent(created.booking_id)}`}>{t("View booking", "عرض الحجز")}</Link>;
    const result = stage === 5;
    return (
      <div className={styles.draftDoneGroup} data-booking-step={result ? "result" : "payment"}>
        <p className={styles.stepEyebrow}>{result ? t("05 · RESULT", "٠٥ · النتيجة") : t("04 · PAYMENT DETAILS", "٠٤ · بيانات الدفع")}</p>
        {/* Result: the backend's status (below) is the outcome; the draft notice would contradict it. */}
        <section className={styles.draftDone} data-draft-state="created" aria-labelledby={`${formId}-done`} hidden={result}>
          <span className={styles.draftDoneIcon} aria-hidden="true"><Icon name="check" /></span>
          <div className={styles.draftDoneText}>
            <h3 id={`${formId}-done`} ref={successRef} tabIndex={-1}>{t("Booking Draft Created", "تم إنشاء مسودة الحجز")}</h3>
            <p>{t("The hotel booking isn't confirmed yet.", "حجز الفندق لم يتأكد بعد.")}</p>
          </div>
          {viewBooking}
          {reference}
        </section>
        {transferAccount !== null ? (
          <BankTransferPanel
            bookingId={created.booking_id}
            amount={created.agency_purchase_price}
            customerTotal={created.customer_total}
            currency={created.currency}
            checkout={transferCheckout}
            bankAccountId={transferAccount}
            onRefreshRates={onRefresh}
            onViewChange={onConfirmView}
            onStatusChange={onTransferStatus}
            context={{ bookingNo: created.booking_no, orderNo: created.order_no, hotelName: stay?.hotelName ?? null, bookingHref: `/bookings/${encodeURIComponent(created.booking_id)}`, inCheckout: true, stay: confirmedStay ?? undefined }}
          />
        ) : <p className={styles.note} data-transfer-not-requested>{t("This draft isn't paid or confirmed. You can request the bank transfer from the booking page once it's available.", "هذه المسودة غير مدفوعة وغير مؤكدة. يمكنك طلب التحويل البنكي من صفحة الحجز عندما يصبح متاحًا.")}</p>}
        {result && transferAccount === null && (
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
  async function createDraft(chosen: PaymentMethod | null) {
    if (pending.current || wait > 0) return;
    if (chosen === "bank_transfer" && (loadingAccounts || !canTransfer || !account)) return;
    const body = validate(backToGuests);
    if (!body) return;
    const { guests, draftCustomer, draftContact, specialRequests } = body;
    const token = b2bSession.token();
    if (!token) return;
    // Same submission (unchanged after a failure that's safe to retry): same key. Anything else: new key.
    const payload = JSON.stringify([reviewToken, guests, draftCustomer, draftContact, specialRequests, chosen === "pay_later" ? "pay_later" : "pay_now"]);
    const key = submitted.current?.payload === payload ? submitted.current.key : newIdempotencyKey();
    submitted.current = { payload, key };
    pending.current = true;
    setBusy(true);
    setWalletNotice(null);
    try {
      if (chosen === "wallet") {
        // The balance is read again right before paying: nothing is created if it no longer covers the booking.
        const before = readiness;
        const fresh = await refreshBalance();
        if (fresh.status === "error") { setWalletNotice("unavailable"); return; }
        if (fresh.status === "ready") {
          const current = fresh.currency !== WALLET_PAYMENT_CURRENCY ? "insufficient" : walletReadinessFor(fresh.availableCents, chargeCents);
          if (current === "insufficient" || current === "zero") {
            if (before === "sufficient" || before === "unknown") setWalletNotice("changed");
            return;
          }
        }
      }
      setTransferAccount(chosen === "bank_transfer" ? account!.id : null);
      const draft = await createBookingDraft(reviewToken, guests, draftCustomer, draftContact, specialRequests, key, { token, locale: locale === "ar" ? "ar" : "en", paymentMode: chosen === "pay_later" ? "pay_later" : "pay_now" });
      // The server's settlement for the draft must be the one that was reviewed; a different one is never accepted for the customer.
      const moved = checkout
        ? (draft.checkout ? !sameCheckout(checkout, draft.checkout) : prices.currency !== "USD")
        : false;
      if (chosen === "bank_transfer" && moved) {
        // Nothing was paid; the transfer would be for another amount. Ask for fresh rates instead.
        submitted.current = null;
        setFailure({ kind: "conflict", text: t(...MESSAGES.conflict) });
        return;
      }
      if (chosen === "wallet" || chosen === "pay_later") {
        const accepted = amountToCents(prices.customer), drafted = amountToCents(draft.customer_total);
        setPriceChanged(moved || (!checkout && accepted !== null && drafted !== null && accepted !== drafted));
      }
      setTransferCheckout(chosen === "bank_transfer" ? draft.checkout ?? checkout : null);
      writeStaySnapshot(snapshotScope, draft.booking_id, {
        hotelName: stay?.hotelName ?? null, address: stay?.hotelAddress ?? null, image: stay?.hotelImage ?? null,
        roomName: stay?.roomName ?? null, mealName: stay?.mealName ?? null, method: chosen,
      });
      setPayWith(chosen);
      setCreated(draft);
      onCreated(chosen ?? "bank_transfer");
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
  const neitherUsable = !walletSupported && bankBlocked;
  const bankPending = method === "bank_transfer" && (loadingAccounts || !canTransfer || !account);
  const payDisabled = busy || wait > 0 || (method === null && !neitherUsable) || bankPending || (method === "wallet" && walletBlocksPay);
  const payLabel = method === "pay_later"
    ? (busy ? t("Booking…", "جارٍ الحجز…") : t("Book now & Pay Later", "احجز الآن وادفع لاحقًا"))
    : method === "wallet"
    ? (busy ? t("Paying…", "جارٍ الدفع…") : t("Pay with Wallet & Book", "ادفع بالمحفظة واحجز"))
    : method === "bank_transfer"
      ? (busy ? t("Preparing your transfer…", "جارٍ تجهيز التحويل…") : t("Continue to Bank Transfer", "المتابعة إلى التحويل البنكي"))
      : neitherUsable
        ? (busy ? t("Creating draft…", "جارٍ إنشاء المسودة…") : t("Create booking draft", "إنشاء مسودة حجز"))
        : t("Choose a payment method", "اختر طريقة الدفع");
  const money = (amount: string) => <bdi dir="ltr">{formatMoney(amount, checkout?.currency ?? prices.currency)}</bdi>;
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
          {stay && <div><dt>{t("Dates", "التواريخ")}</dt><dd><bdi>{formatCalendarDate(stay.checkin, locale)}</bdi> – <bdi>{formatCalendarDate(stay.checkout, locale)}</bdi></dd></div>}
          {stay?.cancellation && <div data-payment-policy><dt>{t("Cancellation terms", "شروط الإلغاء")}</dt><dd><bdi>{stay.cancellation}</bdi></dd></div>}
          <div><dt>{t("Lead guest", "الضيف الرئيسي")}</dt><dd>{leadName ? <bdi>{leadName}</bdi> : t("Not entered yet", "لم يُدخل بعد")}</dd></div>
          {reviewRequests && <div data-review-requests className={styles.reviewWide}><dt>{t("Special requests", "طلبات خاصة")}</dt><dd className={styles.reviewText} dir="auto">{reviewRequests}</dd></div>}
          <div><dt>{t("Contact", "التواصل")}</dt><dd><bdi dir="ltr">{[contactValue.email, contactValue.phone].filter(Boolean).join(" · ") || t("Not entered yet", "لم يُدخل بعد")}</bdi></dd></div>
        </dl>
        <PaymentMethods
          value={method}
          onChange={(next) => { setChoice(next); setWalletNotice(null); }}
          disabled={busy}
          wallet={{ currency: prices.currency, supported: walletSupported, balance, readiness, stale: balanceStale, onRefresh: () => { void refreshBalance(); }, chargeUsd: checkout && checkout.currency !== WALLET_PAYMENT_CURRENCY ? chargeUsd : null }}
          payLater={payLater ? { deadline: payLater.deadline_at, chargeUsd } : null}
          bank={{
            available: !bankBlocked,
            unavailable: !usd ? { text: t("This price has no payment settlement yet, so it cannot be paid by bank transfer. Refresh the rates.", "هذا السعر ليس له تسوية دفع بعد، لذلك لا يمكن دفعه بالتحويل البنكي. حدّث الأسعار."), currency: true } : bankBlocked ? { text: t("Bank transfer is currently unavailable", "التحويل البنكي غير متاح حاليًا"), currency: false } : null,
            children: usd ? <BankAccountChoice state={bankAccounts.state} selectedId={accountId} onSelect={setAccountId} onRetry={bankAccounts.retry} name={`${formId}-bank-account`} disabled={busy} /> : null,
          }}
        />
        <dl className={styles.paymentPrices}>
          <div data-price="customer-preview"><dt>{t("Customer selling price", "سعر البيع للعميل")}</dt><dd>{money(checkout?.amount ?? prices.customer)}</dd></div>
          {checkout && checkout.currency !== WALLET_PAYMENT_CURRENCY && chargeUsd && (method === "wallet" || method === "pay_later") && (
            <div data-price="wallet-charge"><dt>{t("Charged to your wallet (USD)", "يُخصم من محفظتك (دولار)")}</dt><dd><bdi dir="ltr">{formatMoney(chargeUsd, WALLET_PAYMENT_CURRENCY)}</bdi></dd></div>
          )}
        </dl>
        <ol className={styles.paymentSteps}>
          {method === "pay_later" ? (
            <>
              <li>{t("Booking creates your booking and confirms it with the supplier. Nothing is taken from your wallet now.", "الحجز ينشئ حجزك ويؤكده مع المورد. لا يُخصم أي مبلغ من محفظتك الآن.")}</li>
              <li>{t("Then you pay it from your Royal Wallet on the booking page, before the payment deadline.", "ثم تدفعه من محفظة رويال في صفحة الحجز قبل مهلة الدفع.")}</li>
              <li>{t("Your voucher and invoice are issued after payment.", "تصدر القسيمة والفاتورة بعد الدفع.")}</li>
            </>
          ) : method === "wallet" ? (
            <>
              <li>{t("Paying creates your booking and pays from your company wallet.", "الدفع ينشئ حجزك ويدفع من محفظة شركتك.")}</li>
              <li>{t("Royal confirms the booking with the supplier automatically. No approval step is needed.", "تؤكد رويال الحجز مع المورد تلقائيًا. لا حاجة إلى خطوة موافقة.")}</li>
              <li>{t("Your booking, voucher and invoice appear as soon as the supplier confirms.", "يظهر حجزك والقسيمة والفاتورة فور تأكيد المورد.")}</li>
            </>
          ) : (
            <>
              <li>{t("Continuing creates a booking draft: nothing is charged and nothing is reserved.", "المتابعة تنشئ مسودة حجز: لا يتم أي خصم ولا يُحجز أي شيء.")}</li>
              <li>{t("Transfer to the account shown, then upload the receipt.", "حوّل إلى الحساب الظاهر، ثم ارفع الإيصال.")}</li>
              <li>{t("After Royal approves it, the booking continues automatically.", "بعد موافقة رويال يستمر الحجز تلقائيًا.")}</li>
            </>
          )}
        </ol>
        {!walletSupported && bankBlocked && !loadingAccounts && <p className={styles.note} data-payment-unavailable>{t("Bookings can't be paid right now. A draft isn't a reservation.", "لا يمكن دفع الحجوزات حاليًا. المسودة ليست حجزًا.")}</p>}
        {walletNotice && (
          <p className={styles.draftError} role="alert" data-wallet-notice={walletNotice}>
            {walletNotice === "changed"
              ? t("Your wallet balance changed and no longer covers this booking. Nothing was sent or charged. Top up your wallet or choose Bank Transfer.", "تغيّر رصيد محفظتك ولم يعد يكفي لهذا الحجز. لم يُرسل أو يُخصم أي شيء. اشحن محفظتك أو اختر التحويل البنكي.")
              : t("The wallet couldn't be checked just now, so nothing was sent. Try again in a moment.", "تعذر التحقق من المحفظة الآن، لذلك لم يُرسل أي شيء. حاول مرة أخرى بعد قليل.")}
          </p>
        )}
        {failureNote}
        <div className={styles.stepActions}>
          <button type="button" className="button button--outline" disabled={busy} onClick={() => onStage(3)}>{t("Back", "رجوع")}</button>
          {refreshInstead
            ? <button type="button" className="button button--primary" onClick={onRefresh}>{t("Refresh rates", "تحديث الأسعار")}</button>
            : <button type="button" className="button button--primary" data-pay-action={method ?? "none"} disabled={payDisabled} onClick={() => void createDraft(method)}>{payLabel}</button>}
        </div>
      </section>
    )}
    </>
  );
}
