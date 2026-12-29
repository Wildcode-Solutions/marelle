import { Capacitor, registerPlugin } from "@capacitor/core";

import type { DailyChallenge, DashboardData } from "@/types/domain";

interface MarelleWidgetPlugin {
  update(options: { streak: number; lastActivityOn: string }): Promise<void>;
  clear(): Promise<void>;
}

// Le plugin natif est déclaré dans ios/App/App/MainViewController.swift.
const plugin = registerPlugin<MarelleWidgetPlugin>("MarelleWidget");
const supportsWidget = Capacitor.getPlatform() === "ios";

function yesterday(): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function send(streak: number, lastActivityOn: string): void {
  if (!supportsWidget) return;
  // Le widget est secondaire : son échec ne doit jamais gêner l’application.
  void plugin.update({ streak, lastActivityOn })
    .catch((error: unknown) => console.error("Impossible de mettre à jour le widget.", error));
}

/** Après la fin d’une Marelle. */
export function markWidgetDone(challenge: DailyChallenge): void {
  const { status, currentStreak } = challenge.participation;
  if (status === "completed") send(currentStreak ?? 0, challenge.date);
}

export function syncWidget(dashboard: DashboardData, challenge: DailyChallenge | null): void {
  if (challenge?.participation.status === "completed") {
    send(dashboard.user.currentStreak, challenge.date);
    return;
  }
  // Un serveur pas encore à jour n’envoie pas la date : une série en cours date alors d’hier.
  const { currentStreak, lastActivityOn } = dashboard.user;
  send(currentStreak, lastActivityOn ?? (currentStreak > 0 ? yesterday() : ""));
}

export function clearWidget(): void {
  if (!supportsWidget) return;
  void plugin.clear()
    .catch((error: unknown) => console.error("Impossible de vider le widget.", error));
}
