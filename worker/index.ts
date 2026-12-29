import { recordLastRequest, requireAdminUser, requireSessionUser } from "./lib/auth";
import { applyCors, assertAllowedOrigin, HttpError, json, preflight } from "./lib/http";
import {
  adminCatalog,
  adminQuestions,
  adminThemes,
  createAdminQuestion,
  createAdminTheme,
  updateAdminQuestion,
  updateAdminQuestionsStatus,
  updateAdminTheme,
} from "./routes/admin-content";
import { generateAdminQuestions } from "./routes/admin-ai";
import { adminUsers, updateAdminUser } from "./routes/admin-users";
import {
  adminDailyChallenges,
  adminDailyQuestionLibrary,
  createAdminDailyChallenge,
  deleteAdminDailyChallenge,
  updateAdminDailyChallenge,
} from "./routes/admin-daily-challenges";
import {
  adminSubjects,
  createAdminSubject,
  updateAdminSubject,
} from "./routes/admin-subjects";
import { adminOverview } from "./routes/admin";
import {
  accountDeletionSettings,
  deleteAccount,
  login,
  logout,
  me,
  register,
  schoolLevels,
  updateEmail,
  updatePassword,
  updateProfile,
} from "./routes/auth";
import { dashboard } from "./routes/dashboard";
import {
  answerDailyChallenge,
  dailyChallenge,
  finishDailyChallenge,
  startDailyChallenge,
} from "./routes/daily-challenge";
import { subjects } from "./routes/subjects";
import { profileSummary } from "./routes/profile";
import { progression } from "./routes/progression";
import { answerReview, review } from "./routes/review";
import {
  leagueMe,
  leagueLeaderboard,
  leagueHistory,
} from "./routes/league";
import {
  adminLeagues,
  adminProcessLeagues,
} from "./routes/admin-leagues";
import { currentLeagueWeek, processLeagueWeek } from "./lib/league";
import { createAppleDeletionIntent, oauthCallback, oauthExchange, oauthStart, startAppleDeletion } from "./routes/oauth";

function methodNotAllowed(request: Request, methods: string[]): Response {
  return json(request, { error: "Method not allowed" }, {
    status: 405,
    headers: { Allow: methods.join(", ") },
  });
}

const GENERATE_QUESTIONS_SUFFIX = "/generate-questions";

function pathIdentifier(pathname: string, prefix: string): string | null {
  if (!pathname.startsWith(prefix)) return null;
  const encodedId = pathname.slice(prefix.length);
  if (!encodedId || encodedId.includes("/")) return null;

  try {
    return decodeURIComponent(encodedId);
  } catch {
    throw new HttpError(400, "L’identifiant de la ressource est invalide.");
  }
}

async function recordLastRequestSafely(request: Request, env: Env): Promise<void> {
  try {
    await recordLastRequest(request, env);
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "Could not record the last authenticated request",
        method: request.method,
        path: new URL(request.url).pathname,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }
}

