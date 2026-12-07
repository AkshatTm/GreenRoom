import { describe, expect, it } from "vitest";
import { allItemIds, defaultChecklists, itemIdsForPass } from "@/lib/config";
import {
  findUnrated,
  isValidRating,
  manualPillarPct,
  mergeRatings,
  pickRatingsFor,
  selfScore,
} from "@/lib/scoring";

function ratingsOf(ids: string[], value: number) {
  return Object.fromEntries(ids.map((id) => [id, value]));
}

describe("selfScore (positive scale)", () => {
  it("is 0 when every item is Missing (0)", () => {
    expect(selfScore(ratingsOf(itemIdsForPass("audio"), 0), itemIdsForPass("audio"))).toBe(0);
  });

  it("is 100 when every item is Strong (2)", () => {
    expect(selfScore(ratingsOf(itemIdsForPass("audio"), 2), itemIdsForPass("audio"))).toBe(100);
  });

  it("is 50 when every item is Partly (1)", () => {
    expect(selfScore(ratingsOf(itemIdsForPass("video"), 1), itemIdsForPass("video"))).toBe(50);
  });

  it("rounds according to round(100 * sum / (2 * N))", () => {
    const ids = itemIdsForPass("video");
    const ratings = { ...ratingsOf(ids, 2), B1: 1 };
    expect(selfScore(ratings, ids)).toBe(Math.round((100 * 27) / 28));
  });

  it("computes manual pillar percentage across all passes", () => {
    const ratings = {
      ...ratingsOf(itemIdsForPass("audio"), 2),
      ...ratingsOf(itemIdsForPass("video"), 1),
      ...ratingsOf(itemIdsForPass("both"), 0),
    };
    expect(manualPillarPct(ratings, defaultChecklists, "queen")).toBe(81.3);
    expect(manualPillarPct(ratings, defaultChecklists, "prince")).toBe(40.6);
    expect(manualPillarPct(ratings, defaultChecklists, "princess")).toBe(45);
  });

  it("applies the formula across all 42 items for the overall score", () => {
    const audio = ratingsOf(itemIdsForPass("audio"), 2);
    const video = ratingsOf(itemIdsForPass("video"), 0);
    const both = ratingsOf(itemIdsForPass("both"), 1);
    const overall = selfScore(mergeRatings([audio, video, both]), allItemIds());
    expect(overall).toBe(Math.round((100 * (34 + 0 + 11)) / 84));
  });
});

describe("rating helpers", () => {
  it("finds unrated items", () => {
    expect(findUnrated(["A1", "A2", "A3"], { A2: 0 })).toEqual(["A1", "A3"]);
  });

  it("treats a zero rating as rated", () => {
    expect(findUnrated(["A1"], { A1: 0 })).toEqual([]);
  });

  it("validates allowed ratings", () => {
    expect(isValidRating(0)).toBe(true);
    expect(isValidRating(1)).toBe(true);
    expect(isValidRating(2)).toBe(true);
    expect(isValidRating(3)).toBe(false);
    expect(isValidRating("1")).toBe(false);
  });

  it("picks only ratings that belong to the given items", () => {
    expect(pickRatingsFor(["A1"], { A1: 2, B1: 1 })).toEqual({ A1: 2 });
  });
});
