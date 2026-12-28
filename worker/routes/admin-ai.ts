import { HttpError, json } from "../lib/http";
import { normalizeAnswer } from "../lib/questions";
import { questionInput, themeById, type QuestionInput, type ThemeRow } from "./admin-content";

const MISTRAL_ENDPOINT = "https://api.mistral.ai/v1/chat/completions";
const DEFAULT_MODEL = "mistral-large-latest";
const QUESTION_COUNT = 10;
const REQUEST_TIMEOUT_MS = 90_000;

declare global {
  interface Env {
    MISTRAL_API_KEY?: string;
    MISTRAL_MODEL?: string;
  }
}

type GeneratedQuestion = Omit<QuestionInput, "themeId">;

const SYSTEM_PROMPT = `Tu es un professeur expérimenté de l’Éducation nationale française qui rédige des exercices
pour une application de révision destinée à des élèves. Tes questions sont exactes, sans ambiguïté,
adaptées au niveau indiqué et conformes aux programmes officiels. Tu écris en français (sauf pour les
matières de langue vivante, où la question peut être dans la langue étudiée). Tu réponds uniquement
avec un objet JSON valide, sans texte autour.`;

const FORMAT_GUIDE = `Format de réponse : {"questions": [ ... ]}. Chaque question est un objet parmi :

- QCM : {"kind": "multiple_choice", "prompt": "...", "choices": [{"label": "...", "isCorrect": true}, {"label": "...", "isCorrect": false}], "explanation": "...", "difficulty": 2}
  3 ou 4 propositions (6 au maximum), au moins une correcte, distracteurs plausibles.
- Vrai/faux : {"kind": "true_false", "prompt": "Affirmation à juger", "answer": true, "explanation": "...", "difficulty": 1}
- Réponse numérique : {"kind": "numeric", "prompt": "...", "expectedAnswer": "12.5", "numericTolerance": 0, "answerUnit": "cm", "explanation": "...", "difficulty": 3}
  expectedAnswer est un nombre écrit avec un point décimal ; answerUnit peut être "".
- Texte à trous : {"kind": "fill_in_blank", "prompt": "La capitale de la France est {{1}}.", "items": [{"answer": "Paris", "acceptedAnswers": []}], "distractors": ["Lyon", "Marseille", "Bruxelles"], "explanation": "...", "difficulty": 2}
  L’élève place des mots-étiquettes dans la phrase : chaque answer fait un à trois mots. distractors contient
  3 mots pièges plausibles, de même nature que les réponses, mais faux dans tous les trous. Les repères {{1}}, {{2}}… apparaissent dans l’ordre, avec exactement un élément items par repère (6 au maximum).
- Mise en ordre : {"kind": "ordering", "prompt": "Range du plus petit au plus grand.", "items": [{"answer": "premier"}, {"answer": "deuxième"}, {"answer": "troisième"}], "explanation": "...", "difficulty": 3}
  items est donné dans l’ordre correct (3 à 6 éléments).
- Association : {"kind": "matching", "prompt": "Associe chaque pays à sa capitale.", "items": [{"prompt": "France", "answer": "Paris"}, {"prompt": "Italie", "answer": "Rome"}, {"prompt": "Espagne", "answer": "Madrid"}], "explanation": "...", "difficulty": 2}
  3 à 6 paires.

Règles : prompt fait entre 10 et 400 caractères ; chaque proposition fait au plus 120 caractères ;
explanation (au plus 400 caractères) explique brièvement pourquoi la réponse est correcte ;
difficulty est un entier de 1 (facile) à 5 (difficile).`;

