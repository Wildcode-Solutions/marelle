<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";

import AppIcon from "@/components/AppIcon.vue";
import PageHeader from "@/components/PageHeader.vue";
import { api } from "@/services/api";
import type { LeaderboardUser, LeagueHistoryEntry, LeagueLeaderboard, LeagueZone } from "@/types/domain";

const data = ref<LeagueLeaderboard | null>(null);
const loading = ref(true);
const error = ref(false);

const showHistory = ref(false);
const history = ref<LeagueHistoryEntry[]>([]);
const historyLoading = ref(false);

async function reload() {
  loading.value = true;
  error.value = false;
  try {
    const resp = await api.league.leaderboard();
    data.value = resp.leaderboard;
  } catch {
    error.value = true;
  } finally {
    loading.value = false;
  }
}

onMounted(reload);

watch(showHistory, async (val) => {
  if (val && history.value.length === 0) {
    historyLoading.value = true;
    try {
      const resp = await api.league.history();
      history.value = resp.history;
    } finally {
      historyLoading.value = false;
    }
  }
});

const myZone = computed(() => {
  if (!data.value) return null;
  return data.value.users.find((u) => u.isCurrentUser)?.zone ?? null;
});

const zoneTitles: Record<LeagueZone, string> = {
  promotion: "Monte en ligue supérieure",
  stay: "Reste dans la ligue",
  relegation: "Descend d’une ligue",
};

/** Classement découpé par zone, dans l’ordre du haut vers le bas. */
const zones = computed(() => {
  const groups: Array<{ zone: LeagueZone; users: LeaderboardUser[] }> = [];
  for (const user of data.value?.users ?? []) {
    const last = groups.at(-1);
    if (last?.zone === user.zone) last.users.push(user);
    else groups.push({ zone: user.zone, users: [user] });
  }
  return groups;
});

const advice = computed(() => {
  if (!data.value) return "";
  if (myZone.value === "promotion") return "Tu es en zone de promotion, continue sur ta lancée !";
  if (data.value.xpToPromotionZone !== null) {
    return `Il te manque ${data.value.xpToPromotionZone} XP pour atteindre la zone de promotion.`;
  }
  return "";
});

const weekLabel = computed(() => {
  if (!data.value) return "";
  const format = (value: string): string =>
    new Date(value).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
  return `Semaine du ${format(data.value.weekStart)} au ${format(data.value.weekEnd)}`;
});

function resultLabel(result: "promoted" | "stayed" | "relegated"): string {
  switch (result) {
    case "promoted": return "Promu";
    case "relegated": return "Relégué";
    default: return "Maintien";
  }
}

function formatWeek(weekStart: string): string {
  const d = new Date(weekStart);
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}
</script>

<template>
  <div class="page page--narrow">
    <PageHeader
      :title="data ? `Ligue ${data.leagueName}` : 'Ligue'"
      :description="data ? weekLabel : undefined"
    >
      <span v-if="data" class="league-crest" :style="{ '--league-color': data.leagueColor }" aria-hidden="true">
        {{ data.leagueIcon }}
      </span>
    </PageHeader>

    <div v-if="loading" class="stack" aria-live="polite">
      <span v-for="index in 6" :key="index" class="skeleton" style="height: 60px"></span>
      <span class="sr-only">Chargement du classement</span>
    </div>

    <div v-else-if="error" class="card empty">
      <AppIcon name="alert" :size="36" />
      <h2>Le classement ne s’affiche pas</h2>
      <p>Vérifie ta connexion, puis réessaie.</p>
      <div class="empty__actions">
        <button class="btn btn--primary" type="button" @click="reload">Réessayer</button>
      </div>
    </div>

    <div v-else-if="!data" class="card empty">
      <AppIcon name="flag" :size="40" />
      <h2>Tu n’es pas encore au classement</h2>
      <p>Termine une Marelle du jour cette semaine pour affronter les joueurs de ton niveau.</p>
      <div class="empty__actions">
        <RouterLink class="btn btn--primary" to="/marelle-du-jour">Jouer la Marelle du jour</RouterLink>
      </div>
    </div>

    <div v-else class="stack">
      <p v-if="advice" class="notice" :class="{ 'notice--success': myZone === 'promotion' }">{{ advice }}</p>

      <div class="card ranking">
        <section v-for="group in zones" :key="group.zone" :class="`ranking__zone ranking__zone--${group.zone}`">
          <h2 v-if="zones.length > 1 || group.zone !== 'stay'">
            <AppIcon
              v-if="group.zone !== 'stay'"
              :name="group.zone === 'promotion' ? 'up' : 'down'"
              :size="16"
              :stroke="2.5"
            />
            {{ zoneTitles[group.zone] }}
          </h2>
          <ol :start="group.users[0]?.rank">
            <li
              v-for="user in group.users"
              :key="user.userId"
              class="ranking__row"
              :class="{ 'ranking__row--me': user.isCurrentUser }"
            >
              <span class="ranking__rank">{{ user.rank }}</span>
              <span class="avatar" :style="{ '--avatar-color': user.profileColor }" aria-hidden="true">
                {{ user.avatarEmoji }}
              </span>
              <span class="ranking__name">
                {{ user.displayName }}
                <span v-if="user.isCurrentUser" class="pill pill--blue">toi</span>
              </span>
              <span class="ranking__xp"><strong>{{ user.weeklyXp }}</strong> XP</span>
            </li>
          </ol>
        </section>
      </div>

      <section class="card section" aria-labelledby="history-title">
        <div class="section__head" :style="showHistory ? undefined : { marginBottom: 0 }">
          <h2 id="history-title">Semaines passées</h2>
          <button class="link-btn" type="button" :aria-expanded="showHistory" @click="showHistory = !showHistory">
            {{ showHistory ? "Masquer" : "Afficher" }}
          </button>
        </div>
        <template v-if="showHistory">
          <p v-if="historyLoading" class="muted">Chargement…</p>
          <p v-else-if="history.length === 0" class="muted">
            Ta première semaine complète apparaîtra ici lundi.
          </p>
          <ul v-else class="rows">
            <li v-for="entry in history" :key="entry.weekId">
              <span class="rows__icon" aria-hidden="true">{{ entry.leagueIcon }}</span>
              <span class="rows__copy">
                <strong>Ligue {{ entry.leagueName }}</strong>
                <small>{{ formatWeek(entry.weekStart) }}, rang {{ entry.finalRank }}, {{ entry.weeklyXp }} XP</small>
              </span>
              <span
                class="pill"
                :class="{ 'pill--green': entry.result === 'promoted', 'pill--red': entry.result === 'relegated' }"
              >{{ resultLabel(entry.result) }}</span>
            </li>
          </ul>
        </template>
      </section>
    </div>
  </div>
</template>
