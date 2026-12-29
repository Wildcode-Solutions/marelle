import { Capacitor } from "@capacitor/core";

import type {
  AdminCatalog,
  AdminDailyChallenge,
  AdminDailyChallengeInput,
  AdminDailyQuestion,
  AdminDraftsResponse,
  AdminGeneratedQuestionsResponse,
  AdminLeagueStats,
  AdminOverview,
  AdminQuestion,
  AdminQuestionInput,
  AdminSubject,
  AdminSubjectInput,
  AdminSubjectsResponse,
  AdminTheme,
  AdminThemeInput,
  AdminThemesResponse,
  AdminUser,
  AdminUsersResponse,
  AuthResponse,
  DailyChallengeAnswerInput,
  DailyChallengeAnswerResponse,
  DailyChallengeResponse,
  DashboardData,
  LeagueHistoryResponse,
  LeagueLeaderboardResponse,
  LeagueMe,
  LoginInput,
  ProfileResponse,
  ProgressionResponse,
  QuestionStatus,
  RegisterInput,
  SchoolLevelsResponse,
  UpdateAdminUserInput,
  UpdatePasswordInput,
  UpdateProfileInput,
  UserRole,
  QuestionSubmission,
  ReviewResponse,
} from "@/types/domain";

export const API_BASE_URL = (import.meta.env.VITE_API_URL ||
  (Capacitor.isNativePlatform() ? "https://marelle.wildcode-solutions.com" : "")).replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Message à afficher pour une erreur : celui de l’API s’il existe, sinon un texte générique. */
export function errorText(error: unknown): string {
  return error instanceof ApiError ? error.message : "Une erreur inattendue est survenue. Réessaie.";
}

async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body) headers.set("Content-Type", "application/json");

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    credentials: "include",
    headers,
  });

  if (!response.ok) {
    let message = `La requête a échoué (${response.status}).`;
    try {
      const body: unknown = await response.json();
      if (
        typeof body === "object" &&
        body !== null &&
        "error" in body &&
        typeof body.error === "string"
      ) {
        message = body.error;
      }
    } catch {
      // Le message de secours contient déjà le statut HTTP utile au diagnostic.
    }

    throw new ApiError(message, response.status);
  }

  return response.json() as Promise<T>;
}