function themeDescription(theme: ThemeRow): string {
  return [
    `Matière : ${theme.subject_name}`,
    `Niveau : ${theme.school_level_label}`,
    `Thème : ${theme.title}`,
    theme.summary ? `Description du thème : ${theme.summary}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

function userPrompt(theme: ThemeRow, existingPrompts: string[]): string {
  const existing = existingPrompts.length
    ? `\n\nQuestions déjà présentes dans ce thème (ne les reformule pas, couvre d’autres notions) :\n${existingPrompts
        .map((prompt) => `- ${prompt}`)
        .join("\n")}`
    : "";

  return `${themeDescription(theme)}${existing}

Rédige ${QUESTION_COUNT} nouvelles questions différentes sur ce thème. Varie les formats : environ 4 QCM,
puis un mélange de vrai/faux, textes à trous, mises en ordre et associations, et
des réponses numériques seulement si la matière s’y prête. Répartis les difficultés de 1 à 4.

${FORMAT_GUIDE}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizedPrompt(prompt: string): string {
  return prompt
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^\p{Letter}\p{Number}]+/gu, " ")
    .trim()
    .toLocaleLowerCase("fr");
}

/** Garde les mots pièges exploitables : un mot en double ou correct ne doit pas faire perdre la question. */
function usableDistractors(value: unknown, items: unknown): string[] {
  const seen = new Set(
    (Array.isArray(items) ? items : []).flatMap((item) =>
      isRecord(item)
        ? [item.answer, ...(Array.isArray(item.acceptedAnswers) ? item.acceptedAnswers : [])]
            .filter((answer) => typeof answer === "string")
            .map(normalizeAnswer)
        : [],
    ),
  );
  const words: string[] = [];
  for (const word of Array.isArray(value) ? value : []) {
    if (typeof word !== "string" || !word.trim() || word.trim().length > 60) continue;
    const key = normalizeAnswer(word);
    if (seen.has(key)) continue;
    seen.add(key);
    words.push(word.trim());
  }
  return words.slice(0, 6);
}

/**
 * Adapte une question proposée par le modèle au format de l’API, puis la fait passer par la même
 * validation que les questions saisies à la main. Une question invalide est écartée.
 */
function toQuestion(candidate: unknown, themeId: string): GeneratedQuestion | null {
  if (!isRecord(candidate)) return null;

  const difficultyValue = Number(candidate.difficulty);
  const difficulty = Number.isInteger(difficultyValue)
    ? Math.min(5, Math.max(1, difficultyValue))
    : 2;
  const body: Record<string, unknown> = {
    ...candidate,
    themeId,
    status: "draft",
    difficulty,
    xpReward: 5 + difficulty * 5,
    explanation: typeof candidate.explanation === "string" ? candidate.explanation : "",
  };

  if (candidate.kind === "true_false") {
    if (typeof candidate.answer !== "boolean") return null;
    body.choices = [
      { label: "Vrai", isCorrect: candidate.answer },
      { label: "Faux", isCorrect: !candidate.answer },
    ];
  }
  if (candidate.kind === "numeric" && typeof candidate.expectedAnswer === "number") {
    body.expectedAnswer = String(candidate.expectedAnswer);
  }
  if (Array.isArray(candidate.items)) {
    body.items = candidate.items.map((item) =>
      isRecord(item)
        ? {
            prompt: typeof item.prompt === "string" ? item.prompt : "",
            answer: typeof item.answer === "string" ? item.answer : String(item.answer ?? ""),
            acceptedAnswers: Array.isArray(item.acceptedAnswers) ? item.acceptedAnswers : [],
          }
        : item,
    );
  }

  if (candidate.kind === "fill_in_blank") {
    body.distractors = usableDistractors(candidate.distractors, body.items);
  }

  try {
    const { themeId: _themeId, ...question } = questionInput(body);
    return question;
  } catch (error) {
    if (error instanceof HttpError) return null;
    throw error;
  }
}

/**
 * Mistral Large 4 raisonne toujours, avec un effort « high » par défaut trop lent pour ce besoin.
 * Les autres modèles refusent la valeur « low » (erreur 400) : on ne leur envoie rien.
 */
