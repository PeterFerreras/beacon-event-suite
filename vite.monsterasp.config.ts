import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import { resolve } from "node:path";
import { createHash } from "node:crypto";

export default defineConfig({
  // Un bundle unico evita fallos de carga/extraccion de muchos chunks en WebFTP de MonsterASP.
  plugins: [
    tsconfigPaths(),
    tailwindcss(),
    react(),
    {
      name: "cedulado-offline-shell",
      generateBundle: {
        order: "post",
        handler(_, bundle) {
          const files = Object.keys(bundle)
            .filter((name) => name.startsWith("assets/"))
            .map((name) => `/${name}`)
            .sort();
          const version = createHash("sha256").update(files.join("\n")).digest("hex").slice(0, 16);
          this.emitFile({
            type: "asset",
            fileName: "cedulado-worker.js",
            source: `
const cacheName = "cedulado-shell-${version}";
const staticFiles = new Set(${JSON.stringify([...files, "/logo-asde.png", "/logo-cf.png"])});
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) =>
    cache.addAll(["/", ...staticFiles].map((path) => new Request(path, { cache: "reload" })))));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(
    names.filter((name) => name.startsWith("cedulado-shell-") && name !== cacheName)
      .map((name) => caches.delete(name)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (event.request.mode === "navigate" && /^\\/eventos\\/[a-zA-Z0-9_-]+\\/?$/.test(url.pathname)) {
    event.respondWith(fetch(event.request).catch(async () =>
      (await (await caches.open(cacheName)).match("/")) || Response.error()));
  } else if (staticFiles.has(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(async (cache) =>
      (await cache.match(url.pathname)) || fetch(event.request)));
  }
});
`,
          });
        },
      },
    },
  ],
  define: {
    "import.meta.env.VITE_MONSTERASP_SPA": JSON.stringify("true"),
  },
  build: {
    outDir: "dist/monsterasp",
    emptyOutDir: true,
    rollupOptions: {
      input: resolve(process.cwd(), "index.monsterasp.html"),
    },
  },
});
