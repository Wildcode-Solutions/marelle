import { describe, expect, it } from "vitest";

import { paletSpot } from "../src/services/marelle";

describe("position du palet", () => {
  it("attend sur la Terre tant que la Marelle n’a pas commencé", () => {
    expect(paletSpot(["future", "future", "future"])).toBe(-1);
    expect(paletSpot([])).toBe(-1);
  });

  it("se pose sur la case en cours", () => {
    expect(paletSpot(["correct", "missed", "active", "future"])).toBe(2);
  });

  it("reste sur la dernière case jouée jusqu’à la question suivante", () => {
    expect(paletSpot(["correct", "missed", "future"])).toBe(1);
  });

  it("arrive au Ciel quand toutes les cases sont jouées", () => {
    expect(paletSpot(["correct", "missed", "correct"])).toBe(3);
  });
});
