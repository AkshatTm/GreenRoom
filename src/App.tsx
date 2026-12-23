import { CloudProvider } from "@/components/account/CloudProvider";
import { AccountScreen } from "@/screens/AccountScreen";
import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router";
import { AppProvider } from "@/components/AppContext";
import { LayoutShell } from "@/components/LayoutShell";
import { HomeScreen } from "@/screens/HomeScreen";
import { PracticeScreen } from "@/screens/PracticeScreen";
import { ReviewScreen } from "@/screens/ReviewScreen";
import { SummaryScreen } from "@/screens/SummaryScreen";
import { HistoryScreen } from "@/screens/HistoryScreen";
import { SettingsScreen } from "@/screens/SettingsScreen";
import { SetupScreen } from "@/screens/SetupScreen";
import { GalleryScreen } from "@/screens/GalleryScreen";

const ProgressScreen = lazy(() =>
  import("@/screens/ProgressScreen").then((m) => ({ default: m.ProgressScreen })),
);

export function App({ basename }: { basename?: string }) {
  return (
    <BrowserRouter basename={basename}>
      <AppProvider>
        <CloudProvider>
        <LayoutShell>
          <Routes>
            <Route path="/" element={<HomeScreen />} />
            <Route path="/practice" element={<PracticeScreen />} />
            <Route path="/review/:id" element={<ReviewScreen />} />
            <Route path="/summary/:id" element={<SummaryScreen />} />
            <Route path="/history" element={<HistoryScreen />} />
            <Route path="/progress" element={
              <Suspense fallback={null}>
                <ProgressScreen />
              </Suspense>
            } />
            <Route path="/settings" element={<SettingsScreen />} />
            <Route path="/account" element={<AccountScreen />} />
            <Route path="/setup" element={<SetupScreen />} />
            <Route path="/gallery" element={<GalleryScreen />} />
          </Routes>
        </LayoutShell>
        </CloudProvider>
      </AppProvider>
    </BrowserRouter>
  );
}
