// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/api";
import { AppProvider } from "@/components/AppContext";
import { LayoutShell } from "@/components/LayoutShell";
import { PracticeScreen } from "@/screens/PracticeScreen";

async function tick(ms: number) {
  for (let left = ms; left > 0; left -= 250) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(Math.min(250, left));
    });
  }
}

async function click(name: RegExp) {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
  await tick(50);
}

async function reachTimers() {
  render(
    <MemoryRouter initialEntries={["/practice"]}>
      <AppProvider>
        <LayoutShell>
          <PracticeScreen />
        </LayoutShell>
      </AppProvider>
    </MemoryRouter>,
  );
  await tick(3000);
  await click(/^Continue/);
  await click(/^Continue/);
}

describe("practice flow", { timeout: 20_000 }, () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) =>
      done({ arrayBuffer: async () => new Uint8Array([1]).buffer } as unknown as Blob),
    );
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("reaches the speaking stage after the count-in instead of restarting", async () => {
    await reachTimers();
    await click(/Skip research/);
    await tick(8000);
    expect(screen.queryByText("Device check")).toBeNull();
    expect(screen.getByRole("button", { name: /Stop/ })).toBeTruthy();
    expect(screen.getByText("Recording")).toBeTruthy();
  });

  it("keeps a take that could not be saved and lets the speaker try again", async () => {
    const start = vi.spyOn(api, "startRecording");
    const stop = vi
      .spyOn(api, "stopRecording")
      .mockRejectedValueOnce({ code: "storage_full", message: "Browser storage is full." });
    await reachTimers();
    await click(/Skip research/);
    await tick(8000);
    await click(/Stop/);
    await tick(3000);
    expect(screen.getByRole("alert").textContent).toContain("Browser storage is full.");
    expect(start).toHaveBeenCalledTimes(1);
    await click(/Try saving again/);
    expect(stop).toHaveBeenCalledTimes(2);
  });

  it("does not open the camera after the speaker has left the device check", async () => {
    const preview = vi.spyOn(api, "startPreview");
    vi.spyOn(api, "listDevices").mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve({
        cameras: [{ name: "Camera", altName: null }],
        mics: [{ name: "Mic", altName: null }],
        micMeterFallback: false,
        cameraFallbackNotice: null,
        micFallbackNotice: null,
      }), 2000)),
    );
    const view = render(
      <MemoryRouter initialEntries={["/practice"]}>
        <AppProvider>
          <PracticeScreen />
        </AppProvider>
      </MemoryRouter>,
    );
    await tick(500);
    view.unmount();
    await tick(4000);
    expect(preview).not.toHaveBeenCalled();
  });

  it("stays in research when the count-in is cancelled after the timer expired", async () => {
    await reachTimers();
    await click(/^1 min$/);
    await click(/Start research/);
    await tick(61_500);
    expect(screen.getByText("Recording starts…")).toBeTruthy();
    await act(async () => {
      fireEvent.keyDown(window, { key: "Escape" });
    });
    await tick(5000);
    expect(screen.queryByText("Recording starts…")).toBeNull();
    expect(screen.getByLabelText("Research notes")).toBeTruthy();
  });
});
