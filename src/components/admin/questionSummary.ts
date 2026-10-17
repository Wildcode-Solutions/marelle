import type { AdminQuestionInput, QuestionKind } from "@/types/domain";

type SummarizedQuestion = Pick<
  AdminQuestionInput,
  "kind" | "choices" | "expectedAnswer" | "acceptedAnswers" | "answerUnit" | "items"
>;

export const kindLabels: Record<QuestionKind, string> = {
  multiple_choice: "QCM",
  true_false: "Vrai / faux",
  short_answer: "Réponse libre",
  numeric: "Réponse numérique",
  fill_in_blank: "Texte à trous",
  ordering: "Mise en ordre",
  matching: "Association",
};

export function isChoiceKind(kind: QuestionKind): boolean {
  return kind === "multiple_choice" || kind === "true_false";
}

export function isStructuredKind(kind: QuestionKind): boolean {
  return kind === "fill_in_blank" || kind === "ordering" || kind === "matching";
}

/** Résume la ou les bonnes réponses d’une question sur une ligne. */
export function answerSummary(question: SummarizedQuestion): string {
  if (isChoiceKind(question.kind)) {
    return question.choices
      .filter((choice) => choice.isCorrect)
      .map((choice) => choice.label)
      .join(" · ");
  }
  if (question.kind === "short_answer" || question.kind === "numeric") {
    const unit = question.answerUnit ? ` ${question.answerUnit}` : "";
    return [question.expectedAnswer ?? "", ...question.acceptedAnswers]
      .filter(Boolean)
      .map((answer) => `${answer}${unit}`)
      .join(" / ");
  }
  if (question.kind === "matching") {
    return question.items.map((item) => `${item.prompt} ↔ ${item.answer}`).join(" · ");
  }
  return question.items
    .map((item) => item.answer)
    .join(question.kind === "ordering" ? " → " : " · ");
}
