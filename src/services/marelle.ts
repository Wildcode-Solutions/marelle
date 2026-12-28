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
