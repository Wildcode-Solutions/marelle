import { currentAppDate } from "../lib/date";
import { HttpError, json, readJsonObject } from "../lib/http";
import { evaluateAnswer } from "../lib/questions";
import {
  answerSubmission,
  buildQuestions,
  requiredIdentifier,
  type QuestionRow,
} from "./daily-challenge";

const SESSION_SIZE = 10;

interface ReviewRow {
  last_answered_at: string;
  question_id: string;
}

/**
 * Les erreurs à retravailler. Une question ratée revient à partir du lendemain (heure de Paris) et
 * reste dans la file jusqu’à ce qu’elle soit réussie. Les questions d’une Marelle du jour pas
 * encore terminée sont écartées, pour que l’entraînement n’en dévoile pas la réponse.
 */
export async function reviewQueue(env: Env, userId: string) {
  const today = currentAppDate();
  const { results } = await env.DB.prepare(
    `SELECT uqp.question_id, uqp.last_answered_at
     FROM user_question_progress uqp
     JOIN questions q ON q.id = uqp.question_id
     WHERE uqp.user_id = ?1
       AND uqp.status = 'review'
       AND q.status = 'published'
       AND uqp.question_id NOT IN (
         SELECT dcq.question_id
         FROM daily_challenges dc
         JOIN daily_challenge_questions dcq ON dcq.daily_challenge_id = dc.id
         WHERE dc.publication_date = ?2
           AND dc.status = 'published'
           AND NOT EXISTS (
             SELECT 1 FROM daily_challenge_attempts dca
             WHERE dca.daily_challenge_id = dc.id
               AND dca.user_id = ?1
               AND dca.completed_at IS NOT NULL
           )
       )
     ORDER BY uqp.last_answered_at, uqp.question_id`,
  )
    .bind(userId, today)
    .all<ReviewRow>();

  // D1 enregistre les dates en UTC, sans le suffixe « Z ».
  const due = results.filter(
    (row) => currentAppDate(new Date(`${row.last_answered_at.replace(" ", "T")}Z`)) < today,
  );
  return { due, waitingCount: results.length - due.length };
}

export async function review(
  request: Request,
  env: Env,
  { id: userId, role }: { id: string; role: "student" | "admin" },
): Promise<Response> {
  const { due, waitingCount } = await reviewQueue(env, userId);
  const ids = due.slice(0, SESSION_SIZE).map((row) => row.question_id);
  let questions: Awaited<ReturnType<typeof buildQuestions>> = [];

  if (ids.length) {
    const { results } = await env.DB.prepare(
      `SELECT
        q.id,
        COALESCE(q.response_kind, q.kind) AS kind,
        q.prompt,
        q.difficulty,
        q.answer_unit,
        q.distractors,
        c.title AS theme_title,
        picked.key + 1 AS position,
        ac.id AS choice_id,
        ac.label AS choice_label,
        ac.position AS choice_position,
        qi.id AS item_id,
        qi.item_prompt,
        qi.item_answer,
        qi.accepted_answers AS item_accepted_answers,
        qi.position AS item_position
       FROM json_each(?1) AS picked
       JOIN questions q ON q.id = picked.value
       JOIN chapters c ON c.id = q.chapter_id
       LEFT JOIN answer_choices ac ON ac.question_id = q.id
       LEFT JOIN question_items qi ON qi.question_id = q.id
       ORDER BY picked.key, ac.position, qi.position`,
    )
      .bind(JSON.stringify(ids))
      .all<QuestionRow>();
    questions = await buildQuestions(
      env,
      results,
      `review:${userId}:${currentAppDate()}`,
      role === "admin",
    );
  }

  return json(request, { questions, dueCount: due.length, waitingCount });
}

/** L’entraînement ne rapporte ni XP ni série : il met seulement à jour la file des erreurs. */
export async function answerReview(
  request: Request,
  env: Env,
  userId: string,
): Promise<Response> {
  const body = await readJsonObject(request);
  const questionId = requiredIdentifier(body, "questionId");
  const submission = answerSubmission(body);

  const { due } = await reviewQueue(env, userId);
  const entry = due.find((row) => row.question_id === questionId);
  if (!entry) throw new HttpError(409, "Cette question n’est pas à retravailler pour le moment.");

  const evaluation = await evaluateAnswer(env, questionId, submission);
  const update = await env.DB.prepare(
    `UPDATE user_question_progress
     SET
       status = CASE
         WHEN ?3 = 0 THEN 'review'
         WHEN correct_answers + 1 >= 3 THEN 'mastered'
         ELSE 'learning'
       END,
       attempts = attempts + 1,
       correct_answers = correct_answers + ?3,
       last_answered_at = CURRENT_TIMESTAMP,
       next_review_at = CASE
         WHEN ?3 = 1 THEN datetime('now', '+2 days')
         ELSE datetime('now', '+1 day')
       END
     WHERE user_id = ?1 AND question_id = ?2 AND last_answered_at = ?4`,
  )
    .bind(userId, questionId, evaluation.isCorrect ? 1 : 0, entry.last_answered_at)
    .run();
  if (update.meta.changes !== 1) {
    throw new HttpError(409, "Cette question a déjà reçu une réponse.");
  }

  return json(request, { feedback: evaluation });
}
