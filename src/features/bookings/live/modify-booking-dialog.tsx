import { Link } from "react-router-dom";
import { useState } from "react";
import { HotelSearchForm } from "@/features/home/components/hotel-search-form";
import type { HotelSearchFormValues } from "@/features/home/schemas/hotel-search.schema";
import { useLocale } from "@/features/localization/locale-provider";
import type { LiveBooking } from "./b2b-bookings";
import live from "./live-bookings.module.css";

const day = (value: string | null) => (value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null);

/**
 * The original "Modify your stay" modal (same fields, layout and dialog chrome as the local demo),
 * prepopulated from the real booking record. There is no booking-modification endpoint yet, so Search
 * only validates the fields locally (no request is sent) and the save action stays disabled with a
 * plain explanation; nothing here simulates or reports a successful change.
 */
export function ModifyBookingDialog({ booking, dialogRef, triggerRef }: { booking: LiveBooking & { guests: { guest_type: string; nationality_code: string | null; age: number | null; room_index: number | null }[] }; dialogRef: React.RefObject<HTMLDialogElement | null>; triggerRef: React.RefObject<HTMLButtonElement | null> }) {
  const { t } = useLocale();
  const [requests, setRequests] = useState("");
  const checkIn = day(booking.check_in);
  const checkOut = day(booking.check_out);
  const lead = booking.guests.find((guest) => "is_lead" in guest && (guest as { is_lead?: boolean }).is_lead);
  // Real per-room occupancy from the booking's own guests, when the backend supplied room_index; otherwise
  // the form's own default (1 room) applies, rather than guessing a count from rooms_count alone.
  const byRoom = new Map<number, { adults: number; childAges: number[] }>();
  for (const guest of booking.guests) {
    if (guest.room_index === null) continue;
    const room = byRoom.get(guest.room_index) ?? { adults: 0, childAges: [] };
    if (guest.guest_type === "child") room.childAges.push(guest.age ?? 0); else room.adults += 1;
    byRoom.set(guest.room_index, room);
  }
  const rooms = [...byRoom.entries()].sort(([a], [b]) => a - b).map(([, room]) => ({ adults: Math.max(1, room.adults), childAges: room.childAges }));
  const initialValues: Partial<HotelSearchFormValues> = {
    ...(checkIn ? { checkIn } : {}),
    ...(checkOut ? { checkOut } : {}),
    ...(lead?.nationality_code ? { nationality: lead.nationality_code } : {}),
    ...(rooms.length ? { rooms } : {}),
  };
  return (
    <dialog ref={dialogRef} className="workspace-dialog" aria-labelledby="modify-booking-title" onClose={() => triggerRef.current?.focus()}>
      <div className="workspace">
        <h2 id="modify-booking-title">{t("Modify your stay", "تعديل الإقامة")}</h2>
        <HotelSearchForm compact fixedDestination initialValues={initialValues} onSearch={() => {}} />
        <label>
          {t("Special requests", "طلبات خاصة")}
          <textarea maxLength={500} value={requests} onChange={(event) => setRequests(event.target.value)} />
        </label>
        <p className={live.modifyUnavailable} role="note">
          {t("Booking changes can't be submitted online yet. Save is disabled here; contact Royal Vacation to modify this booking.", "لا يمكن إرسال تعديلات الحجز عبر الإنترنت بعد. الحفظ معطّل هنا؛ تواصل مع رويال فاكيشن لتعديل هذا الحجز.")}
          {" "}<Link to="/contact">{t("Contact Royal Vacation", "تواصل مع رويال فاكيشن")}</Link>
        </p>
        <div className="workspace-actions">
          <button type="button" className="button button--outline" onClick={() => dialogRef.current?.close()}>{t("Keep booking", "الاحتفاظ بالحجز")}</button>
          <button type="button" className="button button--primary" disabled title={t("Not available until booking changes are supported.", "غير متاحة حتى تُدعم تعديلات الحجز.")}>{t("Save changes", "حفظ التغييرات")}</button>
        </div>
      </div>
    </dialog>
  );
}
