// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProvider } from "@/components/AppContext";
import { LayoutShell } from "@/components/LayoutShell";
import { PracticeScreen } from "@/screens/PracticeScreen";

// Small steps, so React flushes effects between timers the way it does in real time.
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

describe("practice flow", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // jsdom has no canvas encoder; the mock API only needs some bytes to count as a frame.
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
