import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/hanken-grotesk/index.css";
import "@/design/global.css";
import { App } from "./App";
import { LandingScreen } from "./screens/LandingScreen";

const isWeb = import.meta.env.VITE_API === "web";
const inApp = /^\/app(\/|$)/.test(window.location.pathname);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isWeb && !inApp ? <LandingScreen /> : <App basename={isWeb ? "/app" : undefined} />}
  </StrictMode>,
);
