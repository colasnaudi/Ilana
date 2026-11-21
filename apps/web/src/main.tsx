import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

// Deux pages : l'accueil (/) et l'application (/carte). L'accueil ne charge ni la carte ni la 3D.
const isApp = window.location.pathname.startsWith("/carte");
// eslint-disable-next-line react-refresh/only-export-components -- point d'entrée, sans export
const Page = lazy(() => (isApp ? import("./App") : import("./landing/Landing")));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Suspense fallback={null}>
        <Page />
      </Suspense>
    </QueryClientProvider>
  </StrictMode>,
);
