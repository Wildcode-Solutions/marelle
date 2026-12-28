import { normalizeAnswer } from "./questions";
import { stableShuffle } from "./shuffle";

/** Nombre de mots pièges ajoutés aux bonnes réponses. */
const TARGET_DISTRACTORS = 3;

interface CandidateRow {
  question_id: string;
  word: string;
}

function isNumeric(value: string): boolean {
  return /^[-+]?\d+(?:[.,\s]\d+)*$/.test(value.trim());
}

/**
 * Réponses d’autres textes à trous du même niveau, celles du même thème d’abord. Elles complètent
 * la banque de mots des questions qui n’ont pas (assez) de mots pièges.
 */
export async function candidateWords(
  env: Env,
  questionIds: string[],
): Promise<Map<string, string[]>> {
  const words = new Map<string, string[]>();
  if (questionIds.length === 0) return words;

  const { results } = await env.DB.prepare(
    `SELECT q.id AS question_id, qi.item_answer AS word
     FROM questions q
     JOIN chapters c ON c.id = q.chapter_id
     JOIN chapters other_c
       ON other_c.subject_id = c.subject_id AND other_c.school_level_id = c.school_level_id
     JOIN questions other
       ON other.chapter_id = other_c.id
      AND other.id <> q.id
      AND other.response_kind = 'fill_in_blank'
      AND other.status = 'published'
     JOIN question_items qi ON qi.question_id = other.id
     WHERE q.id IN (SELECT value FROM json_each(?1))
     ORDER BY q.id, other.chapter_id <> q.chapter_id, other.id, qi.position`,
  )
    .bind(JSON.stringify(questionIds))
    .all<CandidateRow>();

  for (const row of results) {
    words.set(row.question_id, [...(words.get(row.question_id) ?? []), row.word]);
  }
  return words;
}

/**
 * Compose la banque de mots d’un texte à trous : les bonnes réponses et des mots pièges, mélangés.
 * Renvoie une liste vide si le choix serait trop évident ; l’élève écrit alors ses réponses.
 */
export function buildWordBank(
  blank: { answers: string[]; accepted: string[]; candidates: string[]; distractors: string[] },
  seed: string,
): string[] {
  const used = new Set([...blank.answers, ...blank.accepted].map(normalizeAnswer));
  const answersAreNumeric = blank.answers.some(isNumeric);
  const distractors: string[] = [];
  const add = (word: string): void => {
    const key = normalizeAnswer(word);
    if (used.has(key)) return;
    used.add(key);
    distractors.push(word);
  };

  blank.distractors.forEach(add);
  for (const word of blank.candidates) {
    if (distractors.length >= TARGET_DISTRACTORS) break;
    if (isNumeric(word) === answersAreNumeric) add(word);
  }

  const isGuessable = distractors.length < 2 && blank.answers.length < 3;
  return isGuessable ? [] : stableShuffle([...blank.answers, ...distractors], seed);
}
