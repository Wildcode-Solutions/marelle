import {
  createSession,
  loginEventInsertStatement,
  sessionInsertStatement,
  type AuthUser,
} from "../lib/auth";
import { createSessionToken, hashSessionToken } from "../lib/crypto";
import { HttpError, json, readJsonObject } from "../lib/http";

type Provider = "google" | "apple";
type OAuthEnv = Env & {
  OAUTH_APP_URL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  APPLE_CLIENT_ID?: string;
  APPLE_CLIENT_SECRET?: string;
};

interface ProviderIdentity {
  subject: string;
  email: string | null;
  name: string | null;
}

interface UserRow {
  id: string;
  email: string;
  role: "student" | "admin";
  display_name: string;
  avatar_emoji: string;
  profile_color: string;
  school_level_id: string;
  school_level_label: string;
}

const STATE_COOKIE = "marelle_oauth_state";
const STATE_TTL = 600;
/** Schéma d’adresse par lequel la fenêtre de connexion iOS rend la main à l’application. */
const APP_REDIRECT = "fr.marelle.app://oauth";
const APP_CODE_TTL = 120;
const HEX_64 = /^[0-9a-f]{64}$/;
const GOOGLE_REDIRECT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO = "https://openidconnect.googleapis.com/v1/userinfo";
const APPLE_REDIRECT = "https://appleid.apple.com/auth/authorize";
const APPLE_TOKEN = "https://appleid.apple.com/auth/token";
const APPLE_REVOKE = "https://appleid.apple.com/auth/revoke";
const APPLE_JWKS = "https://appleid.apple.com/auth/keys";

function randomState(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function readCookie(request: Request, name: string): string | null {
  const cookie = request.headers.get("Cookie");
  if (!cookie) return null;
  for (const pair of cookie.split(";")) {
    const index = pair.indexOf("=");
    if (index >= 0 && pair.slice(0, index).trim() === name) return pair.slice(index + 1).trim();
  }
  return null;
}

// Apple répond par un formulaire envoyé depuis son domaine : avec SameSite=Lax, le navigateur
// ne joindrait pas le cookie.
function stateCookie(request: Request, provider: Provider, value: string, maxAge: number): string {
  const isSecure = new URL(request.url).protocol === "https:";
  const sameSite = provider === "apple" && isSecure ? "None" : "Lax";
  return `${STATE_COOKIE}=${value}; Path=/api/auth/oauth; HttpOnly; SameSite=${sameSite}; Max-Age=${maxAge}${isSecure ? "; Secure" : ""}`;
}

function providerConfig(env: OAuthEnv, provider: Provider): { clientId: string; clientSecret: string } {
  const clientId = provider === "google" ? env.GOOGLE_CLIENT_ID : env.APPLE_CLIENT_ID;
  const clientSecret = provider === "google" ? env.GOOGLE_CLIENT_SECRET : env.APPLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new HttpError(503, `La connexion ${provider === "google" ? "Google" : "Apple"} n’est pas encore configurée.`);
  }
  return { clientId, clientSecret };
}

function callbackUrl(request: Request, rawEnv: Env, provider: Provider): string {
  const env = rawEnv as OAuthEnv;
  const baseUrl = env.OAUTH_APP_URL || request.url;
  return new URL(`/api/auth/oauth/${provider}/callback`, baseUrl).toString();
}

export function oauthStart(request: Request, rawEnv: Env, provider: Provider): Response {
  const params = new URL(request.url).searchParams;
  const destination = params.get("return_to") === "delete-account" ? "delete-account" : "";
  return startProvider(request, rawEnv, provider, params.get("app_challenge"), destination);
}

