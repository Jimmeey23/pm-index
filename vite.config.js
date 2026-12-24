import { defineConfig } from "vite";

// public/legacy scripts aren't hashed by Vite, so tag them with the build time to stop browsers serving stale copies
const BUILD = Date.now().toString(36);
const bustLegacy = { name: "bust-legacy", transformIndexHtml: (html) => html.replace(/(src="\/legacy\/[\w.-]+\.js)"/g, `$1?v=${BUILD}"`) };

export default defineConfig({
  plugins: [bustLegacy],
  build: {
    target: "es2020",
    sourcemap: false,
    chunkSizeWarningLimit: 1600,
    rollupOptions: { input: { main: "index.html", live: "live.html", leads: "leads.html" }, output: { manualChunks: { pdf: ["jspdf", "jspdf-autotable"], xlsx: ["xlsx-js-style"] } } }
  }
});