function reasoningOptions(model: string): { reasoning_effort?: "low" } {
  return /^mistral-large-(latest|4)/.test(model) ? { reasoning_effort: "low" } : {};
}

/**
 * Le contenu est une chaîne, ou une liste de blocs quand le modèle raisonne : seuls les blocs
 * « text » portent la réponse, les blocs « thinking » sont ignorés.
 */
function messageText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((chunk) =>
      isRecord(chunk) && chunk.type === "text" && typeof chunk.text === "string" ? chunk.text : "",
    )
    .join("");
}

async function callMistral(env: Env, theme: ThemeRow, existingPrompts: string[]): Promise<unknown[]> {
  const model = env.MISTRAL_MODEL || DEFAULT_MODEL;
  let response: Response;
  try {
    response = await fetch(MISTRAL_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.MISTRAL_API_KEY}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        model,
        ...reasoningOptions(model),
        temperature: 0.7,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt(theme, existingPrompts) },
        ],
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      throw new HttpError(504, "Mistral n’a pas répondu à temps. Réessaie dans un instant.");
    }
    throw new HttpError(502, "Impossible de contacter le service Mistral.");
  }

  if (!response.ok) {
    console.error("Mistral request failed", response.status, await response.text());
    if (response.status === 401) {
      throw new HttpError(502, "La clé API Mistral est refusée. Vérifie MISTRAL_API_KEY.");
    }
    if (response.status === 429) {
      throw new HttpError(503, "Le quota Mistral est atteint. Réessaie dans quelques instants.");
    }
    throw new HttpError(502, `Le service Mistral a renvoyé une erreur (${response.status}).`);
  }

  const completion: unknown = await response.json();
  const content = messageText(
    isRecord(completion) && Array.isArray(completion.choices)
      ? (completion.choices[0] as { message?: { content?: unknown } } | undefined)?.message?.content
      : undefined,
  );
  if (!content) {
    throw new HttpError(502, "La réponse de Mistral est vide ou inattendue.");
  }

  try {
    const parsed: unknown = JSON.parse(content);
    if (isRecord(parsed) && Array.isArray(parsed.questions)) return parsed.questions;
  } catch {
    // Traité juste en dessous avec un message unique.
  }
  console.error("Mistral returned unparsable content", content.slice(0, 2_000));
  throw new HttpError(502, "Mistral a renvoyé un contenu illisible. Relance la génération.");
}

export async function generateAdminQuestions(
  request: Request,
  env: Env,
  themeId: string,
): Promise<Response> {
  if (!env.MISTRAL_API_KEY) {
    throw new HttpError(
      503,
      "La génération par IA n’est pas configurée : la clé MISTRAL_API_KEY est absente.",
    );
  }

  const theme = await themeById(env, themeId);
  if (!theme) throw new HttpError(404, "Thème introuvable.");

  const { results } = await env.DB.prepare(
    "SELECT prompt FROM questions WHERE chapter_id = ?1 ORDER BY created_at DESC LIMIT 60",
  )
    .bind(themeId)
    .all<{ prompt: string }>();
  const existingPrompts = results.map((row) => row.prompt);

  const candidates = await callMistral(env, theme, existingPrompts);
  const seenPrompts = new Set(existingPrompts.map(normalizedPrompt));
  const questions: GeneratedQuestion[] = [];
  let rejectedCount = 0;
  for (const candidate of candidates.slice(0, QUESTION_COUNT * 2)) {
    const question = toQuestion(candidate, themeId);
    const key = question ? normalizedPrompt(question.prompt) : "";
    if (!question || seenPrompts.has(key)) {
      rejectedCount += 1;
      continue;
    }
    seenPrompts.add(key);
    questions.push(question);
    if (questions.length === QUESTION_COUNT) break;
  }

  if (questions.length === 0) {
    throw new HttpError(502, "Aucune question exploitable n’a été générée. Relance la génération.");
  }

  return json(request, { questions, rejectedCount });
}