function startProvider(request: Request, rawEnv: Env, provider: Provider, challenge: string | null, purpose: string): Response {
  const { clientId } = providerConfig(rawEnv as OAuthEnv, provider);
  const state = randomState();
  // Présent quand la demande vient de l’application : seul le détenteur du secret correspondant
  // pourra échanger le code contre une session.
  if (challenge !== null && !HEX_64.test(challenge)) {
    throw new HttpError(400, "La demande de connexion est invalide.");
  }
  const url = new URL(provider === "google" ? GOOGLE_REDIRECT : APPLE_REDIRECT);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", callbackUrl(request, rawEnv, provider));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", provider === "google" ? "openid email profile" : "name email");
  url.searchParams.set("state", state);
  if (provider === "apple") url.searchParams.set("response_mode", "form_post");
  const headers = new Headers({ Location: url.toString(), "Set-Cookie": stateCookie(request, provider, `${state}.${challenge ?? ""}.${purpose}`, STATE_TTL), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  return new Response(null, { status: 302, headers });
}

export async function createAppleDeletionIntent(request: Request, env: Env, userId: string): Promise<Response> {
  const { confirmed } = await readJsonObject(request);
  if (confirmed !== true) throw new HttpError(400, "Confirme la suppression du compte.");
  const identity = await env.DB.prepare(
    "SELECT 1 FROM oauth_identities WHERE user_id = ?1 AND provider = 'apple'",
  ).bind(userId).first();
  if (!identity) throw new HttpError(409, "Ce compte n’est pas associé à Apple.");
  const token = createSessionToken();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM account_deletion_intents WHERE expires_at <= unixepoch() OR user_id = ?1").bind(userId),
    env.DB.prepare(
      "INSERT INTO account_deletion_intents (token_hash, user_id, expires_at) VALUES (?1, ?2, unixepoch() + ?3)",
    ).bind(await hashSessionToken(token), userId, STATE_TTL),
  ]);
  const url = new URL("/api/auth/oauth/apple/delete-account", (env as OAuthEnv).OAUTH_APP_URL || request.url);
  url.searchParams.set("intent", token);
  return json(request, { url: url.toString() });
}

export async function startAppleDeletion(request: Request, env: Env): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const token = params.get("intent") ?? "";
  const intentHash = HEX_64.test(token) ? await hashSessionToken(token) : "";
  const intent = await env.DB.prepare(
    "SELECT 1 FROM account_deletion_intents WHERE token_hash = ?1 AND expires_at > unixepoch()",
  ).bind(intentHash).first();
  if (!intent) throw new HttpError(400, "La demande de suppression a expiré.");
  return startProvider(request, env, "apple", null, `delete-apple:${intentHash}:${params.get("app") === "ios" ? "ios" : "web"}`);
}

async function completeAppleDeletion(request: Request, env: OAuthEnv, code: string, intentHash: string): Promise<void> {
  const config = providerConfig(env, "apple");
  const tokens = await exchangeCode(request, "apple", code, config, env);
  const identity = await appleIdentity(tokens.id_token, config.clientId);
  const entry = await env.DB.prepare(
    `DELETE FROM account_deletion_intents
     WHERE token_hash = ?1 AND expires_at > unixepoch()
       AND user_id IN (SELECT user_id FROM oauth_identities WHERE provider = 'apple' AND subject = ?2)
     RETURNING user_id`,
  ).bind(intentHash, identity.subject).first<{ user_id: string }>();
  if (!entry) throw new HttpError(401, "Utilise le compte Apple associé à ton profil Marelle.");

  const tokenType = typeof tokens.refresh_token === "string" ? "refresh_token" : "access_token";
  const token = tokens[tokenType];
  if (typeof token !== "string") throw new HttpError(502, "Apple n’a pas fourni de jeton à révoquer.");
  const response = await fetch(APPLE_REVOKE, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      token,
      token_type_hint: tokenType,
    }),
  });
  if (!response.ok) throw new HttpError(502, "Apple n’a pas pu révoquer la connexion.");
  await env.DB.prepare("DELETE FROM users WHERE id = ?1").bind(entry.user_id).run();
}

