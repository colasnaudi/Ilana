/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// En Docker, l'API est joignable sous le nom de service "api".
const apiTarget = process.env.VITE_API_PROXY_TARGET ?? "http://localhost:8000";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      "/api": {
        target: apiTarget,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
      "/ws": { target: apiTarget.replace(/^http/, "ws"), ws: true },
    },
  },
  build: {
    // Bibliothèques lourdes dans leurs propres fichiers : mises en cache séparément du code de
    // l'application (qui change à chaque version) ; Three.js n'est chargé qu'avec la vue 3D.
    rolldownOptions: {
      output: {
        codeSplitting: {
          // Motifs ancrés sur le nom du paquet (segment après le dernier node_modules/) :
          // avec pnpm, les chemins contiennent les noms des dépendances pairs
          // (…/.pnpm/x@1_react@19/…), qu'un motif trop large attraperait à tort.
          groups: [
            {
              name: "react",
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler|@tanstack[\\/][^\\/]+|zustand|use-sync-external-store)[\\/]/,
            },
            { name: "maplibre", test: /[\\/]node_modules[\\/]maplibre-gl[\\/]/ },
            {
              name: "three",
              test: /[\\/]node_modules[\\/](three|three-stdlib|@react-three[\\/][^\\/]+)[\\/]/,
            },
          ],
        },
      },
    },
    // MapLibre 6 (1,06 Mo) et Three.js (~1 Mo) dépassent seuls le seuil par défaut de 500 ko ;
    // ils sont isolés et mis en cache, Three.js n'étant chargé qu'avec la vue 3D.
    chunkSizeWarningLimit: 1100,
  },
  test: {
    environment: "happy-dom",
    setupFiles: ["./src/test/setup.ts"],
    css: false,
  },
});
