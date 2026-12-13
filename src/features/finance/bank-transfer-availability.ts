import { b2bSession } from "@/features/auth/b2b-session";

/* A disabled reply is remembered until the page is reloaded or the session ends: no further calls. */
let disabled = false;
export const isBankTransferDisabled = () => disabled;
export const markBankTransferDisabled = () => { disabled = true; };
b2bSession.subscribe(() => { if (b2bSession.getSnapshot().status !== "active") disabled = false; });
