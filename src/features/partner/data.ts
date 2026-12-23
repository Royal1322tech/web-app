import { getCountries, getCountryCallingCode } from "libphonenumber-js";
import { countries } from "@/features/agency-registration/data/countries";
import { citiesForCountry, locationCountries } from "@/features/agency-registration/data/locations";
import { preferenceCurrencies } from "@/features/preferences/travel-preferences";
import { bi, type Bi, type Option } from "./types";

/*
 * Countries, cities and calling codes come from the data the project already uses for agency registration:
 * every country can be chosen, and a city outside the suggestion list is simply typed.
 */
export function countryName(code: string, locale: "en" | "ar") {
  const english = countries.find((country) => country.value === code)?.label ?? code;
  if (locale === "en" || !code) return english;
  return locationCountries.find((item) => item.code === code)?.name.ar ?? new Intl.DisplayNames(["ar"], { type: "region" }).of(code) ?? english;
}
export const countryChoices = (locale: "en" | "ar") => countries.map(({ value, label }) => ({ value, flag: value, label: countryName(value, locale), keywords: `${value} ${label} ${countryName(value, "ar")}` }));
export const citySuggestions = (country: string): Bi[] => citiesForCountry(country).map((city) => city.name);
/** City choices of a country for the search select; any other city can still be typed. */
export const cityChoices = (country: string): Option[] => citiesForCountry(country).map((city) => ({ value: city.name.en, label: city.name }));
/** Dial codes shared by several countries show the flag of the best-known one. */
const dialFlags: Record<string, string> = { "+1": "US", "+7": "RU", "+44": "GB", "+61": "AU", "+47": "NO", "+358": "FI", "+39": "IT", "+590": "GP", "+262": "RE", "+212": "MA", "+599": "CW", "+290": "SH" };
export const dialFlag = (dial: string): string => dialFlags[dial] ?? getCountries().find((code) => `+${getCountryCallingCode(code)}` === dial) ?? "EG";
export const dialOptions = [...new Set(getCountries().map((code) => `+${getCountryCallingCode(code)}`))].sort((a, b) => Number(a) - Number(b));

const currencyList = (codes: readonly string[]): Option[] => codes.map((code) => ({ value: code, label: bi(code, code) }));
/** Bank account currencies (a separate business requirement from the display currencies). */
export const currencyOptions = currencyList(preferenceCurrencies);
export const options = (...items: [string, string, string][]): Option[] => items.map(([value, en, ar]) => ({ value, label: bi(en, ar) }));

/** Dial codes for the phone field: one entry per code, with every country that uses it searchable. */
export function dialChoices(locale: "en" | "ar") {
  const local = new Intl.DisplayNames([locale], { type: "region" });
  const english = new Intl.DisplayNames(["en"], { type: "region" });
  const arabic = new Intl.DisplayNames(["ar"], { type: "region" });
  const byDial = new Map<string, string[]>();
  for (const code of getCountries()) byDial.set(`+${getCountryCallingCode(code)}`, [...(byDial.get(`+${getCountryCallingCode(code)}`) ?? []), code]);
  return dialOptions.map((dial) => {
    const codes = byDial.get(dial) ?? [];
    const main = dialFlag(dial);
    return { value: dial, label: dial, flag: main, detail: local.of(main) ?? main, keywords: codes.map((code) => `${code} ${english.of(code)} ${arabic.of(code)}`).join(" ") };
  });
}