async function exchangeCode(
  request: Request,
  provider: Provider,
  code: string,
  config: { clientId: string; clientSecret: string },
  env: OAuthEnv,
): Promise<Record<string, unknown>> {
  const response = await fetch(provider === "google" ? GOOGLE_TOKEN : APPLE_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: callbackUrl(request, env, provider),
      grant_type: "authorization_code",
    }),
  });
  if (!response.ok) throw new HttpError(401, "Le fournisseur de connexion a refusé la demande.");
  return await response.json() as Record<string, unknown>;
}

function decodeBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

function decodeJwtPart(value: string): Record<string, unknown> {
  try {
    return JSON.parse(new TextDecoder().decode(decodeBase64Url(value))) as Record<string, unknown>;
  } catch {
    throw new HttpError(401, "La réponse d’identité du fournisseur est invalide.");
  }
}

async function appleIdentity(token: unknown, clientId: string): Promise<ProviderIdentity> {
  if (typeof token !== "string") throw new HttpError(401, "Apple n’a pas renvoyé d’identité.");
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) throw new HttpError(401, "Le jeton Apple est invalide.");
  const [encodedHeader, encodedClaims, encodedSignature] = parts as [string, string, string];
  const header = decodeJwtPart(encodedHeader);
  const claims = decodeJwtPart(encodedClaims);
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw new HttpError(401, "Le jeton Apple est invalide.");
  const keysResponse = await fetch(APPLE_JWKS);
  if (!keysResponse.ok) throw new HttpError(503, "La vérification Apple est temporairement indisponible.");
  const keySet = await keysResponse.json() as { keys?: Array<JsonWebKey & { kid?: string }> };
  const jwk = keySet.keys?.find((key) => key.kid === header.kid);
  if (!jwk) throw new HttpError(401, "La signature Apple n’est pas reconnue.");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const validSignature = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    decodeBase64Url(encodedSignature),
    new TextEncoder().encode(`${encodedHeader}.${encodedClaims}`),
  );
  const now = Math.floor(Date.now() / 1000);
  const audience = claims.aud;
  if (
    !validSignature || claims.iss !== "https://appleid.apple.com" ||
    !(audience === clientId || (Array.isArray(audience) && audience.includes(clientId))) ||
    typeof claims.exp !== "number" || claims.exp <= now || typeof claims.sub !== "string" ||
    (typeof claims.email !== "string" && typeof claims.email !== "undefined") ||
    (typeof claims.email === "string" && claims.email_verified !== true && claims.email_verified !== "true")
  ) {
    throw new HttpError(401, "L’identité Apple n’a pas pu être vérifiée.");
  }
  return { subject: claims.sub, email: typeof claims.email === "string" ? claims.email : null, name: null };
}

async function getProviderIdentity(
  request: Request,
  provider: Provider,
  env: OAuthEnv,
  code: string,
): Promise<ProviderIdentity> {
  const config = providerConfig(env, provider);
  const tokens = await exchangeCode(request, provider, code, config, env);
  if (provider === "apple") return appleIdentity(tokens.id_token, config.clientId);
  if (typeof tokens.access_token !== "string") throw new HttpError(401, "Google n’a pas renvoyé de jeton d’accès.");
  const response = await fetch(GOOGLE_USERINFO, { headers: { Authorization: `Bearer ${tokens.access_token}` } });
  if (!response.ok) throw new HttpError(401, "Google n’a pas pu confirmer cette identité.");
  const profile = await response.json() as Record<string, unknown>;
  if (typeof profile.sub !== "string" || typeof profile.email !== "string" || profile.email_verified !== true) {
    throw new HttpError(401, "Une adresse e-mail vérifiée est requise pour se connecter.");
  }
  return { subject: profile.sub, email: profile.email.trim().toLowerCase(), name: typeof profile.name === "string" ? profile.name : null };
}

