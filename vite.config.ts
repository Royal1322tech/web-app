import { readFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import { defineConfig, loadEnv, type Plugin, type Rollup } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// First hero image per route, for signed-in (`in`) and signed-out (`out`) visitors. `sizes` matches the
// rendered image, so the browser reuses this request. Signed-out visitors at "/" see the Welcome page.
type Hero = { src: string; sizes: string };
// The code that renders the signed-out page, fetched with the HTML instead of after the main script runs.
const signedOutPages: Record<string, string> = { "/": "/src/features/welcome/components/welcome-screen.tsx", "/welcome": "/src/pages/welcome.tsx" };
// The same for signed-in pages whose code would otherwise wait for the session check.
const signedInPages: Record<string, string> = { "/": "/src/pages/home.tsx", "/search": "/src/pages/search.tsx" };
const welcome: Hero = { src: "/images/welcome/resort-aerial.jpg", sizes: "(max-width: 800px) 100vw, 1440px" };
const heroes: Record<string, { in?: Hero; out?: Hero }> = {
  "/": { in: { src: "/images/home/hero/maldives-ai.png", sizes: "100vw" }, out: welcome },
  "/welcome": { out: welcome },
  "/search": {},
  "/transportation": { in: { src: "/images/rental/luxury-arrival.webp", sizes: "(max-width: 1320px) 100vw, 1280px" } },
  "/contact": { in: { src: "/images/home/cinematic/coastal-resort.png", sizes: "100vw" }, out: { src: "/images/home/cinematic/coastal-resort.png", sizes: "100vw" } },
};

/** Starts the hero image download with the HTML instead of after the app's JavaScript has run. */
function preloadHeroImages(apiOrigin: string | null): Plugin {
  return {
    name: "preload-hero-images",
    transformIndexHtml: { order: "post", handler(_html, context) {
      const sources = JSON.parse(readFileSync("src/generated/image-sources.json", "utf8")) as Record<string, string>;
      const entry = (hero?: Hero) => hero && { srcset: sources[hero.src], phone: sources[`${hero.src}#phone`], sizes: hero.sizes };
      const routes = Object.fromEntries(Object.entries(heroes).map(([path, hero]) => [path, {
        in: (hero.in || signedInPages[path]) && { ...entry(hero.in), ...chunkFiles(context.bundle, signedInPages[path]) },
        out: hero.out && { ...entry(hero.out), ...chunkFiles(context.bundle, signedOutPages[path]) },
      }]));
      // A session is either the real sign-in token or the demo sign-in; query strings select other layouts.
      // Phones use the hero's phone crop, exactly as the <picture> source does (max-width: 599px).
      // Route styles are preloaded with crossOrigin="", as Vite's own stylesheet links are; otherwise each file is fetched twice.
      // A restored real sign-in is confirmed with GET /b2b/me as soon as the app starts; its API module comes with the HTML.
      const auth = chunkFiles(context.bundle, "/src/features/auth/b2b-auth-api.ts").js ?? [];
      // With a stored sign-in, the API connection (DNS, TCP, TLS) is opened while the app's code downloads.
      // "anonymous" matches the API client's credentials: "omit" requests, so the connection is reused.
      const preconnect = apiOrigin ? `var p=document.createElement("link");p.rel="preconnect";p.href=${JSON.stringify(apiOrigin)};p.crossOrigin="anonymous";document.head.appendChild(p);` : "";
      const children = `(function(){try{var a=sessionStorage.getItem("royal-travel.b2b-session.v1");if(a){${preconnect}${JSON.stringify(auth)}.forEach(function(h){var m=document.createElement("link");m.rel="modulepreload";m.href=h;document.head.appendChild(m)})}var r=${JSON.stringify(routes)}[location.pathname];if(!r)return;var s=!!a||sessionStorage.getItem("royal-vacation.demo-auth.v1")==="active";r=s?r.in:r.out;if(!r)return;(r.js||[]).forEach(function(h){var m=document.createElement("link");m.rel="modulepreload";m.href=h;document.head.appendChild(m)});(r.css||[]).forEach(function(h){var c=document.createElement("link");c.rel="preload";c.as="style";c.crossOrigin="";c.href=h;document.head.appendChild(c)});if(location.search)return;if(!r.srcset)return;var l=document.createElement("link");l.rel="preload";l.as="image";l.fetchPriority="high";if(r.phone&&matchMedia("(max-width: 599px)").matches){l.imageSrcset=r.phone;l.imageSizes="100vw"}else{l.imageSrcset=r.srcset;l.imageSizes=r.sizes}document.head.appendChild(l)}catch(e){}})()`;
      return [{ tag: "script", children, injectTo: "head" }];
    } },
  };
}

/** A built page module's own chunk and the chunks and styles it statically imports, except the entry (already loaded). */
function chunkFiles(bundle: Rollup.OutputBundle | undefined, module: string | undefined): { js?: string[]; css?: string[] } {
  if (!bundle || !module) return {};
  const chunks = Object.values(bundle).filter((item): item is Rollup.OutputChunk => item.type === "chunk");
  // The module's own chunk, or the chunk it was bundled into; without one (a build that doesn't split it), no hint.
  const start = chunks.find((chunk) => chunk.facadeModuleId?.endsWith(module)) ?? chunks.find((chunk) => !chunk.isEntry && chunk.moduleIds.some((id) => id.endsWith(module)));
  if (!start) return {};
  const js = new Set<string>();
  const css = new Set<string>();
  const visit = (chunk: Rollup.OutputChunk) => {
    if (chunk.isEntry || js.has(chunk.fileName)) return;
    js.add(chunk.fileName);
    chunk.viteMetadata?.importedCss.forEach((file) => css.add(file));
    chunk.imports.forEach((file) => { const next = chunks.find((item) => item.fileName === file); if (next) visit(next); });
  };
  visit(start);
  return { js: [...js].map((file) => `/${file}`), css: [...css].map((file) => `/${file}`) };
}

/** The API's origin, when it is an https origin other than the site's. */
function apiOrigin(mode: string): string | null {
  try {
    const url = new URL(loadEnv(mode, process.cwd(), "VITE_").VITE_API_BASE_URL ?? "");
    return url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), preloadHeroImages(apiOrigin(mode))],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
}));
