import { useEffect, useRef, useState, type FormEvent } from "react";
import { updateCurrentUser, type B2BIdentity } from "@/features/auth/b2b-auth-api";
import { b2bSession } from "@/features/auth/b2b-session";
import { profileChanges, profileDraft, saveFailure, type FieldErrors, type ProfileDraft, type ProfileField } from "./profile-update";

export type ProfileNotice = { tone: "success" | "error" | "info"; text: [string, string] } | null;

/** Editing state for one card. A save is reported only after the API accepts it; GET /me then reloads the profile. */
export function useProfileEditor(identity: B2BIdentity, fields: readonly ProfileField[]) {
  const [session, setSession] = useState<{ draft: ProfileDraft; before: ProfileDraft } | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<ProfileNotice>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const open = !!session;
  const first = fields[0];
  // Opening the form moves focus to its first field, as soon as it exists.
  useEffect(() => { if (open) document.getElementById(`profile-${first}`)?.focus(); }, [open, first]);

  function start() {
    const before = profileDraft(identity);
    setSession({ draft: before, before });
    setErrors({});
    setNotice(null);
  }
  function cancel() {
    if (pending.current) return;
    setSession(null);
    setErrors({});
    setNotice(null);
  }
  function change(field: ProfileField, value: string) {
    setSession((current) => current && { ...current, draft: { ...current.draft, [field]: value } });
    setErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !session) return;
    const form = event.currentTarget;
    const { changes, errors: found } = profileChanges(fields, session.draft, session.before);
    const focusInvalid = (invalid: FieldErrors) => { const target = fields.find((field) => invalid[field]); if (target) requestAnimationFrame(() => form.querySelector<HTMLElement>(`[name="${target}"]`)?.focus()); };
    setErrors(found);
    setNotice(null);
    if (Object.keys(found).length) { focusInvalid(found); return; }
    if (!Object.keys(changes).length) { setNotice({ tone: "info", text: ["There are no changes to save.", "لا توجد تغييرات لحفظها."] }); return; }
    const token = b2bSession.token();
    if (!token) return;
    pending.current = true;
    setBusy(true);
    try {
      await updateCurrentUser(token, changes);
      const reloaded = await b2bSession.reloadIdentity();
      setSession(null);
      setNotice(reloaded
        ? { tone: "success", text: ["Your details were saved.", "تم حفظ بياناتك."] }
        : { tone: "info", text: ["Your details were saved. Refresh the page to see them everywhere.", "تم حفظ بياناتك. حدّث الصفحة لرؤيتها في كل مكان."] });
    } catch (failure) {
      const result = saveFailure(failure, fields);
      setErrors(result.errors);
      setNotice(result.message && { tone: "error", text: result.message });
      // Inputs are enabled again after this tick.
      focusInvalid(result.errors);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return { draft: session?.draft ?? null, errors, notice, busy, start, cancel, change, save };
}
export type ProfileEditor = ReturnType<typeof useProfileEditor>;
