import { defineConfig } from "vite";

export default defineConfig({
  build: {
    target: "es2020",
    sourcemap: false,
    chunkSizeWarningLimit: 1600,
    rollupOptions: { output: { manualChunks: { pdf: ["jspdf", "jspdf-autotable"], xlsx: ["xlsx-js-style"] } } }
  }
});
