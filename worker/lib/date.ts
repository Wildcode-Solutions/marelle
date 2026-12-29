export const APP_TIME_ZONE = "Europe/Paris";

export function currentAppDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    timeZone: APP_TIME_ZONE,
    year: "numeric",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));

  return `${values.year}-${values.month}-${values.day}`;
}

/**
 * La série enregistrée n’est remise à 1 qu’à la Marelle suivante : après un jour manqué, il faut
 * l’afficher à 0.
 */
export function liveStreak(
  storedStreak: number,
  lastActivityOn: string | null,
  today = currentAppDate(),
): number {
  if (!lastActivityOn) return 0;
  const yesterday = new Date(`${today}T00:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  return lastActivityOn >= yesterday.toISOString().slice(0, 10) ? storedStreak : 0;
}