async function handleRequest(request: Request, env: Env): Promise<Response> {
  if (request.method === "OPTIONS") return preflight(request, env.ALLOWED_ORIGINS);
  // Apple envoie son formulaire de retour depuis son propre domaine ; l’état signé par cookie
  // protège cette route à la place du contrôle d’origine.
  const isAppleReturn = request.method === "POST" &&
    new URL(request.url).pathname === "/api/auth/oauth/apple/callback";
  if (!isAppleReturn) assertAllowedOrigin(request, env.ALLOWED_ORIGINS);
  await recordLastRequestSafely(request, env);

  const { pathname } = new URL(request.url);
  const oauthStartMatch = pathname.match(/^\/api\/auth\/oauth\/(google|apple)$/);
  if (oauthStartMatch) {
    if (request.method !== "GET") return methodNotAllowed(request, ["GET"]);
    return oauthStart(request, env, oauthStartMatch[1] as "google" | "apple");
  }
  const oauthCallbackMatch = pathname.match(/^\/api\/auth\/oauth\/(google|apple)\/callback$/);
  if (oauthCallbackMatch) {
    const allowed = oauthCallbackMatch[1] === "apple" ? "POST" : "GET";
    if (request.method !== allowed) return methodNotAllowed(request, [allowed]);
    return oauthCallback(request, env, oauthCallbackMatch[1] as "google" | "apple");
  }
  const adminUserId = pathIdentifier(pathname, "/api/admin/users/");
  if (adminUserId !== null) {
    if (request.method !== "PATCH") return methodNotAllowed(request, ["PATCH"]);
    const actor = await requireAdminUser(request, env);
    return updateAdminUser(request, env, actor, adminUserId);
  }

  const adminDailyChallengeId = pathIdentifier(pathname, "/api/admin/daily-challenges/");
  if (adminDailyChallengeId !== null) {
    if (request.method !== "PATCH" && request.method !== "DELETE") {
      return methodNotAllowed(request, ["PATCH", "DELETE"]);
    }
    await requireAdminUser(request, env);
    return request.method === "PATCH"
      ? updateAdminDailyChallenge(request, env, adminDailyChallengeId)
      : deleteAdminDailyChallenge(request, env, adminDailyChallengeId);
  }

  const generationThemeId = pathname.endsWith(GENERATE_QUESTIONS_SUFFIX)
    ? pathIdentifier(pathname.slice(0, -GENERATE_QUESTIONS_SUFFIX.length), "/api/admin/themes/")
    : null;
  if (generationThemeId !== null) {
    if (request.method !== "POST") return methodNotAllowed(request, ["POST"]);
    await requireAdminUser(request, env);
    return generateAdminQuestions(request, env, generationThemeId);
  }

  const adminThemeId = pathIdentifier(pathname, "/api/admin/themes/");
  if (adminThemeId !== null) {
    if (request.method !== "PATCH") return methodNotAllowed(request, ["PATCH"]);
    await requireAdminUser(request, env);
    return updateAdminTheme(request, env, adminThemeId);
  }

  const adminQuestionId = pathIdentifier(pathname, "/api/admin/questions/");
  if (adminQuestionId !== null) {
    if (request.method !== "PATCH") return methodNotAllowed(request, ["PATCH"]);
    await requireAdminUser(request, env);
    return updateAdminQuestion(request, env, adminQuestionId);
  }

  const adminSubjectId = pathIdentifier(pathname, "/api/admin/subjects/");
  if (adminSubjectId !== null) {
    if (request.method !== "PATCH") return methodNotAllowed(request, ["PATCH"]);
    await requireAdminUser(request, env);
    return updateAdminSubject(request, env, adminSubjectId);
  }

  switch (pathname) {
    case "/api/health":
      if (request.method !== "GET") return methodNotAllowed(request, ["GET"]);
      await env.DB.prepare("SELECT 1").first();
      return json(request, { status: "ok", services: { database: "ok" } });

    case "/api/auth/register":
      return request.method === "POST"
        ? register(request, env)
        : methodNotAllowed(request, ["POST"]);

    case "/api/auth/oauth/exchange":
      return request.method === "POST"
        ? oauthExchange(request, env)
        : methodNotAllowed(request, ["POST"]);

    case "/api/auth/login":
      return request.method === "POST"
        ? login(request, env)
        : methodNotAllowed(request, ["POST"]);

    case "/api/auth/logout":
      return request.method === "POST"
        ? logout(request, env)
        : methodNotAllowed(request, ["POST"]);

    case "/api/auth/me": {
      if (request.method === "GET") return me(request, env);
      if (request.method === "PATCH") {
        const user = await requireSessionUser(request, env);
        return updateProfile(request, env, user);
      }
      return methodNotAllowed(request, ["GET", "PATCH"]);
    }

    case "/api/account/email": {
      if (request.method !== "PATCH") return methodNotAllowed(request, ["PATCH"]);
      const user = await requireSessionUser(request, env);
      return updateEmail(request, env, user);
    }

    case "/api/account/password": {
      if (request.method !== "PATCH") return methodNotAllowed(request, ["PATCH"]);
      const user = await requireSessionUser(request, env);
      return updatePassword(request, env, user);
    }

    case "/api/account": {
      if (request.method !== "DELETE" && request.method !== "GET") return methodNotAllowed(request, ["GET", "DELETE"]);
      const user = await requireSessionUser(request, env);
      if (request.method === "GET") return json(request, await accountDeletionSettings(env, user.id));
      return deleteAccount(request, env, user);
    }

    case "/api/account/apple-deletion": {
      if (request.method !== "POST") return methodNotAllowed(request, ["POST"]);
      const user = await requireSessionUser(request, env);
      return createAppleDeletionIntent(request, env, user.id);
    }

    case "/api/auth/oauth/apple/delete-account":
      return request.method === "GET" ? startAppleDeletion(request, env) : methodNotAllowed(request, ["GET"]);

    case "/api/profile": {
      if (request.method !== "GET") return methodNotAllowed(request, ["GET"]);
      const user = await requireSessionUser(request, env);
      return profileSummary(request, env, user.id);
    }

    case "/api/progression": {
      if (request.method !== "GET") return methodNotAllowed(request, ["GET"]);
      const user = await requireSessionUser(request, env);
      return progression(request, env, user);
    }

    case "/api/review": {
      if (request.method !== "GET") return methodNotAllowed(request, ["GET"]);
      const user = await requireSessionUser(request, env);
      return review(request, env, user);
    }

    case "/api/review/answer": {
      if (request.method !== "POST") return methodNotAllowed(request, ["POST"]);
      const user = await requireSessionUser(request, env);
      return answerReview(request, env, user.id);
    }

    case "/api/school-levels":
      if (request.method !== "GET") return methodNotAllowed(request, ["GET"]);
      await requireSessionUser(request, env);
      return schoolLevels(request, env);

    case "/api/dashboard": {
      if (request.method !== "GET") return methodNotAllowed(request, ["GET"]);
      const user = await requireSessionUser(request, env);
      return dashboard(request, env, user.id);
    }

    case "/api/daily-challenge": {
      if (request.method !== "GET") return methodNotAllowed(request, ["GET"]);
      const user = await requireSessionUser(request, env);
      return dailyChallenge(request, env, user);
    }

    case "/api/daily-challenge/start": {
      if (request.method !== "POST") return methodNotAllowed(request, ["POST"]);
      const user = await requireSessionUser(request, env);
      return startDailyChallenge(request, env, user);
    }

    case "/api/daily-challenge/answer": {
      if (request.method !== "POST") return methodNotAllowed(request, ["POST"]);
      const user = await requireSessionUser(request, env);
      return answerDailyChallenge(request, env, user.id);
    }

    case "/api/daily-challenge/finish": {
      if (request.method !== "POST") return methodNotAllowed(request, ["POST"]);
      const user = await requireSessionUser(request, env);
      return finishDailyChallenge(request, env, user);
    }

    case "/api/admin/overview":
      if (request.method !== "GET") return methodNotAllowed(request, ["GET"]);
      await requireAdminUser(request, env);
      return adminOverview(request, env);

    case "/api/admin/users":
      if (request.method !== "GET") return methodNotAllowed(request, ["GET"]);
      await requireAdminUser(request, env);
      return adminUsers(request, env);

    case "/api/admin/daily-challenges":
      if (request.method !== "GET" && request.method !== "POST") {
        return methodNotAllowed(request, ["GET", "POST"]);
      }
      await requireAdminUser(request, env);
      return request.method === "GET"
        ? adminDailyChallenges(request, env)
        : createAdminDailyChallenge(request, env);

    case "/api/admin/daily-question-library":
      if (request.method !== "GET") return methodNotAllowed(request, ["GET"]);
      await requireAdminUser(request, env);
      return adminDailyQuestionLibrary(request, env);

    case "/api/admin/catalog":
      if (request.method !== "GET") return methodNotAllowed(request, ["GET"]);
      await requireAdminUser(request, env);
      return adminCatalog(request, env);

    case "/api/admin/subjects":
      if (request.method !== "GET" && request.method !== "POST") {
        return methodNotAllowed(request, ["GET", "POST"]);
      }
      await requireAdminUser(request, env);
      return request.method === "GET"
        ? adminSubjects(request, env)
        : createAdminSubject(request, env);

    case "/api/admin/themes":
      if (request.method !== "GET" && request.method !== "POST") {
        return methodNotAllowed(request, ["GET", "POST"]);
      }
      await requireAdminUser(request, env);
      return request.method === "GET"
        ? adminThemes(request, env)
        : createAdminTheme(request, env);

    case "/api/admin/questions":
      if (!["GET", "POST", "PATCH"].includes(request.method)) {
        return methodNotAllowed(request, ["GET", "POST", "PATCH"]);
      }
      await requireAdminUser(request, env);
      if (request.method === "GET") return adminQuestions(request, env);
      return request.method === "PATCH"
        ? updateAdminQuestionsStatus(request, env)
        : createAdminQuestion(request, env);

    case "/api/subjects":
      return request.method === "GET"
        ? subjects(request, env)
        : methodNotAllowed(request, ["GET"]);

    case "/api/league/me": {
      if (request.method !== "GET") return methodNotAllowed(request, ["GET"]);
      const user = await requireSessionUser(request, env);
      return leagueMe(request, env, user.id);
    }

    case "/api/league/leaderboard": {
      if (request.method !== "GET") return methodNotAllowed(request, ["GET"]);
      const user = await requireSessionUser(request, env);
      return leagueLeaderboard(request, env, user.id);
    }

    case "/api/league/history": {
      if (request.method !== "GET") return methodNotAllowed(request, ["GET"]);
      const user = await requireSessionUser(request, env);
      return leagueHistory(request, env, user.id);
    }

    case "/api/admin/leagues": {
      if (request.method !== "GET") return methodNotAllowed(request, ["GET"]);
      await requireAdminUser(request, env);
      return adminLeagues(request, env);
    }

    case "/api/admin/leagues/process": {
      if (request.method !== "POST") return methodNotAllowed(request, ["POST"]);
      await requireAdminUser(request, env);
      return adminProcessLeagues(request, env);
    }

    default:
      return json(request, { error: "Not found" }, { status: 404 });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return applyCors(await handleRequest(request, env), request, env.ALLOWED_ORIGINS);
    } catch (error) {
      if (error instanceof HttpError) {
        return applyCors(
          json(request, { error: error.message }, { status: error.status }),
          request,
          env.ALLOWED_ORIGINS,
        );
      }

      console.error(
        JSON.stringify({
          message: "Unhandled request error",
          method: request.method,
          path: new URL(request.url).pathname,
          error: error instanceof Error ? error.message : String(error),
        }),
      );

      return applyCors(
        json(request, { error: "Internal server error" }, { status: 500 }),
        request,
        env.ALLOWED_ORIGINS,
      );
    }
  },

  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    // Traitement de la semaine qui vient de se terminer (dimanche 23h30 Paris)
    const previousWeekDate = new Date();
    previousWeekDate.setDate(previousWeekDate.getDate() - 1); // hier = dimanche
    const previousWeek = currentLeagueWeek(previousWeekDate);
    const result = await processLeagueWeek(env, previousWeek.id);
    console.info(
      JSON.stringify({
        message: "League week cron completed",
        weekId: previousWeek.id,
        processed: result.processed,
        alreadyDone: result.alreadyDone,
      }),
    );
  },
} satisfies ExportedHandler<Env>;
