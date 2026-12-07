/*
 * Features hidden for now. Their pages, components and saved data stay in place; set a flag back to
 * true to show the feature again (navigation, links, buttons and routes all read these flags).
 */
export const agencyProfileVisible = false;
/** Favourites need somewhere to save: demo builds use this browser; real sign-in waits for an API (see favourites-store.ts). */
export { favouritesAvailable as favouritesVisible } from "@/features/favourites/favourites-store";
