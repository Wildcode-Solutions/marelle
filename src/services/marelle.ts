import type { DailyChallenge } from "@/types/domain";

export type TileState = "active" | "correct" | "future" | "missed";

/** État de chaque case : la première question sans réponse est la case en cours. */
export function tileStates(challenge: DailyChallenge): TileState[] {
  const answers = new Map(
    challenge.participation.answers.map((answer) => [answer.questionId, answer.isCorrect]),
  );
  return tileStatesFrom(
    challenge.questions.map((question) => question.id),
    Object.fromEntries(answers),
    challenge.questions.find((question) => !answers.has(question.id))?.id ?? null,
  );
}

export function tileStatesFrom(
  questionIds: string[],
  answers: Record<string, boolean>,
  currentId: string | null,
): TileState[] {
  return questionIds.map((id) => {
    const isCorrect = answers[id];
    if (isCorrect !== undefined) return isCorrect ? "correct" : "missed";
    return id === currentId ? "active" : "future";
  });
}

export function isAnswered(state: TileState): boolean {
  return state === "correct" || state === "missed";
}

/**
 * Où se trouve le palet : l’indice de sa case, -1 pour la Terre, ou le nombre de cases pour le Ciel.
 * Entre deux questions, il attend sur la dernière case jouée.
 */
export function paletSpot(tiles: TileState[]): number {
  const active = tiles.indexOf("active");
  if (active >= 0) return active;
  if (tiles.length > 0 && tiles.every(isAnswered)) return tiles.length;
  return tiles.reduce((last, state, index) => (isAnswered(state) ? index : last), -1);
}
