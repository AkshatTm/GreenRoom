import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/hanken-grotesk/index.css";
import "@/design/global.css";
import { isWeb } from "@/api";

const App = lazy(() => import("./App").then((m) => ({ default: m.App })));
const LandingScreen = lazy(() =>
  import("./screens/LandingScreen").then((m) => ({ default: m.LandingScreen })),
);
const inApp = /^\/app(\/|$)/.test(window.location.pathname);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Suspense fallback={null}>
      {isWeb && !inApp ? <LandingScreen /> : <App basename={isWeb ? "/app" : undefined} />}
    </Suspense>
  </StrictMode>,
);
