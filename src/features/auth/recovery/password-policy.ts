/*
 * The backend's password rules, checked here only to help the person fix a password before sending it:
 * the backend decides. 12+ characters, upper and lower case, a number, a symbol, at most 72 bytes.
 */
export const PASSWORD_MIN = 12;
export const PASSWORD_MAX_BYTES = 72;

export interface PasswordChecks { length: boolean; mixedCase: boolean; number: boolean; symbol: boolean; bytes: boolean }

export function checkPassword(value: string): PasswordChecks {
  return {
    length: [...value].length >= PASSWORD_MIN,
    mixedCase: /\p{Lu}/u.test(value) && /\p{Ll}/u.test(value),
    number: /\p{N}/u.test(value),
    symbol: /[\p{Z}\p{S}\p{P}]/u.test(value),
    bytes: new TextEncoder().encode(value).length <= PASSWORD_MAX_BYTES && !value.includes("\0"),
  };
}
export const passwordMeetsPolicy = (value: string) => Object.values(checkPassword(value)).every(Boolean);