function postJson<T>(path: string, body?: unknown): Promise<T> {
  return requestJson<T>(path, {
    method: "POST",
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function patchJson<T>(path: string, body: unknown): Promise<T> {
  return requestJson<T>(path, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

function deleteJson<T>(path: string, body?: unknown): Promise<T> {
  return requestJson<T>(path, {
    method: "DELETE",
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

export const api = {
  admin: {
    overview: () => requestJson<AdminOverview>("/api/admin/overview"),
    leagues: () => requestJson<AdminLeagueStats>("/api/admin/leagues"),
    users: (role: UserRole | "all" = "all", offset = 0) =>
      requestJson<AdminUsersResponse>(
        `/api/admin/users?role=${encodeURIComponent(role)}&offset=${offset}&limit=50`,
      ),
    updateUser: (userId: string, input: UpdateAdminUserInput) =>
      patchJson<{ user: AdminUser }>(`/api/admin/users/${encodeURIComponent(userId)}`, input),
    catalog: () => requestJson<AdminCatalog>("/api/admin/catalog"),
    subjects: () => requestJson<AdminSubjectsResponse>("/api/admin/subjects"),
    createSubject: (input: AdminSubjectInput) =>
      postJson<{ subject: AdminSubject }>("/api/admin/subjects", input),
    updateSubject: (subjectId: string, input: AdminSubjectInput) =>
      patchJson<{ subject: AdminSubject }>(
        `/api/admin/subjects/${encodeURIComponent(subjectId)}`,
        input,
      ),
    themes: (offset = 0) =>
      requestJson<AdminThemesResponse>(`/api/admin/themes?offset=${offset}&limit=50`),
    createTheme: (input: AdminThemeInput) =>
      postJson<{ theme: AdminTheme }>("/api/admin/themes", input),
    updateTheme: (themeId: string, input: AdminThemeInput) =>
      patchJson<{ theme: AdminTheme }>(
        `/api/admin/themes/${encodeURIComponent(themeId)}`,
        input,
      ),
    questions: (themeId: string) =>
      requestJson<{ questions: AdminQuestion[] }>(
        `/api/admin/questions?themeId=${encodeURIComponent(themeId)}`,
      ),
    drafts: (themeId: string | null) =>
      requestJson<AdminDraftsResponse>(
        `/api/admin/questions?status=draft${themeId ? `&themeId=${encodeURIComponent(themeId)}` : ""}`,
      ),
    updateQuestionsStatus: (questionIds: string[], status: QuestionStatus) =>
      patchJson<{ updatedCount: number }>("/api/admin/questions", { questionIds, status }),
    generateQuestions: (themeId: string) =>
      postJson<AdminGeneratedQuestionsResponse>(
        `/api/admin/themes/${encodeURIComponent(themeId)}/generate-questions`,
      ),
    createQuestion: (input: AdminQuestionInput) =>
      postJson<{ question: AdminQuestion }>("/api/admin/questions", input),
    updateQuestion: (questionId: string, input: AdminQuestionInput) =>
      patchJson<{ question: AdminQuestion }>(
        `/api/admin/questions/${encodeURIComponent(questionId)}`,
        input,
      ),
    dailyChallenges: () =>
      requestJson<{ challenges: AdminDailyChallenge[] }>("/api/admin/daily-challenges"),
    dailyQuestionLibrary: () =>
      requestJson<{ questions: AdminDailyQuestion[] }>("/api/admin/daily-question-library"),
    createDailyChallenge: (input: AdminDailyChallengeInput) =>
      postJson<{ challenge: AdminDailyChallenge }>("/api/admin/daily-challenges", input),
    updateDailyChallenge: (challengeId: string, input: AdminDailyChallengeInput) =>
      patchJson<{ challenge: AdminDailyChallenge }>(
        `/api/admin/daily-challenges/${encodeURIComponent(challengeId)}`,
        input,
      ),
    deleteDailyChallenge: (challengeId: string) =>
      deleteJson<{ success: true }>(
        `/api/admin/daily-challenges/${encodeURIComponent(challengeId)}`,
      ),
  },
  dashboard: () => requestJson<DashboardData>("/api/dashboard"),
  profile: () => requestJson<ProfileResponse>("/api/profile"),
  progression: () => requestJson<ProgressionResponse>("/api/progression"),
  review: {
    current: () => requestJson<ReviewResponse>("/api/review"),
    answer: (input: QuestionSubmission & { questionId: string }) =>
      postJson<Pick<DailyChallengeAnswerResponse, "feedback">>("/api/review/answer", input),
  },
  dailyChallenge: {
    current: () => requestJson<DailyChallengeResponse>("/api/daily-challenge"),
    start: () => postJson<DailyChallengeResponse>("/api/daily-challenge/start"),
    answer: (input: DailyChallengeAnswerInput) =>
      postJson<DailyChallengeAnswerResponse>("/api/daily-challenge/answer", input),
    finish: (attemptId: string) =>
      postJson<DailyChallengeResponse>("/api/daily-challenge/finish", { attemptId }),
  },
  auth: {
    me: () => requestJson<AuthResponse>("/api/auth/me"),
    login: (input: LoginInput) => postJson<AuthResponse>("/api/auth/login", input),
    register: (input: RegisterInput) => postJson<AuthResponse>("/api/auth/register", input),
    logout: () => postJson<{ success: true }>("/api/auth/logout"),
    exchangeOAuth: (input: { code: string; verifier: string }) =>
      postJson<AuthResponse>("/api/auth/oauth/exchange", input),
    updateProfile: (input: UpdateProfileInput) =>
      patchJson<AuthResponse>("/api/auth/me", input),
    updatePassword: (input: UpdatePasswordInput) =>
      patchJson<{ success: true }>("/api/account/password", input),
    deletionSettings: () => requestJson<{ method: "apple" | "password" | "session" }>("/api/account"),
    deleteAccount: (currentPassword: string) =>
      deleteJson<{ success: true }>("/api/account", { currentPassword, confirmed: true }),
    confirmAppleDeletion: () =>
      postJson<{ url: string }>("/api/account/apple-deletion", { confirmed: true }),
  },
  schoolLevels: () => requestJson<SchoolLevelsResponse>("/api/school-levels"),
  league: {
    me: () => requestJson<LeagueMe>("/api/league/me"),
    leaderboard: () => requestJson<LeagueLeaderboardResponse>("/api/league/leaderboard"),
    history: () => requestJson<LeagueHistoryResponse>("/api/league/history"),
  },
};
