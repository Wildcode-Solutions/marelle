import type { AdminQuestionInput, QuestionKind } from "@/types/domain";

export type SummarizedQuestion = Pick<
  AdminQuestionInput,
  | "kind"
  | "prompt"
  | "explanation"
  | "difficulty"
  | "choices"
  | "expectedAnswer"
  | "acceptedAnswers"
  | "answerUnit"
  | "items"
  | "distractors"
>;

export const kindLabels: Record<QuestionKind, string> = {
  multiple_choice: "QCM",
  true_false: "Vrai ou faux",
  numeric: "Calcul",
  fill_in_blank: "Texte à trous",
  ordering: "Mise en ordre",
  matching: "Association",
};

export const kindOptions = Object.entries(kindLabels) as [QuestionKind, string][];

export function isChoiceKind(kind: QuestionKind): boolean {
  return kind === "multiple_choice" || kind === "true_false";
}

export function isStructuredKind(kind: QuestionKind): boolean {
  return kind === "fill_in_blank" || kind === "ordering" || kind === "matching";
}

/** Énoncé découpé autour des trous : `blank` vaut le numéro du trou, ou null pour du texte. */
export function promptParts(prompt: string): Array<{ text: string; blank: number | null }> {
  return prompt
    .split(/\{\{(\d+)\}\}/)
    .map((text, index) => ({ text, blank: index % 2 === 1 ? Number(text) : null }))
    .filter((part) => part.blank !== null || part.text !== "");
}

/** Énoncé sur une ligne, sans les marqueurs techniques des trous. */
export function plainPrompt(prompt: string): string {
  return prompt.replace(/\{\{\d+\}\}/g, "……");
}
