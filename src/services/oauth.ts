import { Capacitor, registerPlugin } from "@capacitor/core";

import { API_BASE_URL } from "@/services/api";

export type OAuthProvider = "google" | "apple";

interface MarelleAuthPlugin {
  /** Sans `url` en retour, la personne a fermé la fenêtre. */
  open(options: { url: string }): Promise<{ url?: string }>;
}

// Le plugin natif est déclaré dans ios/App/App/MainViewController.swift.
const plugin = registerPlugin<MarelleAuthPlugin>("MarelleAuth");

/** Sur iOS, partir sur la page du fournisseur ouvrirait Safari, sans retour vers l’application. */
export const usesInAppOAuth = Capacitor.getPlatform() === "ios";

export async function confirmAppleDeletionInApp(url: string): Promise<boolean> {
  const destination = new URL(url);
  destination.searchParams.set("app", "ios");
  const result = await plugin.open({ url: destination.toString() });
  if (!result.url) return false;
  if (new URL(result.url).searchParams.get("deleted") !== "success") {
    throw new Error("Apple n’a pas confirmé la suppression.");
  }
  return true;
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Renvoie de quoi ouvrir la session, ou null si la connexion a été abandonnée. */
export async function authorizeInApp(
  provider: OAuthProvider,
): Promise<{ code: string; verifier: string } | null> {
  const verifier = toHex(crypto.getRandomValues(new Uint8Array(32)).buffer);
  const challenge = toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const { url } = await plugin.open({
    url: `${API_BASE_URL}/api/auth/oauth/${provider}?app_challenge=${challenge}`,
  });
  if (!url) return null;

  const code = new URL(url).searchParams.get("code");
  if (!code) throw new Error("La connexion a été refusée.");
  return { code, verifier };
}
