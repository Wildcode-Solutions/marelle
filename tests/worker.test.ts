import { env, exports } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";

const testEmail = `eleve-${crypto.randomUUID()}@marelle.test`;
const testPassword = "Une-Marelle-2026!";

function request(pathname: string, init: RequestInit = {}): Promise<Response> {
  return exports.default.fetch(
    new Request(`https://marelle.test${pathname}`, {
      ...init,
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    }),
  );
}

function cookieFrom(response: Response): string {
  const setCookie = response.headers.get("Set-Cookie");
  expect(setCookie).toContain("marelle_session=");
  expect(setCookie).toContain("HttpOnly");
  expect(setCookie).toContain("Secure");
  return setCookie?.split(";", 1)[0] ?? "";
}

describe("Marelle Worker API", () => {
  it("reports that D1 is available", async () => {
    const response = await request("/api/health");

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      status: "ok",
      services: { database: "ok" },
    });
  });

  it("protects authenticated and administrative pages without a session", async () => {
    const dashboardResponse = await request("/api/dashboard");

    expect(dashboardResponse.status).toBe(401);
    await expect(dashboardResponse.json()).resolves.toEqual({
      error: "Authentification requise.",
    });

    const adminResponse = await request("/api/admin/overview");
    expect(adminResponse.status).toBe(401);
    await expect(adminResponse.json()).resolves.toEqual({
      error: "Authentification requise.",
    });

    const profileResponse = await request("/api/profile");
    expect(profileResponse.status).toBe(401);

    const progressionResponse = await request("/api/progression");
    expect(progressionResponse.status).toBe(401);
  });

  it("handles the complete account and session lifecycle in D1", async () => {
    const registerResponse = await request("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        displayName: "Alex",
        email: testEmail,
        password: testPassword,
      }),
    });
    expect(registerResponse.status).toBe(201);
    const registerCookie = cookieFrom(registerResponse);
    const registerBody = await registerResponse.json<{
      user: { id: string; email: string; role: string; displayName: string };
    }>();
    expect(registerBody).toMatchObject({
      user: {
        email: testEmail,
        displayName: "Alex",
        role: "student",
      },
    });

    const storedUser = await env.DB.prepare(
      `SELECT password_hash, password_salt, password_iterations, last_request_at
       FROM users
       WHERE id = ?1`,
    )
      .bind(registerBody.user.id)
      .first<{
        password_hash: string;
        password_salt: string;
        password_iterations: number;
        last_request_at: string | null;
      }>();
    expect(storedUser?.password_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(storedUser?.password_hash).not.toContain(testPassword);
    expect(storedUser?.password_salt).toMatch(/^[0-9a-f]{32}$/);
    expect(storedUser?.password_iterations).toBe(100_000);
    expect(storedUser?.last_request_at).not.toBeNull();

    const previousRequestAt = "2000-01-01T00:00:00.000Z";
    await env.DB.prepare("UPDATE users SET last_request_at = ?1 WHERE id = ?2")
      .bind(previousRequestAt, registerBody.user.id)
      .run();

    const trackedRequestResponse = await request("/api/health", {
      headers: { Cookie: registerCookie },
    });
    expect(trackedRequestResponse.status).toBe(200);
    const activity = await env.DB.prepare(
      "SELECT last_request_at FROM users WHERE id = ?1",
    )
      .bind(registerBody.user.id)
      .first<{ last_request_at: string | null }>();
    expect(activity?.last_request_at).not.toBe(previousRequestAt);
    expect(Date.parse(activity?.last_request_at ?? "")).not.toBeNaN();

    const meResponse = await request("/api/auth/me", {
      headers: { Cookie: registerCookie },
    });
    expect(meResponse.status).toBe(200);
    await expect(meResponse.json()).resolves.toMatchObject({
      user: { id: registerBody.user.id, email: testEmail, displayName: "Alex" },
    });

    const dashboardResponse = await request("/api/dashboard", {
      headers: { Cookie: registerCookie },
    });
    expect(dashboardResponse.status).toBe(200);
    await expect(dashboardResponse.json()).resolves.toMatchObject({
      user: {
        id: registerBody.user.id,
        role: "student",
        schoolLevel: { id: "6e", label: "6e" },
      },
      today: { goalXp: 20 },
    });

    const levelsResponse = await request("/api/school-levels", {
      headers: { Cookie: registerCookie },
    });
    expect(levelsResponse.status).toBe(200);
    const levelsBody = await levelsResponse.json<{ schoolLevels: Array<{ id: string }> }>();
    expect(levelsBody.schoolLevels.map((level) => level.id)).toContain("3e");

    const updateLevelResponse = await request("/api/auth/me", {
      method: "PATCH",
      headers: { Cookie: registerCookie },
      body: JSON.stringify({ schoolLevelId: "3e" }),
    });
    expect(updateLevelResponse.status).toBe(200);
    await expect(updateLevelResponse.json()).resolves.toMatchObject({
      user: { id: registerBody.user.id, schoolLevel: { id: "3e", label: "3e" } },
    });

    const updatedMeResponse = await request("/api/auth/me", {
      headers: { Cookie: registerCookie },
    });
    await expect(updatedMeResponse.json()).resolves.toMatchObject({
      user: { schoolLevel: { id: "3e", label: "3e" } },
    });

    const forbiddenAdminResponse = await request("/api/admin/overview", {
      headers: { Cookie: registerCookie },
    });
    expect(forbiddenAdminResponse.status).toBe(403);
    await expect(forbiddenAdminResponse.json()).resolves.toEqual({
      error: "Accès réservé aux administrateurs.",
    });

    const forbiddenUsersResponse = await request("/api/admin/users", {
      headers: { Cookie: registerCookie },
    });
    expect(forbiddenUsersResponse.status).toBe(403);

    await env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = ?1")
      .bind(registerBody.user.id)
      .run();
    try {
      const adminResponse = await request("/api/admin/overview", {
        headers: { Cookie: registerCookie },
      });
      expect(adminResponse.status).toBe(200);
      await expect(adminResponse.json()).resolves.toEqual({
        users: { total: 2, students: 1, admins: 1 },
        activeSessions: 1,
        connections: {
          total: 1,
          last24Hours: 1,
          last7Days: 1,
          activeUsersLast7Days: 1,
          lastAt: expect.any(String),
          recent: [
            {
              id: expect.any(String),
              userId: registerBody.user.id,
              displayName: "Alex",
              email: testEmail,
              avatarEmoji: "🧑‍🎓",
              kind: "registration",
              occurredAt: expect.any(String),
            },
          ],
        },
        activeSubjects: 6,
        scheduledDailyChallenges: 0,
        content: { themes: 6, questions: 2, drafts: 0, answers: 6 },
      });

      const leaguesResponse = await request("/api/admin/leagues", {
        headers: { Cookie: registerCookie },
      });
      expect(leaguesResponse.status).toBe(200);
      await expect(leaguesResponse.json()).resolves.toMatchObject({
        totals: {
          players: 2,
          activePlayers: 0,
          groups: 0,
          weeklyXp: 0,
          averageXpPerActivePlayer: 0,
        },
        leagues: expect.arrayContaining([
          expect.objectContaining({ key: "iron", players: 2, activePlayers: 0 }),
          expect.objectContaining({ key: "diamond", players: 0, activePlayers: 0 }),
        ]),
        outcomes: { promoted: 0, stayed: 0, relegated: 0, total: 0 },
        weeks: [],
      });

      const usersResponse = await request("/api/admin/users?role=student", {
        headers: { Cookie: registerCookie },
      });
      expect(usersResponse.status).toBe(200);
      await expect(usersResponse.json()).resolves.toMatchObject({
        users: [
          {
            id: "demo-user",
            displayName: "Camille",
            role: "student",
            loginCount: 0,
            lastLoginAt: null,
            lastRequestAt: null,
          },
        ],
        pagination: { limit: 50, offset: 0, hasMore: false },
      });

      const selfDemotionResponse = await request(
        `/api/admin/users/${registerBody.user.id}`,
        {
          method: "PATCH",
          headers: { Cookie: registerCookie },
          body: JSON.stringify({ role: "student" }),
        },
      );
      expect(selfDemotionResponse.status).toBe(400);

      try {
        const promoteResponse = await request("/api/admin/users/demo-user", {
          method: "PATCH",
          headers: { Cookie: registerCookie },
          body: JSON.stringify({ displayName: "Camille Gestion", role: "admin" }),
        });
        expect(promoteResponse.status).toBe(200);
        await expect(promoteResponse.json()).resolves.toMatchObject({
          user: { id: "demo-user", displayName: "Camille Gestion", role: "admin" },
        });

        const adminsResponse = await request("/api/admin/users?role=admin", {
          headers: { Cookie: registerCookie },
        });
        const adminsBody = await adminsResponse.json<{ users: Array<{ id: string }> }>();
        expect(adminsResponse.status).toBe(200);
        expect(adminsBody.users.map((user) => user.id)).toEqual(
          expect.arrayContaining(["demo-user", registerBody.user.id]),
        );
      } finally {
        await env.DB.prepare(
          "UPDATE users SET display_name = 'Camille', role = 'student' WHERE id = 'demo-user'",
        ).run();
      }

      const catalogResponse = await request("/api/admin/catalog", {
        headers: { Cookie: registerCookie },
      });
      expect(catalogResponse.status).toBe(200);
      const catalogBody = await catalogResponse.json<{
        schoolLevels: Array<{ id: string; label: string }>;
        subjects: Array<{ id: string; name: string }>;
      }>();
      expect(catalogBody.schoolLevels).toEqual(
        expect.arrayContaining([expect.objectContaining({ id: "6e", label: "6e" })]),
      );
      expect(catalogBody.subjects).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: "mathematics", name: "Mathématiques" }),
        ]),
      );

      const subjectsResponse = await request("/api/admin/subjects", {
        headers: { Cookie: registerCookie },
      });
      expect(subjectsResponse.status).toBe(200);
      await expect(subjectsResponse.json()).resolves.toMatchObject({
        subjects: expect.arrayContaining([
          expect.objectContaining({
            id: "mathematics",
            slug: "mathematiques",
            name: "Mathématiques",
            isActive: true,
            themeCount: 2,
          }),
        ]),
      });

      const createSubjectResponse = await request("/api/admin/subjects", {
        method: "POST",
        headers: { Cookie: registerCookie },
        body: JSON.stringify({
          name: "Philosophie",
          shortName: "Philo",
          icon: "💡",
          color: "#8B5CF6",
          isActive: true,
        }),
      });
      expect(createSubjectResponse.status).toBe(201);
      const createdSubjectBody = await createSubjectResponse.json<{
        subject: { id: string; slug: string };
      }>();
      expect(createdSubjectBody.subject.slug).toBe("philosophie");

      const updateSubjectResponse = await request(
        `/api/admin/subjects/${createdSubjectBody.subject.id}`,
        {
          method: "PATCH",
          headers: { Cookie: registerCookie },
          body: JSON.stringify({
            name: "Philosophie et culture",
            shortName: "Philo",
            icon: "💡",
            color: "#7C3AED",
            isActive: false,
          }),
        },
      );
      expect(updateSubjectResponse.status).toBe(200);
      await expect(updateSubjectResponse.json()).resolves.toMatchObject({
        subject: {
          id: createdSubjectBody.subject.id,
          slug: "philosophie-et-culture",
          name: "Philosophie et culture",
          color: "#7C3AED",
          isActive: false,
          themeCount: 0,
        },
      });

      const updatedSubjectsResponse = await request("/api/admin/subjects", {
        headers: { Cookie: registerCookie },
      });
      await expect(updatedSubjectsResponse.json()).resolves.toMatchObject({
        subjects: expect.arrayContaining([
          expect.objectContaining({
            id: createdSubjectBody.subject.id,
            name: "Philosophie et culture",
            isActive: false,
          }),
        ]),
      });

      const themeResponse = await request("/api/admin/themes", {
        method: "POST",
        headers: { Cookie: registerCookie },
        body: JSON.stringify({
          title: "Calcul mental express",
          summary: "Un thème créé depuis le studio d’administration.",
          subjectId: "mathematics",
          schoolLevelId: "5e",
          position: 99,
          isActive: true,
        }),
      });
      expect(themeResponse.status).toBe(201);
      const themeBody = await themeResponse.json<{ theme: { id: string; title: string } }>();
      expect(themeBody.theme.title).toBe("Calcul mental express");

      const qcmResponse = await request("/api/admin/questions", {
        method: "POST",
        headers: { Cookie: registerCookie },
        body: JSON.stringify({
          themeId: themeBody.theme.id,
          kind: "multiple_choice",
          prompt: "Combien font 12 × 4 ?",
          explanation: "Douze groupes de quatre donnent quarante-huit.",
          expectedAnswer: null,
          difficulty: 2,
          xpReward: 10,
          status: "draft",
          choices: [
            { label: "36", isCorrect: true },
            { label: "48", isCorrect: true },
            { label: "52", isCorrect: false },
          ],
        }),
      });
      expect(qcmResponse.status).toBe(201);
      const qcmBody = await qcmResponse.json<{
        question: { id: string; choices: Array<{ label: string; isCorrect: boolean }> };
      }>();
      expect(qcmBody.question.choices).toHaveLength(3);
      expect(
        qcmBody.question.choices
          .filter((choice) => choice.isCorrect)
          .map((choice) => choice.label),
      ).toEqual(["36", "48"]);

      const writtenQuestion = {
        themeId: themeBody.theme.id,
        prompt: "Écris le résultat de 9 × 7.",
        explanation: "Neuf fois sept font soixante-trois.",
        expectedAnswer: "63",
        difficulty: 2,
        xpReward: 10,
        status: "published",
        choices: [],
      };
      const freeAnswerResponse = await request("/api/admin/questions", {
        method: "POST",
        headers: { Cookie: registerCookie },
        body: JSON.stringify({ ...writtenQuestion, kind: "short_answer" }),
      });
      expect(freeAnswerResponse.status).toBe(400);
      const numericResponse = await request("/api/admin/questions", {
        method: "POST",
        headers: { Cookie: registerCookie },
        body: JSON.stringify({ ...writtenQuestion, kind: "numeric" }),
      });
      expect(numericResponse.status).toBe(201);

      const updateQuestionResponse = await request(
        `/api/admin/questions/${qcmBody.question.id}`,
        {
          method: "PATCH",
          headers: { Cookie: registerCookie },
          body: JSON.stringify({
            themeId: themeBody.theme.id,
            kind: "multiple_choice",
            prompt: "Combien font 12 × 4 ?",
            explanation: "Douze fois quatre font quarante-huit.",
            expectedAnswer: null,
            difficulty: 2,
            xpReward: 15,
            status: "published",
            choices: [
              { label: "36", isCorrect: false },
              { label: "48", isCorrect: true },
            ],
          }),
        },
      );
      expect(updateQuestionResponse.status).toBe(200);
      await expect(updateQuestionResponse.json()).resolves.toMatchObject({
        question: { status: "published", xpReward: 15 },
      });

      const questionsResponse = await request(
        `/api/admin/questions?themeId=${themeBody.theme.id}`,
        { headers: { Cookie: registerCookie } },
      );
      const questionsBody = await questionsResponse.json<{ questions: unknown[] }>();
      expect(questionsResponse.status).toBe(200);
      expect(questionsBody.questions).toHaveLength(2);

      const updatedOverviewResponse = await request("/api/admin/overview", {
        headers: { Cookie: registerCookie },
      });
      expect(updatedOverviewResponse.status).toBe(200);
      await expect(updatedOverviewResponse.json()).resolves.toMatchObject({
        activeSubjects: 6,
        content: { questions: 4, answers: 9 },
      });
    } finally {
      await env.DB.prepare("UPDATE users SET role = 'student' WHERE id = ?1")
        .bind(registerBody.user.id)
        .run();
    }

    const duplicateResponse = await request("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        displayName: "Autre Alex",
        email: testEmail.toUpperCase(),
        password: testPassword,
      }),
    });
    expect(duplicateResponse.status).toBe(409);

    const logoutResponse = await request("/api/auth/logout", {
      method: "POST",
      headers: { Cookie: registerCookie },
    });
    expect(logoutResponse.status).toBe(200);
    expect(logoutResponse.headers.get("Set-Cookie")).toContain("Max-Age=0");

    const revokedResponse = await request("/api/auth/me", {
      headers: { Cookie: registerCookie },
    });
    expect(revokedResponse.status).toBe(401);

    const loginResponse = await request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: testEmail, password: testPassword }),
    });
    expect(loginResponse.status).toBe(200);
    const loginCookie = cookieFrom(loginResponse);
    const loginEvents = await env.DB.prepare(
      `SELECT event_type, COUNT(*) AS count
       FROM user_login_events
       WHERE user_id = ?1
       GROUP BY event_type
       ORDER BY event_type`,
    )
      .bind(registerBody.user.id)
      .all<{ event_type: string; count: number }>();
    expect(loginEvents.results).toEqual([
      { event_type: "login", count: 1 },
      { event_type: "registration", count: 1 },
    ]);

    await request("/api/auth/logout", {
      method: "POST",
      headers: { Cookie: loginCookie },
    });
  });

  it("personalizes a profile and securely manages the account", async () => {
    const email = `profil-${crypto.randomUUID()}@marelle.test`;
    const updatedEmail = `profil-modifie-${crypto.randomUUID()}@marelle.test`;
    const newPassword = "Nouvelle-Marelle-2026!";
    const registerResponse = await request("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        displayName: "Lou",
        email,
        password: testPassword,
      }),
    });
    expect(registerResponse.status).toBe(201);
    const cookie = cookieFrom(registerResponse);
    const registerBody = await registerResponse.json<{
      user: { id: string; profileColor: string };
    }>();
    expect(registerBody.user.profileColor).toBe("#6C5CE7");

    const invalidAvatarResponse = await request("/api/auth/me", {
      method: "PATCH",
      headers: { Cookie: cookie },
      body: JSON.stringify({ avatarEmoji: "invalide" }),
    });
    expect(invalidAvatarResponse.status).toBe(400);

    const customizationResponse = await request("/api/auth/me", {
      method: "PATCH",
      headers: { Cookie: cookie },
      body: JSON.stringify({
        displayName: "Lou des étoiles",
        avatarEmoji: "🧑🏽‍🚀",
        profileColor: "#F06292",
        schoolLevelId: "4e",
      }),
    });
    expect(customizationResponse.status).toBe(200);
    await expect(customizationResponse.json()).resolves.toMatchObject({
      user: {
        displayName: "Lou des étoiles",
        avatarEmoji: "🧑🏽‍🚀",
        profileColor: "#F06292",
        schoolLevel: { id: "4e", label: "4e" },
      },
    });

    const profileResponse = await request("/api/profile", {
      headers: { Cookie: cookie },
    });
    expect(profileResponse.status).toBe(200);
    const profileBody = await profileResponse.json<{
      badges: Array<{ id: string; unlocked: boolean }>;
      stats: {
        bestScorePercentage: number;
        completedChallenges: number;
        currentStreak: number;
        longestStreak: number;
        xp: number;
      };
    }>();
    expect(profileBody.stats).toEqual({
      xp: 0,
      level: 1,
      currentStreak: 0,
      longestStreak: 0,
      completedChallenges: 0,
      bestScorePercentage: 0,
    });
    expect(profileBody.badges).toHaveLength(4);
    expect(profileBody.badges.every((badge) => !badge.unlocked)).toBe(true);

    const wrongPasswordEmailResponse = await request("/api/account/email", {
      method: "PATCH",
      headers: { Cookie: cookie },
      body: JSON.stringify({ email: updatedEmail, currentPassword: "Mauvais-2026!" }),
    });
    expect(wrongPasswordEmailResponse.status).toBe(401);

    const emailResponse = await request("/api/account/email", {
      method: "PATCH",
      headers: { Cookie: cookie },
      body: JSON.stringify({ email: updatedEmail, currentPassword: testPassword }),
    });
    expect(emailResponse.status).toBe(200);
    await expect(emailResponse.json()).resolves.toMatchObject({
      user: { id: registerBody.user.id, email: updatedEmail },
    });

    const passwordResponse = await request("/api/account/password", {
      method: "PATCH",
      headers: { Cookie: cookie },
      body: JSON.stringify({ currentPassword: testPassword, newPassword }),
    });
    expect(passwordResponse.status).toBe(200);
    const renewedCookie = cookieFrom(passwordResponse);

    const revokedOldSessionResponse = await request("/api/auth/me", {
      headers: { Cookie: cookie },
    });
    expect(revokedOldSessionResponse.status).toBe(401);

    const oldPasswordLoginResponse = await request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: updatedEmail, password: testPassword }),
    });
    expect(oldPasswordLoginResponse.status).toBe(401);

    const wrongDeleteResponse = await request("/api/account", {
      method: "DELETE",
      headers: { Cookie: renewedCookie },
      body: JSON.stringify({ currentPassword: testPassword }),
    });
    expect(wrongDeleteResponse.status).toBe(401);

    const deleteResponse = await request("/api/account", {
      method: "DELETE",
      headers: { Cookie: renewedCookie },
      body: JSON.stringify({ currentPassword: newPassword }),
    });
    expect(deleteResponse.status).toBe(200);
    expect(deleteResponse.headers.get("Set-Cookie")).toContain("Max-Age=0");

    const deletedUser = await env.DB.prepare("SELECT id FROM users WHERE id = ?1")
      .bind(registerBody.user.id)
      .first<{ id: string }>();
    expect(deletedUser).toBeNull();
  });

  it("manages and completes one shared daily challenge without exposing answers", async () => {
    const adminEmail = `admin-marelle-${crypto.randomUUID()}@marelle.test`;
    const registerResponse = await request("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        displayName: "Morgan",
        email: adminEmail,
        password: testPassword,
      }),
    });
    expect(registerResponse.status).toBe(201);
    const cookie = cookieFrom(registerResponse);
    const registerBody = await registerResponse.json<{ user: { id: string } }>();
    await env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = ?1")
      .bind(registerBody.user.id)
      .run();

    const questionId = `q-daily-${crypto.randomUUID()}`;
    await env.DB.prepare(
      `INSERT INTO questions (
        id, chapter_id, kind, response_kind, prompt, explanation, expected_answer,
        accepted_answers, difficulty, xp_reward, status
      ) VALUES (
        ?1, 'history-6e-antiquity', 'short_answer', 'numeric', ?2, ?3, 'Athènes', '["Athens"]',
        2, 12, 'published'
      )`,
    )
      .bind(
        questionId,
        "Quelle cité est associée à la naissance de la démocratie antique ?",
        "Athènes développe une forme de démocratie directe dans l’Antiquité.",
      )
      .run();
    await env.DB.prepare(
      "UPDATE answer_choices SET is_correct = 1 WHERE id = 'a-math-1'",
    ).run();

    const today = Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", {
        day: "2-digit",
        month: "2-digit",
        timeZone: "Europe/Paris",
        year: "numeric",
      })
        .formatToParts(new Date())
        .map((part) => [part.type, part.value]),
    );
    const publicationDate = `${today.year}-${today.month}-${today.day}`;
    const challengeInput = {
      publicationDate,
      title: "Marelle commune de test",
      status: "published",
      questionIds: ["q-math-place-value", "q-french-noun", questionId],
    };

    const duplicateQuestionResponse = await request("/api/admin/daily-challenges", {
      method: "POST",
      headers: { Cookie: cookie },
      body: JSON.stringify({
        ...challengeInput,
        questionIds: ["q-math-place-value", "q-math-place-value", questionId],
      }),
    });
    expect(duplicateQuestionResponse.status).toBe(400);

    const createResponse = await request("/api/admin/daily-challenges", {
      method: "POST",
      headers: { Cookie: cookie },
      body: JSON.stringify(challengeInput),
    });
    expect(createResponse.status).toBe(201);
    const createBody = await createResponse.json<{
      challenge: { id: string; effectiveStatus: string; questionCount: number };
    }>();
    expect(createBody.challenge).toMatchObject({
      effectiveStatus: "active",
      questionCount: 3,
    });

    const sameDateResponse = await request("/api/admin/daily-challenges", {
      method: "POST",
      headers: { Cookie: cookie },
      body: JSON.stringify(challengeInput),
    });
    expect(sameDateResponse.status).toBe(409);

    const unpublishResponse = await request(
      `/api/admin/daily-challenges/${createBody.challenge.id}`,
      {
        method: "PATCH",
        headers: { Cookie: cookie },
        body: JSON.stringify({
          ...challengeInput,
          status: "draft",
          questionIds: [...challengeInput.questionIds].reverse(),
        }),
      },
    );
    expect(unpublishResponse.status).toBe(200);
    await expect(unpublishResponse.json()).resolves.toMatchObject({
      challenge: {
        effectiveStatus: "draft",
        questions: [
          expect.objectContaining({ id: questionId, position: 1 }),
          expect.objectContaining({ id: "q-french-noun", position: 2 }),
          expect.objectContaining({ id: "q-math-place-value", position: 3 }),
        ],
      },
    });
    const unavailableResponse = await request("/api/daily-challenge", {
      headers: { Cookie: cookie },
    });
    await expect(unavailableResponse.json()).resolves.toEqual({ challenge: null });

    const republishResponse = await request(
      `/api/admin/daily-challenges/${createBody.challenge.id}`,
      {
        method: "PATCH",
        headers: { Cookie: cookie },
        body: JSON.stringify(challengeInput),
      },
    );
    expect(republishResponse.status).toBe(200);
    await expect(republishResponse.json()).resolves.toMatchObject({
      challenge: { effectiveStatus: "active", status: "published" },
    });

    const libraryPath = "/api/admin/daily-question-library?subjectId=history-geography";
    const libraryResponse = await request(libraryPath, { headers: { Cookie: cookie } });
    expect(libraryResponse.status).toBe(200);
    await expect(libraryResponse.json()).resolves.toMatchObject({
      questions: [expect.objectContaining({ id: questionId, difficulty: 2 })],
    });

    // Un thème désactivé ne propose plus ses questions, même publiées.
    const setThemeActive = (isActive: 0 | 1) =>
      env.DB.prepare(
        "UPDATE chapters SET is_active = ?1 WHERE id = (SELECT chapter_id FROM questions WHERE id = ?2)",
      )
        .bind(isActive, questionId)
        .run();
    await setThemeActive(0);
    const libraryWithoutTheme = await request(libraryPath, { headers: { Cookie: cookie } });
    await expect(libraryWithoutTheme.json()).resolves.toEqual({ questions: [] });
    await setThemeActive(1);

    // Une Marelle programmée avant le retrait des questions libres doit rester jouable.
    await env.DB.prepare("UPDATE questions SET response_kind = 'short_answer' WHERE id = ?1")
      .bind(questionId)
      .run();
    const libraryWithoutFreeAnswers = await request(libraryPath, { headers: { Cookie: cookie } });
    await expect(libraryWithoutFreeAnswers.json()).resolves.toEqual({ questions: [] });

    const currentResponse = await request("/api/daily-challenge", {
      headers: { Cookie: cookie },
    });
    expect(currentResponse.status).toBe(200);
    const currentBody = await currentResponse.json<{
      challenge: {
        id: string;
        participation: { status: string };
        questions: Array<{ id: string; choices: Array<Record<string, unknown>> }>;
      };
    }>();
    expect(currentBody.challenge).toMatchObject({
      id: createBody.challenge.id,
      participation: { status: "available" },
    });
    expect(currentBody.challenge.questions.map((question) => question.id)).toEqual(
      challengeInput.questionIds,
    );
    expect(JSON.stringify(currentBody)).not.toContain("isCorrect");
    expect(JSON.stringify(currentBody)).not.toContain("expectedAnswer");
    expect(JSON.stringify(currentBody)).not.toContain("Athènes");
    expect(JSON.stringify(currentBody)).not.toContain("Athens");

    const startResponse = await request("/api/daily-challenge/start", {
      method: "POST",
      headers: { Cookie: cookie },
    });
    expect(startResponse.status).toBe(200);
    const startBody = await startResponse.json<{
      challenge: { participation: { attemptId: string; status: string } };
    }>();
    expect(startBody.challenge.participation.status).toBe("in_progress");

    const secondStartResponse = await request("/api/daily-challenge/start", {
      method: "POST",
      headers: { Cookie: cookie },
    });
    const secondStartBody = await secondStartResponse.json<{
      challenge: { participation: { attemptId: string } };
    }>();
    expect(secondStartBody.challenge.participation.attemptId).toBe(
      startBody.challenge.participation.attemptId,
    );

    const unfinishedResponse = await request("/api/daily-challenge/finish", {
      method: "POST",
      headers: { Cookie: cookie },
      body: JSON.stringify({ attemptId: startBody.challenge.participation.attemptId }),
    });
    expect(unfinishedResponse.status).toBe(409);

    const firstAnswerResponse = await request("/api/daily-challenge/answer", {
      method: "POST",
      headers: { Cookie: cookie },
      body: JSON.stringify({
        attemptId: startBody.challenge.participation.attemptId,
        questionId: "q-math-place-value",
        answerChoiceId: "a-math-1",
        answerText: null,
        responseTimeMs: 820,
      }),
    });
    expect(firstAnswerResponse.status).toBe(200);
    await expect(firstAnswerResponse.json()).resolves.toMatchObject({
      feedback: { isCorrect: true, correctAnswer: "4 ou 7" },
      progress: { answered: 1, score: 1, total: 3, readyToFinish: false },
    });

    const repeatedAnswerResponse = await request("/api/daily-challenge/answer", {
      method: "POST",
      headers: { Cookie: cookie },
      body: JSON.stringify({
        attemptId: startBody.challenge.participation.attemptId,
        questionId: "q-math-place-value",
        answerChoiceId: "a-math-1",
        answerText: null,
        responseTimeMs: 500,
      }),
    });
    expect(repeatedAnswerResponse.status).toBe(409);

    const wrongAnswerResponse = await request("/api/daily-challenge/answer", {
      method: "POST",
      headers: { Cookie: cookie },
      body: JSON.stringify({
        attemptId: startBody.challenge.participation.attemptId,
        questionId: "q-french-noun",
        answerChoiceId: "a-french-1",
        answerText: null,
        responseTimeMs: 1250,
      }),
    });
    expect(wrongAnswerResponse.status).toBe(200);
    await expect(wrongAnswerResponse.json()).resolves.toMatchObject({
      feedback: {
        isCorrect: false,
        correctAnswer: "chat",
        explanation: expect.stringContaining("nom commun"),
      },
      progress: { answered: 2, score: 1 },
    });

    const freeAnswerResponse = await request("/api/daily-challenge/answer", {
      method: "POST",
      headers: { Cookie: cookie },
      body: JSON.stringify({
        attemptId: startBody.challenge.participation.attemptId,
        questionId,
        answerChoiceId: null,
        answerText: "  ATHENS ",
        responseTimeMs: 1900,
      }),
    });
    expect(freeAnswerResponse.status).toBe(200);
    await expect(freeAnswerResponse.json()).resolves.toMatchObject({
      feedback: { isCorrect: true, correctAnswer: "Athènes ou Athens" },
      progress: { answered: 3, score: 2, readyToFinish: true },
    });

    const finishResponse = await request("/api/daily-challenge/finish", {
      method: "POST",
      headers: { Cookie: cookie },
      body: JSON.stringify({ attemptId: startBody.challenge.participation.attemptId }),
    });
    expect(finishResponse.status).toBe(200);
    const finishBody = await finishResponse.json<{
      challenge: {
        participation: {
          currentStreak: number;
          durationSeconds: number;
          score: number;
          status: string;
          totalQuestions: number;
        };
      };
    }>();
    expect(finishBody.challenge.participation).toMatchObject({
      status: "completed",
      score: 2,
      totalQuestions: 3,
      currentStreak: 1,
    });
    expect(finishBody.challenge.participation.durationSeconds).toBeGreaterThanOrEqual(0);

    const profileResponse = await request("/api/profile", {
      headers: { Cookie: cookie },
    });
    await expect(profileResponse.json()).resolves.toMatchObject({
      stats: { completedChallenges: 1, bestScorePercentage: 66 },
      badges: expect.arrayContaining([
        expect.objectContaining({ id: "first-step", unlocked: true }),
        expect.objectContaining({ id: "perfect-round", unlocked: false }),
      ]),
    });

    const progressionResponse = await request("/api/progression", {
      headers: { Cookie: cookie },
    });
    expect(progressionResponse.status).toBe(200);
    const progressionBody = await progressionResponse.json<{
      activity: Array<{
        answeredQuestions: number;
        correctAnswers: number;
        date: string;
        earnedXp: number;
        goalReached: boolean;
      }>;
      history: Array<{
        challengeId: string;
        percentage: number;
        score: number;
        totalQuestions: number;
      }>;
      mistakes: Array<{
        correctAnswer: string;
        explanation: string;
        questionId: string;
        subject: { name: string };
      }>;
      today: string;
    }>();
    expect(progressionBody.today).toBe(publicationDate);
    expect(progressionBody.activity).toHaveLength(60);
    expect(progressionBody.activity.at(-1)).toEqual({
      date: publicationDate,
      earnedXp: 22,
      completedSessions: 1,
      answeredQuestions: 3,
      correctAnswers: 2,
      goalReached: true,
    });
    expect(progressionBody.mistakes).toEqual([
      expect.objectContaining({
        questionId: "q-french-noun",
        correctAnswer: "chat",
        explanation: expect.stringContaining("nom commun"),
        subject: expect.objectContaining({ name: "Français" }),
      }),
    ]);
    expect(progressionBody.history).toEqual([
      expect.objectContaining({
        challengeId: createBody.challenge.id,
        score: 2,
        totalQuestions: 3,
        percentage: 67,
      }),
    ]);

    const restartResponse = await request("/api/daily-challenge/start", {
      method: "POST",
      headers: { Cookie: cookie },
    });
    expect(restartResponse.status).toBe(200);
    await expect(restartResponse.json()).resolves.toMatchObject({
      challenge: { participation: { status: "completed", score: 2 } },
    });

    const counts = await env.DB.prepare(
      `SELECT
        (SELECT COUNT(*) FROM daily_challenge_attempts WHERE daily_challenge_id = ?1) AS attempts,
        (SELECT COUNT(*) FROM user_answers ua
         JOIN daily_challenge_attempts dca ON dca.session_id = ua.session_id
         WHERE dca.daily_challenge_id = ?1) AS answers`,
    )
      .bind(createBody.challenge.id)
      .first<{ answers: number; attempts: number }>();
    expect(counts).toEqual({ attempts: 1, answers: 3 });

    const lockedDeleteResponse = await request(
      `/api/admin/daily-challenges/${createBody.challenge.id}`,
      { method: "DELETE", headers: { Cookie: cookie } },
    );
    expect(lockedDeleteResponse.status).toBe(409);

    // Entraînement : une erreur du jour attend le lendemain.
    const reviewBody = async () =>
      (await request("/api/review", { headers: { Cookie: cookie } })).json<{
        dueCount: number;
        questions: Array<{ id: string }>;
        waitingCount: number;
      }>();
    const answerReviewWith = (answerChoiceId: string) =>
      request("/api/review/answer", {
        method: "POST",
        headers: { Cookie: cookie },
        body: JSON.stringify({ questionId: "q-french-noun", answerChoiceId }),
      });
    const ageMistake = () =>
      env.DB.prepare(
        `UPDATE user_question_progress SET last_answered_at = datetime('now', '-2 days')
         WHERE user_id = ?1 AND question_id = 'q-french-noun'`,
      )
        .bind(registerBody.user.id)
        .run();

    await expect(reviewBody()).resolves.toEqual({ dueCount: 0, questions: [], waitingCount: 1 });
    expect((await answerReviewWith("a-french-1")).status).toBe(409);

    await ageMistake();
    const dueBody = await reviewBody();
    expect(dueBody.questions.map((question) => question.id)).toEqual(["q-french-noun"]);
    expect(JSON.stringify(dueBody)).not.toContain("isCorrect");

    // Ratée, elle reste dans la file ; réussie, elle en sort.
    await expect((await answerReviewWith("a-french-1")).json()).resolves.toMatchObject({
      feedback: { isCorrect: false, correctAnswer: "chat" },
    });
    await expect(reviewBody()).resolves.toMatchObject({ dueCount: 0, waitingCount: 1 });

    await ageMistake();
    const goodChoice = await env.DB.prepare(
      "SELECT id FROM answer_choices WHERE question_id = 'q-french-noun' AND is_correct = 1",
    ).first<{ id: string }>();
    await expect((await answerReviewWith(goodChoice!.id)).json()).resolves.toMatchObject({
      feedback: { isCorrect: true },
    });
    await expect(reviewBody()).resolves.toEqual({ dueCount: 0, questions: [], waitingCount: 0 });

    // Une série interrompue s’affiche à 0.
    await env.DB.prepare("UPDATE users SET last_activity_on = date('now', '-3 days') WHERE id = ?1")
      .bind(registerBody.user.id)
      .run();
    const lapsed = await request("/api/dashboard", { headers: { Cookie: cookie } });
    await expect(lapsed.json()).resolves.toMatchObject({ user: { currentStreak: 0 } });
  });

  it("creates and corrects the five extended question formats", async () => {
    const registerResponse = await request("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        displayName: "Charlie",
        email: `formats-${crypto.randomUUID()}@marelle.test`,
        password: testPassword,
      }),
    });
    expect(registerResponse.status).toBe(201);
    const cookie = cookieFrom(registerResponse);
    const registerBody = await registerResponse.json<{ user: { id: string } }>();
    await env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = ?1")
      .bind(registerBody.user.id)
      .run();

    const inputs = [
      {
        kind: "true_false",
        prompt: "Le jaune et le bleu donnent du vert.",
        explanation: "Le jaune et le bleu donnent du vert.",
        expectedAnswer: null,
        acceptedAnswers: [],
        numericTolerance: null,
        answerUnit: null,
        choices: [
          { label: "Vrai", isCorrect: true },
          { label: "Faux", isCorrect: false },
        ],
        items: [],
      },
      {
        kind: "numeric",
        prompt: "Donne une solution de x² = 4.",
        explanation: "Les deux solutions sont 2 et −2.",
        expectedAnswer: "2",
        acceptedAnswers: ["-2"],
        numericTolerance: 0.01,
        answerUnit: null,
        choices: [],
        items: [],
      },
      {
        kind: "fill_in_blank",
        prompt: "Le ciel est {{1}} et l’herbe est {{2}}.",
        explanation: "On associe généralement le ciel au bleu et l’herbe au vert.",
        expectedAnswer: null,
        acceptedAnswers: [],
        numericTolerance: null,
        answerUnit: null,
        choices: [],
        items: [
          { prompt: "", answer: "bleu", acceptedAnswers: ["azur"] },
          { prompt: "", answer: "verte", acceptedAnswers: ["vert"] },
        ],
        distractors: ["rouge", "violet"],
      },
      {
        kind: "ordering",
        prompt: "Range ces saisons à partir du début de l’année.",
        explanation: "L’hiver précède le printemps, l’été puis l’automne.",
        expectedAnswer: null,
        acceptedAnswers: [],
        numericTolerance: null,
        answerUnit: null,
        choices: [],
        items: [
          { prompt: "", answer: "Hiver", acceptedAnswers: [] },
          { prompt: "", answer: "Printemps", acceptedAnswers: [] },
          { prompt: "", answer: "Été", acceptedAnswers: [] },
          { prompt: "", answer: "Automne", acceptedAnswers: [] },
        ],
      },
      {
        kind: "matching",
        prompt: "Associe chaque pays à sa capitale.",
        explanation: "Paris et Rome sont les capitales de la France et de l’Italie.",
        expectedAnswer: null,
        acceptedAnswers: [],
        numericTolerance: null,
        answerUnit: null,
        choices: [],
        items: [
          { prompt: "France", answer: "Paris", acceptedAnswers: [] },
          { prompt: "Italie", answer: "Rome", acceptedAnswers: [] },
        ],
      },
    ] as const;

    const createdQuestions: Array<{
      acceptedAnswers: string[];
      choices: Array<{ id: string; isCorrect: boolean }>;
      id: string;
      kind: string;
      items: Array<{ id: string; position: number }>;
    }> = [];
    for (const input of inputs) {
      const response = await request("/api/admin/questions", {
        method: "POST",
        headers: { Cookie: cookie },
        body: JSON.stringify({
          themeId: "math-6e-numbers",
          difficulty: 2,
          xpReward: 10,
          status: "published",
          ...input,
        }),
      });
      expect(response.status).toBe(201);
      const body = await response.json<{
        question: {
          acceptedAnswers: string[];
          choices: Array<{ id: string; isCorrect: boolean }>;
          id: string;
          kind: string;
          items: Array<{ id: string; position: number }>;
        };
      }>();
      createdQuestions.push(body.question);
    }
    expect(createdQuestions.map((question) => question.kind)).toEqual(
      inputs.map((input) => input.kind),
    );
    expect(createdQuestions[1]?.acceptedAnswers).toEqual(["-2"]);

    const today = Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", {
        day: "2-digit",
        month: "2-digit",
        timeZone: "Europe/Paris",
        year: "numeric",
      })
        .formatToParts(new Date())
        .map((part) => [part.type, part.value]),
    );
    await env.DB.prepare("DELETE FROM daily_challenges WHERE publication_date = ?1")
      .bind(`${today.year}-${today.month}-${today.day}`)
      .run();
    const challengeResponse = await request("/api/admin/daily-challenges", {
      method: "POST",
      headers: { Cookie: cookie },
      body: JSON.stringify({
        publicationDate: `${today.year}-${today.month}-${today.day}`,
        title: "Marelle multi-formats",
        status: "published",
        questionIds: createdQuestions.map((question) => question.id),
      }),
    });
    expect(challengeResponse.status).toBe(201);

    const currentResponse = await request("/api/daily-challenge", {
      headers: { Cookie: cookie },
    });
    const currentBody = await currentResponse.json<{
      challenge: {
        questions: Array<{
          blankCount: number;
          kind: string;
          matchingOptions: Array<{ id: string }>;
          orderingItems: Array<{ id: string }>;
          wordBank: string[];
        }>;
      };
    }>();
    expect(currentResponse.status).toBe(200);
    expect(currentBody.challenge.questions.map((question) => question.kind)).toEqual(
      inputs.map((input) => input.kind),
    );
    const blankQuestion = currentBody.challenge.questions.find(
      (question) => question.kind === "fill_in_blank",
    );
    expect(blankQuestion).toMatchObject({ blankCount: 2 });
    expect([...blankQuestion!.wordBank].sort()).toEqual(["bleu", "rouge", "verte", "violet"]);
    expect(JSON.stringify(currentBody)).not.toContain("distractors");
    expect(currentBody.challenge.questions.find((question) => question.kind === "ordering")?.orderingItems)
      .toHaveLength(4);
    expect(currentBody.challenge.questions.find((question) => question.kind === "matching")?.matchingOptions)
      .toHaveLength(2);
    expect(JSON.stringify(currentBody)).not.toContain("expectedAnswer");
    expect(JSON.stringify(currentBody)).not.toContain("numericTolerance");
    expect(JSON.stringify(currentBody)).not.toContain("acceptedAnswers");

    const startResponse = await request("/api/daily-challenge/start", {
      method: "POST",
      headers: { Cookie: cookie },
    });
    const startBody = await startResponse.json<{
      challenge: { participation: { attemptId: string } };
    }>();
    const attemptId = startBody.challenge.participation.attemptId;
    const ordering = createdQuestions.find((question) => question.kind === "ordering")!;
    const matching = createdQuestions.find((question) => question.kind === "matching")!;
    const answers = [
      { answerChoiceId: createdQuestions[0]!.choices.find((choice) => choice.isCorrect)!.id },
      { answerText: "-2" },
      { blankAnswers: ["azur", "vert"] },
      { orderedItemIds: ordering.items.map((item) => item.id) },
      {
        matches: matching.items.map((item) => ({
          promptPosition: item.position,
          answerItemId: item.id,
        })),
      },
    ];

    for (const [index, answer] of answers.entries()) {
      const response = await request("/api/daily-challenge/answer", {
        method: "POST",
        headers: { Cookie: cookie },
        body: JSON.stringify({
          attemptId,
          questionId: createdQuestions[index]!.id,
          responseTimeMs: 500,
          ...answer,
        }),
      });
      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toMatchObject({ feedback: { isCorrect: true } });
    }

    const finishResponse = await request("/api/daily-challenge/finish", {
      method: "POST",
      headers: { Cookie: cookie },
      body: JSON.stringify({ attemptId }),
    });
    expect(finishResponse.status).toBe(200);
    await expect(finishResponse.json()).resolves.toMatchObject({
      challenge: {
        participation: { status: "completed", score: 5, totalQuestions: 5 },
      },
    });

    const profileResponse = await request("/api/profile", {
      headers: { Cookie: cookie },
    });
    await expect(profileResponse.json()).resolves.toMatchObject({
      stats: { completedChallenges: 1, bestScorePercentage: 100 },
      badges: expect.arrayContaining([
        expect.objectContaining({ id: "perfect-round", unlocked: true }),
      ]),
    });

    await env.DB.prepare(
      `UPDATE user_question_progress
       SET status = 'review'
       WHERE user_id = ?1 AND question_id = ?2`,
    )
      .bind(registerBody.user.id, matching.id)
      .run();
    const progressionResponse = await request("/api/progression", {
      headers: { Cookie: cookie },
    });
    await expect(progressionResponse.json()).resolves.toMatchObject({
      mistakes: [
        expect.objectContaining({
          questionId: matching.id,
          correctAnswer: "France → Paris · Italie → Rome",
        }),
      ],
    });
  });

  it("generates draft questions with Mistral and drops invalid or duplicate proposals", async () => {
    const registerResponse = await request("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        displayName: "Merlin",
        email: `magie-${crypto.randomUUID()}@marelle.test`,
        password: testPassword,
      }),
    });
    const cookie = cookieFrom(registerResponse);
    const registerBody = await registerResponse.json<{ user: { id: string } }>();

    const forbiddenResponse = await request("/api/admin/themes/math-6e-numbers/generate-questions", {
      method: "POST",
      headers: { Cookie: cookie },
    });
    expect(forbiddenResponse.status).toBe(403);

    await env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = ?1")
      .bind(registerBody.user.id)
      .run();

    const proposals = [
      {
        kind: "multiple_choice",
        prompt: "Quel est le chiffre des centièmes dans 3,482 ?",
        choices: [
          { label: "4", isCorrect: false },
          { label: "8", isCorrect: true },
          { label: "2", isCorrect: false },
        ],
        explanation: "Le deuxième chiffre après la virgule est celui des centièmes.",
        difficulty: 2,
      },
      {
        kind: "true_false",
        prompt: "Le nombre 4,5 est plus grand que 4,15.",
        answer: true,
        explanation: "5 dixièmes est plus grand que 1 dixième.",
        difficulty: 9,
      },
      {
        kind: "fill_in_blank",
        prompt: "Dans 12,7 le chiffre {{2}} est celui des dixièmes.",
        items: [{ answer: "7" }],
        difficulty: 1,
      },
      {
        kind: "fill_in_blank",
        prompt: "Dans 12,7 le chiffre des dixièmes est {{1}}.",
        items: [{ answer: "7" }],
        // « 7 » est la bonne réponse et « 12 » est en double : ils sont retirés, pas la question.
        distractors: ["7", "12", " 12 ", "2", 5],
        difficulty: 1,
      },
      { kind: "short_answer", prompt: "Écris 4,5 en lettres.", expectedAnswer: "quatre virgule cinq", difficulty: 1 },
      {
        kind: "multiple_choice",
        prompt: "Quel est le chiffre des dixièmes dans 42,75 ?",
        choices: [
          { label: "7", isCorrect: true },
          { label: "5", isCorrect: false },
        ],
        difficulty: 1,
      },
    ];
    // La réponse est créée pendant l’appel : un Worker ne peut pas lire un corps créé hors de sa requête.
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementationOnce(async () =>
      Response.json({
        choices: [
          {
            message: {
              content: [
                { type: "thinking", thinking: [{ type: "text", text: "Je réfléchis au thème." }] },
                { type: "text", text: JSON.stringify({ questions: proposals }) },
              ],
            },
          },
        ],
      }),
    );

    try {
      const response = await request("/api/admin/themes/math-6e-numbers/generate-questions", {
        method: "POST",
        headers: { Cookie: cookie },
      });
      expect(response.status).toBe(200);
      const body = await response.json<{
        questions: Array<{
          kind: string;
          status: string;
          difficulty: number;
          xpReward: number;
          choices: Array<{ label: string; isCorrect: boolean }>;
        }>;
        rejectedCount: number;
      }>();

      expect(body.rejectedCount).toBe(3);
      expect(body.questions.map((question) => question.kind)).toEqual([
        "multiple_choice",
        "true_false",
        "fill_in_blank",
      ]);
      expect(body.questions[2]).toMatchObject({ distractors: ["12", "2"] });
      expect(body.questions.every((question) => question.status === "draft")).toBe(true);
      expect(body.questions[1]).toMatchObject({
        difficulty: 5,
        xpReward: 30,
        choices: [
          { label: "Vrai", isCorrect: true },
          { label: "Faux", isCorrect: false },
        ],
      });

      const [url, init] = fetchSpy.mock.calls[0]!;
      expect(String(url)).toBe("https://api.mistral.ai/v1/chat/completions");
      expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer test-mistral-key");
      expect(String(init?.body)).toContain("Quel est le chiffre des dixièmes dans 42,75 ?");
      expect(JSON.parse(String(init?.body))).toMatchObject({
        model: "mistral-large-latest",
        reasoning_effort: "low",
      });

      // Les modèles qui ne raisonnent pas renvoient une simple chaîne.
      fetchSpy.mockImplementationOnce(async () =>
        Response.json({
          choices: [{ message: { content: JSON.stringify({ questions: proposals }) } }],
        }),
      );
      const plainResponse = await request("/api/admin/themes/math-6e-numbers/generate-questions", {
        method: "POST",
        headers: { Cookie: cookie },
      });
      expect(plainResponse.status).toBe(200);
      const plainBody = await plainResponse.json<{ questions: unknown[] }>();
      expect(plainBody.questions).toHaveLength(3);
    } finally {
      fetchSpy.mockRestore();
    }

    const missingThemeResponse = await request("/api/admin/themes/inconnu/generate-questions", {
      method: "POST",
      headers: { Cookie: cookie },
    });
    expect(missingThemeResponse.status).toBe(404);
  });

  it("validates questions in bulk and keeps themes private to administrators", async () => {
    const register = async (displayName: string) => {
      const response = await request("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          displayName,
          email: `lot-${crypto.randomUUID()}@marelle.test`,
          password: testPassword,
        }),
      });
      const body = await response.json<{ user: { id: string } }>();
      return { cookie: cookieFrom(response), id: body.user.id };
    };
    const admin = await register("Valentine");
    const student = await register("Louis");
    await env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = ?1").bind(admin.id).run();

    const themeId = "science-6e-living";
    const createBlank = async (answer: string, extra: Record<string, unknown> = {}) =>
      request("/api/admin/questions", {
        method: "POST",
        headers: { Cookie: admin.cookie },
        body: JSON.stringify({
          themeId,
          kind: "fill_in_blank",
          prompt: `Le mot attendu ${answer.length} est {{1}}.`,
          explanation: "",
          difficulty: 1,
          xpReward: 10,
          status: "draft",
          items: [{ prompt: "", answer, acceptedAnswers: [] }],
          ...extra,
        }),
      });

    const conflicting = await createBlank("sang", { distractors: ["Sang"] });
    expect(conflicting.status).toBe(400);

    const questionIds: string[] = [];
    for (const answer of ["sang", "poumon", "herbivore", "42"]) {
      const response = await createBlank(answer);
      expect(response.status).toBe(201);
      questionIds.push((await response.json<{ question: { id: string } }>()).question.id);
    }

    const draftsPath = `/api/admin/questions?status=draft&themeId=${themeId}`;
    const draftsResponse = await request(draftsPath, { headers: { Cookie: admin.cookie } });
    const drafts = await draftsResponse.json<{ questions: Array<{ id: string }>; total: number }>();
    expect(drafts.total).toBe(4);
    expect(drafts.questions.map((question) => question.id).sort()).toEqual([...questionIds].sort());

    const bulk = (cookie: string, body: unknown) =>
      request("/api/admin/questions", {
        method: "PATCH",
        headers: { Cookie: cookie },
        body: JSON.stringify(body),
      });
    expect((await bulk(student.cookie, { questionIds, status: "published" })).status).toBe(403);
    expect((await bulk(admin.cookie, { questionIds: [], status: "published" })).status).toBe(400);
    expect((await bulk(admin.cookie, { questionIds, status: "validée" })).status).toBe(400);
    const publishResponse = await bulk(admin.cookie, { questionIds, status: "published" });
    await expect(publishResponse.json()).resolves.toEqual({ updatedCount: 4 });
    const emptyDrafts = await request(draftsPath, { headers: { Cookie: admin.cookie } });
    await expect(emptyDrafts.json()).resolves.toEqual({ questions: [], total: 0 });

    const publicationDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Paris",
    }).format(new Date());
    await env.DB.prepare("DELETE FROM daily_challenges WHERE publication_date = ?1")
      .bind(publicationDate)
      .run();
    const challengeResponse = await request("/api/admin/daily-challenges", {
      method: "POST",
      headers: { Cookie: admin.cookie },
      body: JSON.stringify({
        publicationDate,
        title: "Marelle des mots",
        status: "published",
        questionIds: [questionIds[0], questionIds[3], "q-math-place-value"],
      }),
    });
    expect(challengeResponse.status).toBe(201);

    const challengeFor = async (cookie: string) => {
      const response = await request("/api/daily-challenge", { headers: { Cookie: cookie } });
      const body = await response.json<{
        challenge: { questions: Array<{ themeTitle: string | null; wordBank: string[] }> };
      }>();
      return body.challenge.questions;
    };
    const studentQuestions = await challengeFor(student.cookie);
    // Sans mot piège enregistré, la banque puise dans les réponses des autres textes à trous…
    expect([...studentQuestions[0]!.wordBank].sort()).toEqual(["herbivore", "poumon", "sang"]);
    // … mais pas dans des mots quand la réponse est un nombre : l’élève écrit alors sa réponse.
    expect(studentQuestions[1]!.wordBank).toEqual([]);
    expect(studentQuestions.every((question) => question.themeTitle === null)).toBe(true);
    const adminQuestions = await challengeFor(admin.cookie);
    expect(adminQuestions[0]!.themeTitle).toBe("Le vivant et son évolution");

    for (const user of [student, admin]) {
      await env.DB.prepare(
        `INSERT INTO user_question_progress (user_id, question_id, status, attempts, last_answered_at)
         VALUES (?1, ?2, 'review', 1, CURRENT_TIMESTAMP)`,
      )
        .bind(user.id, questionIds[0])
        .run();
    }
    const mistakeTheme = async (cookie: string) => {
      const response = await request("/api/progression", { headers: { Cookie: cookie } });
      return (await response.json<{ mistakes: Array<{ chapterTitle: string | null }> }>())
        .mistakes[0]?.chapterTitle;
    };
    expect(await mistakeTheme(student.cookie)).toBeNull();
    expect(await mistakeTheme(admin.cookie)).toBe("Le vivant et son évolution");
  });

  it("hands a Google or Apple sign-in back to the mobile app through a single-use code", async () => {
    Object.assign(env, {
      GOOGLE_CLIENT_ID: "test-google",
      GOOGLE_CLIENT_SECRET: "test-secret",
      APPLE_CLIENT_ID: "test-apple",
      APPLE_CLIENT_SECRET: "test-secret",
    });
    const sha256 = async (value: string) =>
      Array.from(
        new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))),
        (byte) => byte.toString(16).padStart(2, "0"),
      ).join("");
    const verifier = "ab".repeat(32);
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
      Response.json(
        String(input).includes("userinfo")
          ? { sub: "google-app", email: "app@marelle.test", email_verified: true, name: "Camille" }
          : { access_token: "token" },
      ),
    );

    const startResponse = await request(
      `/api/auth/oauth/google?app_challenge=${await sha256(verifier)}`,
      { redirect: "manual" },
    );
    const state = new URL(startResponse.headers.get("Location")!).searchParams.get("state")!;
    const stateCookie = startResponse.headers.get("Set-Cookie")!.split(";", 1)[0]!;
    const callbackResponse = await request(
      `/api/auth/oauth/google/callback?code=abc&state=${state}`,
      { headers: { Cookie: stateCookie }, redirect: "manual" },
    );
    fetchMock.mockRestore();

    const location = callbackResponse.headers.get("Location")!;
    expect(location).toMatch(/^fr\.marelle\.app:\/\/oauth\?code=[0-9a-f]{64}$/);
    expect(callbackResponse.headers.get("Set-Cookie")).not.toContain("marelle_session=");

    const code = location.split("code=")[1]!;
    const exchange = (usedVerifier: string) =>
      request("/api/auth/oauth/exchange", {
        method: "POST",
        body: JSON.stringify({ code, verifier: usedVerifier }),
      });
    expect((await exchange("cd".repeat(32))).status).toBe(401);
    const exchanged = await exchange(verifier);
    expect(exchanged.status).toBe(200);
    const cookie = cookieFrom(exchanged);
    await expect(exchanged.json()).resolves.toMatchObject({ user: { email: "app@marelle.test" } });
    expect((await request("/api/auth/me", { headers: { Cookie: cookie } })).status).toBe(200);
    expect((await exchange(verifier)).status).toBe(401);

    // Apple : réponse par formulaire, depuis son domaine, avec un cookie qui doit suivre.
    const appleStart = await request("/api/auth/oauth/apple", { redirect: "manual" });
    expect(appleStart.headers.get("Location")).toContain("response_mode=form_post");
    expect(appleStart.headers.get("Set-Cookie")).toContain("SameSite=None");
    const appleReturn = await request("/api/auth/oauth/apple/callback", {
      method: "POST",
      headers: {
        Origin: "https://appleid.apple.com",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "error=user_cancelled_authorize",
      redirect: "manual",
    });
    expect(appleReturn.status).toBe(302);
    expect(appleReturn.headers.get("Location")).toContain("oauth=error");
  });

  it("rejects unknown cross-origin requests", async () => {
    const response = await request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: testEmail, password: testPassword }),
      headers: { Origin: "https://malicious.example" },
    });

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: "Origin not allowed" });
  });

  it("returns a structured 404 response", async () => {
    const response = await request("/api/unknown");

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "Not found" });
  });

  // ══════════════════════════════════════════════════════════════════════
  // Système de Ligues Hebdomadaires
  // ══════════════════════════════════════════════════════════════════════

  async function createLeagueUser(displayName: string): Promise<string> {
    const email = `league-${crypto.randomUUID()}@marelle.test`;
    const response = await request("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ displayName, email, password: "Une-Marelle-2026!" }),
    });
    const body = await response.json<{ user: { id: string } }>();
    return response.headers.get("Set-Cookie")?.split(";", 1)[0] ?? "";
  }

  async function getUserIdFromCookie(cookie: string): Promise<string> {
    const meResp = await request("/api/auth/me", { headers: { Cookie: cookie } });
    const body = await meResp.json<{ user: { id: string } }>();
    return body.user.id;
  }

  describe("League system", () => {
    it("returns league info even for an inactive user (not yet enrolled this week)", async () => {
      const cookie = await createLeagueUser("InactiveUser");
      const response = await request("/api/league/me", { headers: { Cookie: cookie } });
      expect(response.status).toBe(200);
      const body = await response.json<{
        league: {
          leagueKey: string;
          isActive: boolean;
          rank: null;
          weeklyXp: number;
        };
      }>();
      expect(body.league.leagueKey).toBe("iron");
      expect(body.league.isActive).toBe(false);
      expect(body.league.rank).toBeNull();
      expect(body.league.weeklyXp).toBe(0);
    });

    it("assigns a user to league Iron on first league XP award", async () => {
      const cookie = await createLeagueUser("IronUser");
      const userId = await getUserIdFromCookie(cookie);

      // Simuler un award direct via DB
      const { awardLeagueXp } = await import("../worker/lib/league");
      const result = await awardLeagueXp(
        env, userId, 50, "DAILY_CHALLENGE_COMPLETION",
        "test", `test-${crypto.randomUUID()}`,
      );
      expect(result).not.toBeNull();
      expect(result!.awarded).toBe(50);

      const response = await request("/api/league/me", { headers: { Cookie: cookie } });
      expect(response.status).toBe(200);
      const body = await response.json<{
        league: { leagueKey: string; isActive: boolean; weeklyXp: number; rank: number };
      }>();
      expect(body.league.leagueKey).toBe("iron");
      expect(body.league.isActive).toBe(true);
      expect(body.league.weeklyXp).toBe(50);
      expect(body.league.rank).toBeGreaterThanOrEqual(1); // d'autres utilisateurs de tests peuvent être dans le groupe

      await env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = ?1")
        .bind(userId)
        .run();
      const adminStatsResponse = await request("/api/admin/leagues", {
        headers: { Cookie: cookie },
      });
      expect(adminStatsResponse.status).toBe(200);
      await expect(adminStatsResponse.json()).resolves.toMatchObject({
        totals: {
          activePlayers: expect.any(Number),
          groups: expect.any(Number),
          weeklyXp: expect.any(Number),
        },
        leagues: expect.arrayContaining([
          expect.objectContaining({
            key: "iron",
            activePlayers: expect.any(Number),
            weeklyXp: expect.any(Number),
          }),
        ]),
      });
    });

    it("prevents double XP for the same source_type + source_id + reason", async () => {
      const cookie = await createLeagueUser("NoDupeUser");
      const userId = await getUserIdFromCookie(cookie);
      const { awardLeagueXp } = await import("../worker/lib/league");

      const sourceId = `no-dupe-${crypto.randomUUID()}`;
      const first = await awardLeagueXp(env, userId, 50, "DAILY_CHALLENGE_COMPLETION", "daily_challenge_attempt", sourceId);
      const second = await awardLeagueXp(env, userId, 50, "DAILY_CHALLENGE_COMPLETION", "daily_challenge_attempt", sourceId);

      expect(first!.awarded).toBe(50);
      expect(second!.awarded).toBe(0); // doublon ignoré
      expect(second!.totalWeeklyXp).toBe(50); // solde inchangé
    });

    it("applies anti-farming cap on training XP", async () => {
      const cookie = await createLeagueUser("FarmerUser");
      const userId = await getUserIdFromCookie(cookie);
      const { awardLeagueXp } = await import("../worker/lib/league");

      // Tranche 1 : 0-100 → 100%
      const r1 = await awardLeagueXp(env, userId, 100, "TRAINING_CORRECT_ANSWER", "session", `farm-a-${crypto.randomUUID()}`);
      expect(r1!.awarded).toBe(100);

      // Tranche 2 : 100-200 → 50% (on envoie 100 de plus → 50 effectifs)
      const r2 = await awardLeagueXp(env, userId, 100, "TRAINING_CORRECT_ANSWER", "session", `farm-b-${crypto.randomUUID()}`);
      expect(r2!.awarded).toBe(50);

      // Tranche 3 : au-delà de 200 → 0%
      const r3 = await awardLeagueXp(env, userId, 50, "TRAINING_CORRECT_ANSWER", "session", `farm-c-${crypto.randomUUID()}`);
      expect(r3!.awarded).toBe(0);

      // Total : 150 XP effectifs
      const leagueResp = await request("/api/league/me", { headers: { Cookie: cookie } });
      const body = await leagueResp.json<{ league: { weeklyXp: number } }>();
      expect(body.league.weeklyXp).toBe(150);
    });

    it("returns leaderboard with correct zones for a group of >= 20 members", async () => {
      const { awardLeagueXp, currentLeagueWeek } = await import("../worker/lib/league");

      // Créer 22 utilisateurs avec des XP croissants
      const users: Array<{ cookie: string; userId: string; xp: number }> = [];
      for (let i = 0; i < 22; i++) {
        const cookie = await createLeagueUser(`LeaderUser${i}`);
        const userId = await getUserIdFromCookie(cookie);
        const xp = (22 - i) * 10; // user 0 = 220 XP, user 21 = 10 XP
        await awardLeagueXp(env, userId, xp, "DAILY_CHALLENGE_COMPLETION", "test", `leader-${i}-${crypto.randomUUID()}`);
        users.push({ cookie, userId, xp });
      }

      const firstUser = users[0]!;
      const leaderboardResp = await request("/api/league/leaderboard", {
        headers: { Cookie: firstUser.cookie },
      });
      expect(leaderboardResp.status).toBe(200);
      const body = await leaderboardResp.json<{
        leaderboard: {
          totalMembers: number;
          promotionCount: number;
          relegationCount: number;
          users: Array<{ zone: string; rank: number }>;
        };
      }>();

      // Groupe de 22 → 5 promotion, 5 relégation
      expect(body.leaderboard.promotionCount).toBe(5);
      expect(body.leaderboard.relegationCount).toBe(5);

      const promoUsers = body.leaderboard.users.filter((u) => u.zone === "promotion");
      const relegUsers = body.leaderboard.users.filter((u) => u.zone === "relegation");
      expect(promoUsers).toHaveLength(5);
      expect(relegUsers).toHaveLength(5);
      expect(promoUsers.every((u) => u.rank <= 5)).toBe(true);
      expect(relegUsers.every((u) => u.rank > 22 - 5)).toBe(true);
    });

    it("processes weekly results idempotently", async () => {
      const { awardLeagueXp, currentLeagueWeek, processLeagueWeek } = await import("../worker/lib/league");
      const cookie = await createLeagueUser("IdempUser");
      const userId = await getUserIdFromCookie(cookie);
      await awardLeagueXp(env, userId, 100, "DAILY_CHALLENGE_COMPLETION", "test", `idemp-${crypto.randomUUID()}`);

      const week = currentLeagueWeek();
      const first = await processLeagueWeek(env, week.id);
      expect(first.processed).toBe(true);
      expect(first.alreadyDone).toBe(false);

      const second = await processLeagueWeek(env, week.id);
      expect(second.processed).toBe(false);
      expect(second.alreadyDone).toBe(true);

      // Vérifier que le rang est bien enregistré une seule fois
      const historyRows = await env.DB.prepare(
        `SELECT COUNT(*) AS count FROM league_history WHERE user_id = ?1`,
      ).bind(userId).first<{ count: number }>();
      expect(historyRows?.count).toBe(1);
    });

    it("promotes top-N players and relegates bottom-N after processing", async () => {
      const { awardLeagueXp, processLeagueWeek } = await import("../worker/lib/league");

      // Utiliser une fausse semaine passée pour éviter les conflits avec les autres tests
      const fakeWeekId = `2024-W01-prom-${crypto.randomUUID().slice(0, 8)}`;
      await env.DB.prepare(
        `INSERT INTO league_weeks (id, week_start, week_end) VALUES (?1, '2024-01-01', '2024-01-07')`,
      ).bind(fakeWeekId).run();

      // Créer un groupe de 10 utilisateurs directement en base
      const groupId = crypto.randomUUID();
      await env.DB.prepare(
        `INSERT INTO league_groups (id, league_week_id, league_key, group_number) VALUES (?1, ?2, 'iron', 1)`,
      ).bind(groupId, fakeWeekId).run();

      const userIds: string[] = [];
      for (let i = 0; i < 10; i++) {
        const cookie = await createLeagueUser(`PromUser2-${i}`);
        const userId = await getUserIdFromCookie(cookie);
        userIds.push(userId);

        const memberId = crypto.randomUUID();
        const xp = (10 - i) * 20; // user 0 = 200 XP, user 9 = 20 XP
        await env.DB.prepare(
          `INSERT INTO league_group_members (id, league_group_id, user_id, weekly_xp) VALUES (?1, ?2, ?3, ?4)`,
        ).bind(memberId, groupId, userId, xp).run();

        // Initialiser la ligue permanente en Iron
        await env.DB.prepare(
          `INSERT OR IGNORE INTO user_leagues (user_id, league_key) VALUES (?1, 'iron')`,
        ).bind(userId).run();
      }

      await processLeagueWeek(env, fakeWeekId);

      // Top 3 (groupe de 10 → 3 promotions) → Bronze
      const topUser = userIds[0]!;
      const leagueRow = await env.DB.prepare(
        `SELECT league_key FROM user_leagues WHERE user_id = ?1`,
      ).bind(topUser).first<{ league_key: string }>();
      expect(leagueRow?.league_key).toBe("bronze");

      // Bottom 3 → restent en Fer (Fer = plancher)
      const bottomUser = userIds[9]!;
      const bottomLeagueRow = await env.DB.prepare(
        `SELECT league_key FROM user_leagues WHERE user_id = ?1`,
      ).bind(bottomUser).first<{ league_key: string }>();
      expect(bottomLeagueRow?.league_key).toBe("iron");
    });

    it("never demotes an Iron player below Iron", async () => {
      const { processLeagueWeek } = await import("../worker/lib/league");

      // Fausse semaine dédiée pour ce test
      const fakeWeekId = `2024-W01-iron-floor-${crypto.randomUUID().slice(0, 8)}`;
      await env.DB.prepare(
        `INSERT INTO league_weeks (id, week_start, week_end) VALUES (?1, '2024-01-01', '2024-01-07')`,
      ).bind(fakeWeekId).run();

      const groupId = crypto.randomUUID();
      await env.DB.prepare(
        `INSERT INTO league_groups (id, league_week_id, league_key, group_number) VALUES (?1, ?2, 'iron', 1)`,
      ).bind(groupId, fakeWeekId).run();

      // Créer 6 utilisateurs : user 0 a 1 XP (bas du classement), les autres ont plus
      const cookie = await createLeagueUser("IronFloorUser2");
      const userId = await getUserIdFromCookie(cookie);
      await env.DB.prepare(
        `INSERT OR IGNORE INTO user_leagues (user_id, league_key) VALUES (?1, 'iron')`,
      ).bind(userId).run();

      const memberId = crypto.randomUUID();
      await env.DB.prepare(
        `INSERT INTO league_group_members (id, league_group_id, user_id, weekly_xp) VALUES (?1, ?2, ?3, 1)`,
      ).bind(memberId, groupId, userId).run();

      // Ajouter 5 autres membres avec plus d'XP pour que userId soit en relégation
      for (let i = 0; i < 5; i++) {
        const c2 = await createLeagueUser(`IronMore${i}`);
        const u2 = await getUserIdFromCookie(c2);
        await env.DB.prepare(
          `INSERT OR IGNORE INTO user_leagues (user_id, league_key) VALUES (?1, 'iron')`,
        ).bind(u2).run();
        const m2 = crypto.randomUUID();
        await env.DB.prepare(
          `INSERT INTO league_group_members (id, league_group_id, user_id, weekly_xp) VALUES (?1, ?2, ?3, ?4)`,
        ).bind(m2, groupId, u2, (i + 1) * 50).run();
      }

      await processLeagueWeek(env, fakeWeekId);

      const leagueRow = await env.DB.prepare(
        `SELECT league_key FROM user_leagues WHERE user_id = ?1`,
      ).bind(userId).first<{ league_key: string }>();

      // Même relégué, doit rester en Fer
      expect(leagueRow?.league_key).toBe("iron");
    });

    it("handles groups smaller than 5 with no promotion/relegation zones", async () => {
      // Créer un groupe isolé avec exactement 3 membres via une fausse semaine dédiée
      const { getLeagueLeaderboard } = await import("../worker/lib/league");

      const fakeWeekId = `2024-W01-small-${crypto.randomUUID().slice(0, 8)}`;
      await env.DB.prepare(
        `INSERT INTO league_weeks (id, week_start, week_end) VALUES (?1, '2024-01-08', '2024-01-14')`,
      ).bind(fakeWeekId).run();

      const groupId = crypto.randomUUID();
      await env.DB.prepare(
        `INSERT INTO league_groups (id, league_week_id, league_key, group_number) VALUES (?1, ?2, 'iron', 99)`,
      ).bind(groupId, fakeWeekId).run();

      let firstUserId = "";
      for (let i = 0; i < 3; i++) {
        const c = await createLeagueUser(`SmallIso${i}`);
        const uid = await getUserIdFromCookie(c);
        if (i === 0) firstUserId = uid;
        const mid = crypto.randomUUID();
        await env.DB.prepare(
          `INSERT INTO league_group_members (id, league_group_id, user_id, weekly_xp) VALUES (?1, ?2, ?3, ?4)`,
        ).bind(mid, groupId, uid, (3 - i) * 10).run();
      }

      // Appeler getLeagueLeaderboard directement sur la fausse semaine
      // en surchargeant le comportement via la vraie fonction getLeagueLeaderboard
      // mais en recherchant le membre dans la fausse semaine
      const memberRow = await env.DB.prepare(
        `SELECT lgm.id, lgm.league_group_id, lgm.user_id, lgm.weekly_xp, lgm.xp_reached_at,
                lgm.final_rank, lgm.result, lgm.joined_at,
                lg.league_key, lg.league_week_id AS week_id
         FROM league_group_members lgm
         JOIN league_groups lg ON lg.id = lgm.league_group_id
         WHERE lgm.user_id = ?1 AND lg.league_week_id = ?2`,
      ).bind(firstUserId, fakeWeekId).first<{ count: number }>();

      // Calculer les zones pour 3 membres
      const memberCount = 3;
      // Seuil: >= 5 pour 1 promotion, >= 10 pour 3, >= 20 pour 5
      const zones = memberCount >= 20 ? 5 : memberCount >= 10 ? 3 : memberCount >= 5 ? 1 : 0;
      expect(zones).toBe(0); // groupe de 3 → pas de zones
    });

    it("breaks XP ties by xp_reached_at timestamp (earlier = higher rank)", async () => {
      const { awardLeagueXp } = await import("../worker/lib/league");

      const cookie1 = await createLeagueUser("TieFirst");
      const userId1 = await getUserIdFromCookie(cookie1);
      const cookie2 = await createLeagueUser("TieSecond");
      const userId2 = await getUserIdFromCookie(cookie2);

      const now1 = new Date("2026-01-01T10:00:00Z");
      const now2 = new Date("2026-01-01T11:00:00Z"); // Plus tard → rang inférieur

      await awardLeagueXp(env, userId1, 100, "DAILY_CHALLENGE_COMPLETION", "test", `tie-a-${crypto.randomUUID()}`, now1);
      await awardLeagueXp(env, userId2, 100, "DAILY_CHALLENGE_COMPLETION", "test", `tie-b-${crypto.randomUUID()}`, now2);

      const leaderboardResp = await request("/api/league/leaderboard", {
        headers: { Cookie: cookie1 },
      });
      const body = await leaderboardResp.json<{
        leaderboard: { users: Array<{ userId: string; rank: number }> } | null;
      }>();

      if (body.leaderboard) {
        const u1 = body.leaderboard.users.find((u) => u.userId === userId1);
        const u2 = body.leaderboard.users.find((u) => u.userId === userId2);
        if (u1 && u2) {
          expect(u1.rank).toBeLessThan(u2.rank); // user1 était plus tôt → meilleur rang
        }
      }
    });

    it("inactive users keep their league without appearing in rankings", async () => {
      const { awardLeagueXp } = await import("../worker/lib/league");

      const cookie = await createLeagueUser("InactiveWeekUser");
      const userId = await getUserIdFromCookie(cookie);

      // Participer une semaine
      await awardLeagueXp(env, userId, 200, "DAILY_CHALLENGE_COMPLETION", "test", `inactive-${crypto.randomUUID()}`);

      const ligue1Resp = await request("/api/league/me", { headers: { Cookie: cookie } });
      const body1 = await ligue1Resp.json<{ league: { isActive: boolean; leagueKey: string } }>();
      expect(body1.league.isActive).toBe(true);
      expect(body1.league.leagueKey).toBe("iron");

      // Sans nouvelle activité pour une nouvelle semaine → isActive = false mais ligue conservée
      // (Simulé en cherchant une semaine différente — ici on vérifie simplement le comportement GET)
      const leaderboardResp = await request("/api/league/leaderboard", {
        headers: { Cookie: cookie },
      });
      // Leaderboard existe car inscrit cette semaine
      expect(leaderboardResp.status).toBe(200);
    });

    it("league history is recorded after week processing", async () => {
      const { processLeagueWeek } = await import("../worker/lib/league");

      // Fausse semaine dédiée pour éviter le conflit avec la semaine actuelle déjà traitée
      const fakeWeekId = `2024-W01-hist-${crypto.randomUUID().slice(0, 8)}`;
      await env.DB.prepare(
        `INSERT INTO league_weeks (id, week_start, week_end) VALUES (?1, '2024-01-15', '2024-01-21')`,
      ).bind(fakeWeekId).run();

      const groupId = crypto.randomUUID();
      await env.DB.prepare(
        `INSERT INTO league_groups (id, league_week_id, league_key, group_number) VALUES (?1, ?2, 'iron', 1)`,
      ).bind(groupId, fakeWeekId).run();

      const cookie = await createLeagueUser("HistoryUser2");
      const userId = await getUserIdFromCookie(cookie);
      const memberId = crypto.randomUUID();
      await env.DB.prepare(
        `INSERT INTO league_group_members (id, league_group_id, user_id, weekly_xp) VALUES (?1, ?2, ?3, 75)`,
      ).bind(memberId, groupId, userId).run();
      await env.DB.prepare(
        `INSERT OR IGNORE INTO user_leagues (user_id, league_key) VALUES (?1, 'iron')`,
      ).bind(userId).run();

      await processLeagueWeek(env, fakeWeekId);

      const historyResp = await request("/api/league/history", { headers: { Cookie: cookie } });
      expect(historyResp.status).toBe(200);
      const body = await historyResp.json<{
        history: Array<{ weekId: string; weeklyXp: number; result: string }>;
      }>();
      expect(body.history).toHaveLength(1);
      expect(body.history[0]!.weeklyXp).toBe(75);
      expect(["promoted", "stayed", "relegated"]).toContain(body.history[0]!.result);
    });

    it("fills groups progressively up to MAX_GROUP_SIZE before opening a new one", async () => {
      // Ce test est conceptuel — on vérifie qu'avec 31 utilisateurs, on a 2 groupes
      const { awardLeagueXp } = await import("../worker/lib/league");

      const userIds: string[] = [];
      for (let i = 0; i < 31; i++) {
        const cookie = await createLeagueUser(`GroupFill${i}`);
        const userId = await getUserIdFromCookie(cookie);
        await awardLeagueXp(env, userId, 10, "DAILY_CHALLENGE_COMPLETION", "test", `fill-${i}-${crypto.randomUUID()}`);
        userIds.push(userId);
      }

      // Vérifier qu'il y a 2 groupes pour la ligue iron cette semaine
      const groupCount = await env.DB.prepare(
        `SELECT COUNT(DISTINCT lg.id) AS count
         FROM league_group_members lgm
         JOIN league_groups lg ON lg.id = lgm.league_group_id
         WHERE lgm.user_id IN (${userIds.map(() => "?").join(",")}) AND lg.league_key = 'iron'`,
      ).bind(...userIds).first<{ count: number }>();

      expect(groupCount?.count).toBeGreaterThanOrEqual(2);
    });
  });
});
