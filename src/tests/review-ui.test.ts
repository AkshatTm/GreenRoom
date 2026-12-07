import { describe, expect, it } from "vitest";
import { mockApi } from "@/api/mock";
import { insertTimestampAtCursor, ratingOptions } from "@/components/ui";
import { defaultChecklists, itemIdsForPass, passDefinition } from "@/lib/config";
import { groupItemsByPillar, planLineStatus, skipButtonState } from "@/lib/review-helpers";

describe("v3 review and practice UI helpers", () => {
  it("uses positive rating colours and labels (0 Missing tally, 1 Partly amber, 2 Strong done)", () => {
    expect(ratingOptions[0]).toEqual({
      value: 0,
      text: "Missing",
      activeClass: "bg-tally/16 border-tally",
    });
    expect(ratingOptions[1]).toEqual({
      value: 1,
      text: "Partly",
      activeClass: "bg-amber/16 border-amber",
    });
    expect(ratingOptions[2]).toEqual({
      value: 2,
      text: "Strong",
      activeClass: "bg-done/16 border-done",
    });
  });

  it("groups pass items by pillar in config order", () => {
    const pass1 = passDefinition("audio", defaultChecklists);
    const g1 = groupItemsByPillar(pass1.items, defaultChecklists.pillars);
    expect(g1.map((g) => [g.pillar.id, g.items.length])).toEqual([
      ["queen", 13],
      ["princess", 4],
    ]);

    const pass2 = passDefinition("video", defaultChecklists);
    const g2 = groupItemsByPillar(pass2.items, defaultChecklists.pillars);
    expect(g2.map((g) => [g.pillar.id, g.items.length])).toEqual([
      ["prince", 13],
      ["princess", 1],
    ]);

    const pass3 = passDefinition("both", defaultChecklists);
    const g3 = groupItemsByPillar(pass3.items, defaultChecklists.pillars);
    expect(g3.map((g) => [g.pillar.id, g.items.length])).toEqual([
      ["queen", 3],
      ["prince", 3],
      ["princess", 5],
    ]);
  });

  it("inserts [m:ss] timestamps at cursor position", () => {
    const res = insertTimestampAtCursor("Hello world", 6, 6, 134.9);
    expect(res.nextValue).toBe("Hello [2:14] world");
    expect(res.nextCursor).toBe(13);

    const replaced = insertTimestampAtCursor("ab cd ef", 3, 5, 5);
    expect(replaced.nextValue).toBe("ab [0:05]  ef");
    expect(replaced.nextCursor).toBe(10);
  });

  it("formats skip button label and disables at 0 left", () => {
    expect(skipButtonState(2)).toEqual({ label: "Skip topic · 2 left", disabled: false });
    expect(skipButtonState(1)).toEqual({ label: "Skip topic · 1 left", disabled: false });
    expect(skipButtonState(0)).toEqual({ label: "Skip topic · 0 left", disabled: true });
  });

  it("produces live plan-line status", () => {
    const ok = planLineStatus("Plan: KWA → SPELT + VAP → PEEP | Stance: Clear stand.");
    expect(ok.valid).toBe(true);
    expect(ok.message).toBe("Plan: KWA → SPELT → VAP → PEEP");

    const missing = planLineStatus("Just bullets without a plan line");
    expect(missing.valid).toBe(false);
    expect(missing.message).toBe("Start your notes with: Plan: … | Stance: …");
  });

  it("saves and reloads all 42 ratings, red flags, and pillar notes across 3 passes then locks", async () => {
    const beforeState = await mockApi.getTopicState();
    const offeredId = beforeState.offered?.topic.id ?? "t054";
    const doneBefore = beforeState.done;

    const afterCancelCheck = await mockApi.getTopicState();
    expect(afterCancelCheck.done).toBe(doneBefore);
    expect(afterCancelCheck.offered?.topic.id).toBe(offeredId);

    const sessionId = await mockApi.stopRecording({
      topic: "Test topic",
      topicCategory: "Technology",
      topicSource: "bank",
      topicId: offeredId,
      researchNotes: "Plan: KWA → SPELT → PEEP | Stance: Test stance.",
      researchSeconds: 60,
      targetSeconds: 300,
    });

    const audioRatings = Object.fromEntries(itemIdsForPass("audio").map((id) => [id, 2]));
    const videoRatings = Object.fromEntries(itemIdsForPass("video").map((id) => [id, 1]));
    const bothRatings = Object.fromEntries(itemIdsForPass("both").map((id) => [id, 2]));

    await mockApi.saveReview(sessionId, "audio", audioRatings, ["RF-A2"], {
      queen: "[0:42] Strong pace",
      princess: "Good hook",
    });
    await mockApi.saveReview(sessionId, "video", videoRatings, ["RF-B1"], {
      prince: "Hands visible",
    });
    await mockApi.saveReview(sessionId, "both", bothRatings, ["RF-C1"], {
      general: "Solid close",
    });

    const reloaded = await mockApi.getSession(sessionId);
    expect(reloaded.reviews).toHaveLength(3);
    expect(Object.keys(reloaded.reviews[0].ratings)).toHaveLength(17);
    expect(Object.keys(reloaded.reviews[1].ratings)).toHaveLength(14);
    expect(Object.keys(reloaded.reviews[2].ratings)).toHaveLength(11);
    expect(reloaded.reviews[0].redFlags).toEqual(["RF-A2"]);
    expect(reloaded.reviews[0].notesByPillar.queen).toBe("[0:42] Strong pace");
    expect(reloaded.transcriptRevealedAt).not.toBeNull();

    await expect(
      mockApi.saveReview(sessionId, "audio", audioRatings, [], {}),
    ).rejects.toMatchObject({ code: "locked" });

    await mockApi.saveFocusCheck(sessionId, "partly", "Held two pauses");
    const afterFocus = await mockApi.getSession(sessionId);
    expect(afterFocus.focusDone).toBe("partly");
    await mockApi.deleteSession(sessionId);
  });
});
