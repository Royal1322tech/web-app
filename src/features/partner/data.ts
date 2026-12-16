import { getCountries, getCountryCallingCode } from "libphonenumber-js";
import { countries } from "@/features/agency-registration/data/countries";
import { citiesForCountry, locationCountries } from "@/features/agency-registration/data/locations";
import { preferenceCurrencies, selectableCurrencies } from "@/features/preferences/travel-preferences";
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
export const countryChoices = (locale: "en" | "ar") => countries.map(({ value, label }) => ({ value, label: countryName(value, locale), keywords: `${value} ${label} ${countryName(value, "ar")}` }));
export const citySuggestions = (country: string): Bi[] => citiesForCountry(country).map((city) => city.name);
export const dialOptions = [...new Set(getCountries().map((code) => `+${getCountryCallingCode(code)}`))].sort((a, b) => Number(a) - Number(b));

const currencyList = (codes: readonly string[]): Option[] => codes.map((code) => ({ value: code, label: bi(code, code) }));
/** Bank account currencies (a separate business requirement from the display currencies). */
export const currencyOptions = currencyList(preferenceCurrencies);
/** Vehicle pricing currencies: the approved display currencies only. */
export const priceCurrencyOptions = currencyList(selectableCurrencies);
export const options = (...items: [string, string, string][]): Option[] => items.map(([value, en, ar]) => ({ value, label: bi(en, ar) }));