async function getOrCreateUser(env: Env, provider: Provider, identity: ProviderIdentity): Promise<{ user: UserRow; created: boolean }> {
  const linked = await env.DB.prepare(
    `SELECT u.id, u.email, u.role, u.display_name, u.avatar_emoji, u.profile_color,
      u.school_level_id, l.label AS school_level_label
     FROM oauth_identities i JOIN users u ON u.id = i.user_id
     JOIN school_levels l ON l.id = u.school_level_id
     WHERE i.provider = ?1 AND i.subject = ?2`,
  ).bind(provider, identity.subject).first<UserRow>();
  if (linked) return { user: linked, created: false };

  if (!identity.email) throw new HttpError(401, "Le fournisseur n’a pas fourni d’adresse e-mail.");
  const email = identity.email.trim().toLowerCase();
  const existing = await env.DB.prepare(
    `SELECT id, email, role, display_name, avatar_emoji, profile_color,
      school_level_id, (SELECT label FROM school_levels WHERE id = users.school_level_id) AS school_level_label
     FROM users WHERE email = ?1 COLLATE NOCASE`,
  ).bind(email).first<UserRow>();
  const user = existing ?? await (async () => {
    const level = await env.DB.prepare("SELECT id, label FROM school_levels ORDER BY position ASC LIMIT 1").first<{ id: string; label: string }>();
    if (!level) throw new HttpError(500, "Aucun niveau scolaire n’est disponible.");
    const displayName = (identity.name?.trim().replace(/\s+/g, " ") || email.split("@")[0] || "Élève").slice(0, 40);
    if (displayName.length < 2) throw new HttpError(400, "Le fournisseur n’a pas fourni de nom utilisable.");
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO users (id, email, display_name, school_level_id, last_request_at)
       VALUES (?1, ?2, ?3, ?4, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`,
    ).bind(id, email, displayName, level.id).run();
    return { id, email, role: "student", display_name: displayName, avatar_emoji: "🧑‍🎓", profile_color: "#6C5CE7", school_level_id: level.id, school_level_label: level.label };
  })();

  await env.DB.prepare(
    "INSERT INTO oauth_identities (provider, subject, user_id) VALUES (?1, ?2, ?3)",
  ).bind(provider, identity.subject, user.id).run();
  return { user, created: existing === null };
}

function publicUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    displayName: row.display_name,
    avatarEmoji: row.avatar_emoji,
    profileColor: row.profile_color,
    schoolLevel: { id: row.school_level_id, label: row.school_level_label },
  };
}

function appRedirect(request: Request, env: OAuthEnv, result: "success" | "error", destination = ""): string {
  const base = env.OAUTH_APP_URL || new URL(request.url).origin;
  if (destination === "delete-account") return new URL(`/suppression-compte?oauth=${result}`, base).toString();
  return new URL(`/connexion?oauth=${result}`, base).toString();
}

export async function oauthCallback(request: Request, rawEnv: Env, provider: Provider): Promise<Response> {
  const env = rawEnv as OAuthEnv;
  const params = request.method === "POST"
    ? new URLSearchParams(new TextDecoder().decode(await request.arrayBuffer()))
    : new URL(request.url).searchParams;
  const state = params.get("state");
  const [expectedState, challenge, purpose = ""] = readCookie(request, STATE_COOKIE)?.split(".") ?? [];
  const deletion = provider === "apple" ? /^delete-apple:([a-f0-9]{64}):(ios|web)$/.exec(purpose) : null;
  const deletionLocation = (result: "success" | "error") => deletion?.[2] === "ios"
    ? `${APP_REDIRECT}?deleted=${result}`
    : new URL(`/suppression-compte?deleted=${result}`, env.OAUTH_APP_URL || request.url).toString();
  const code = params.get("code");
  const clearCookie = stateCookie(request, provider, "", 0);
  const failure = () => new Response(null, {
    status: 302,
    headers: {
      Location: deletion ? deletionLocation("error") : challenge ? `${APP_REDIRECT}?error=1` : appRedirect(request, env, "error", purpose),
      "Cache-Control": "no-store",
      "Set-Cookie": clearCookie,
    },
  });
  if (!state || !expectedState || state !== expectedState || !code || params.has("error")) {
    return failure();
  }
  try {
    if (deletion) {
      await completeAppleDeletion(request, env, code, deletion[1]!);
      const headers = new Headers({ Location: deletionLocation("success"), "Cache-Control": "no-store" });
      headers.append("Set-Cookie", clearCookie);
      return new Response(null, { status: 302, headers });
    }
    const identity = await getProviderIdentity(request, provider, env, code);
    if (identity.email && !identity.email.includes("@")) throw new HttpError(401, "Le fournisseur n’a pas fourni d’adresse e-mail valide.");
    const { user, created } = await getOrCreateUser(env, provider, identity);
    const headers = new Headers({ "Cache-Control": "no-store" });
    headers.append("Set-Cookie", clearCookie);

    if (challenge) {
      const appCode = createSessionToken();
      await env.DB.batch([
        env.DB.prepare("DELETE FROM oauth_app_codes WHERE expires_at <= unixepoch()"),
        env.DB.prepare(
          `INSERT INTO oauth_app_codes (code_hash, challenge, user_id, is_registration, expires_at)
           VALUES (?1, ?2, ?3, ?4, unixepoch() + ?5)`,
        ).bind(await hashSessionToken(appCode), challenge, user.id, created ? 1 : 0, APP_CODE_TTL),
      ]);
      headers.set("Location", `${APP_REDIRECT}?code=${appCode}`);
    } else {
      const session = await openSession(request, env, user.id, created);
      headers.set("Location", appRedirect(request, env, "success", purpose));
      headers.append("Set-Cookie", session.cookie);
    }
    return new Response(null, { status: 302, headers });
  } catch (error) {
    if (!(error instanceof HttpError)) throw error;
    return failure();
  }
}

async function openSession(request: Request, env: Env, userId: string, created: boolean) {
  const session = await createSession(request, userId);
  await env.DB.batch([
    sessionInsertStatement(env, session),
    loginEventInsertStatement(env, session, created ? "registration" : "login"),
    env.DB.prepare("UPDATE users SET last_request_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?1").bind(userId),
  ]);
  return session;
}

/** L’application échange son code à usage unique contre une session. */
export async function oauthExchange(request: Request, env: Env): Promise<Response> {
  const { code, verifier } = await readJsonObject(request);
  if (typeof code !== "string" || !HEX_64.test(code) || typeof verifier !== "string" || !HEX_64.test(verifier)) {
    throw new HttpError(400, "La demande de connexion est invalide.");
  }

  const entry = await env.DB.prepare(
    `DELETE FROM oauth_app_codes
     WHERE code_hash = ?1 AND challenge = ?2 AND expires_at > unixepoch()
     RETURNING user_id, is_registration`,
  )
    .bind(await hashSessionToken(code), await hashSessionToken(verifier))
    .first<{ user_id: string; is_registration: number }>();
  if (!entry) throw new HttpError(401, "La connexion a expiré. Recommence.");

  const user = await env.DB.prepare(
    `SELECT u.id, u.email, u.role, u.display_name, u.avatar_emoji, u.profile_color,
      u.school_level_id, l.label AS school_level_label
     FROM users u JOIN school_levels l ON l.id = u.school_level_id
     WHERE u.id = ?1`,
  ).bind(entry.user_id).first<UserRow>();
  if (!user) throw new HttpError(401, "Ce compte n’existe plus.");

  const session = await openSession(request, env, user.id, entry.is_registration === 1);
  return json(request, { user: publicUser(user) }, { headers: { "Set-Cookie": session.cookie } });
}
