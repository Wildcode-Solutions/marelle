import { describe, expect, it } from "vitest";

import { drawQuestions } from "../src/services/draw";

const kinds = ["multiple_choice", "true_false", "numeric", "fill_in_blank", "ordering", "matching"];
const pool = Array.from({ length: 24 }, (_, index) => ({
  id: `q${index}`,
  kind: kinds[index % kinds.length]!,
  difficulty: 1 + (index % 5),
  subject: { id: `s${index % 4}` },
  theme: { id: `t${index % 8}` },
}));

describe("drawQuestions", () => {
  it("draws distinct questions of varied kinds, easiest first", () => {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const drawn = drawQuestions(pool, { count: 5, lastUsed: new Map() });
      expect(new Set(drawn.map((question) => question.id)).size).toBe(5);
      expect(new Set(drawn.map((question) => question.kind)).size).toBeGreaterThanOrEqual(4);
      expect(new Set(drawn.map((question) => question.subject.id)).size).toBe(4);
      const difficulties = drawn.map((question) => question.difficulty);
      expect(difficulties).toEqual([...difficulties].sort((left, right) => left - right));
    }
  });

  it("prefers unused questions, then the oldest ones", () => {
    const lastUsed = new Map(
      pool.slice(3).map((question, index) => [question.id, index < 2 ? "2026-01-01" : "2026-12-01"]),
    );
    const drawn = drawQuestions(pool, { count: 5, lastUsed }).map((question) => question.id);
    expect(drawn).toEqual(expect.arrayContaining(["q0", "q1", "q2"]));

    const single = drawQuestions(pool.slice(3), { count: 1, lastUsed });
    expect(["q3", "q4"]).toContain(single[0]?.id);
  });

  it("changes the questions on a new draw and copes with a small pool", () => {
    const first = drawQuestions(pool, { count: 5, lastUsed: new Map() });
    const previous = new Set(first.map((question) => question.id));
    const second = drawQuestions(pool, { count: 5, lastUsed: new Map(), previous });
    expect(second.some((question) => previous.has(question.id))).toBe(false);
    expect(drawQuestions(pool.slice(0, 2), { count: 5, lastUsed: new Map() })).toHaveLength(2);
  });
});
