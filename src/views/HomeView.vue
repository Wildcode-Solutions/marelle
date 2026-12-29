<script setup lang="ts">
import { computed, onMounted, ref } from "vue";

import AppIcon from "@/components/AppIcon.vue";
import BrandMark from "@/components/BrandMark.vue";
import MarelleTrack from "@/components/MarelleTrack.vue";
import { api } from "@/services/api";
import { tileStates } from "@/services/marelle";
import { syncWidget } from "@/services/widget";
import type { DailyChallenge, DashboardData, LeagueSummary } from "@/types/domain";

const XP_PER_LEVEL = 100;

const dashboard = ref<DashboardData | null>(null);
const challenge = ref<DailyChallenge | null>(null);
const league = ref<LeagueSummary | null>(null);
const isLoading = ref(true);
const errorMessage = ref("");

const tiles = computed(() => (challenge.value ? tileStates(challenge.value) : []));
const status = computed(() => challenge.value?.participation.status ?? null);
const levelXp = computed(() => (dashboard.value?.user.xp ?? 0) % XP_PER_LEVEL);
const goalPercentage = computed(() => {
  const today = dashboard.value?.today;
  return today?.goalXp ? Math.min(100, Math.round((today.earnedXp / today.goalXp) * 100)) : 0;
});
const streakAdvice = computed(() => {
  if (status.value === "completed") return "C’est gagné pour aujourd’hui, à demain !";
  if (!challenge.value) return "Reviens quand la prochaine Marelle est en ligne.";
  return (dashboard.value?.user.currentStreak ?? 0) > 0
    ? "Termine la Marelle du jour pour la garder."
    : "Termine la Marelle du jour pour la lancer.";
});
const leagueAdvice = computed(() => {
  if (!league.value?.isActive) return "Termine une Marelle pour entrer au classement.";
  if (league.value.zone === "promotion") return "Tu es en zone de promotion, continue !";
  if (league.value.xpToPromotionZone !== null) {
    return `${league.value.xpToPromotionZone} XP avant la zone de promotion.`;
  }
  return `${league.value.weeklyXp} XP gagnés cette semaine.`;
});

function plural(count: number, word: string): string {
  return `${count} ${word}${count > 1 ? "s" : ""}`;
}

async function loadDashboard(): Promise<void> {
  isLoading.value = true;
  errorMessage.value = "";
  try {
    const [dashboardResponse, challengeResponse, leagueResponse] = await Promise.all([
      api.dashboard(),
      api.dailyChallenge.current(),
      // La ligue est secondaire : son absence ne doit pas bloquer l’accueil.
      api.league.me().catch(() => null),
    ]);
    dashboard.value = dashboardResponse;
    challenge.value = challengeResponse.challenge;
    league.value = leagueResponse?.league ?? null;
    syncWidget(dashboardResponse, challengeResponse.challenge);
  } catch {
    errorMessage.value = "Vérifie ta connexion, puis réessaie.";
  } finally {
    isLoading.value = false;
  }
}

onMounted(loadDashboard);
</script>

<template>
  <div v-if="isLoading" class="page stack" aria-live="polite">
    <span class="skeleton" style="height: 52px; width: 60%"></span>
    <span class="skeleton" style="height: 320px"></span>
    <span class="skeleton" style="height: 240px"></span>
    <span class="sr-only">Chargement de l’accueil</span>
  </div>

  <div v-else-if="errorMessage" class="page empty empty--page">
    <AppIcon name="alert" :size="40" />
    <h1>Ton cahier ne s’ouvre pas</h1>
    <p>{{ errorMessage }}</p>
    <div class="empty__actions">
      <button class="btn btn--primary" type="button" @click="loadDashboard">Réessayer</button>
    </div>
  </div>

  <div v-else-if="dashboard" class="page">
    <header class="home-head">
      <BrandMark class="home-head__brand" />
      <h1 class="hand">Bonjour {{ dashboard.user.displayName }}</h1>
      <span class="home-head__streak" :title="`Série de ${plural(dashboard.user.currentStreak, 'jour')}`">
        <AppIcon name="flame" :size="20" />
        <strong>{{ dashboard.user.currentStreak }}</strong>
        <span class="sr-only">jours de série</span>
      </span>
      <RouterLink
        to="/profil"
        class="avatar home-head__avatar"
        :style="{ '--avatar-color': dashboard.user.profileColor }"
        aria-label="Mon profil"
      >{{ dashboard.user.avatarEmoji }}</RouterLink>
    </header>

    <div class="split">
      <section class="hero seyes" aria-labelledby="hero-title">
        <template v-if="challenge">
          <div class="hero__copy">
            <p>Marelle du jour</p>
            <h2 id="hero-title">{{ challenge.title }}</h2>
            <p v-if="status === 'completed'" class="hero__done">
              <AppIcon name="check" :size="20" :stroke="3" />
              Terminée : {{ challenge.participation.score }} sur {{ challenge.participation.totalQuestions }}
            </p>
            <p v-else class="muted">
              {{ challenge.questionCount }} questions, environ {{ challenge.estimatedMinutes }} min
            </p>
          </div>
          <MarelleTrack :tiles="tiles" size="large" />
          <RouterLink
            class="btn hero__action"
            :class="{ 'btn--primary': status !== 'completed' }"
            :to="{ name: 'daily-challenge', query: status === 'available' ? { start: '1' } : {} }"
          >
            {{ status === "completed" ? "Voir mon résultat" : status === "in_progress" ? "Reprendre" : "Commencer" }}
          </RouterLink>
        </template>
        <div v-else class="hero__copy">
          <p>Marelle du jour</p>
          <h2 id="hero-title">Pas de Marelle aujourd’hui</h2>
          <p class="muted">La prochaine apparaîtra ici dès qu’elle sera en ligne.</p>
        </div>
      </section>

      <section class="card report" aria-labelledby="report-title">
        <h2 id="report-title">Où j’en suis</h2>
        <dl>
          <div>
            <dt>Objectif du jour</dt>
            <dd>{{ dashboard.today.earnedXp }} / {{ dashboard.today.goalXp }} XP</dd>
            <dd class="report__more">
              <div class="meter" :class="{ 'meter--done': goalPercentage === 100 }">
                <span :style="{ width: `${goalPercentage}%` }"></span>
              </div>
            </dd>
          </div>
          <div>
            <dt>Niveau {{ dashboard.user.level }}</dt>
            <dd>{{ levelXp }} / {{ XP_PER_LEVEL }} XP</dd>
            <dd class="report__more">
              <div class="meter"><span :style="{ width: `${levelXp}%` }"></span></div>
            </dd>
          </div>
          <div>
            <dt>Série</dt>
            <dd>{{ plural(dashboard.user.currentStreak, "jour") }}</dd>
            <dd class="report__more muted">{{ streakAdvice }}</dd>
          </div>
          <div v-if="league">
            <dt>Ligue {{ league.leagueName }} <span aria-hidden="true">{{ league.leagueIcon }}</span></dt>
            <dd v-if="league.isActive && league.rank">{{ league.rank }}<sup>{{ league.rank === 1 ? "er" : "e" }}</sup> sur {{ league.totalMembers }}</dd>
            <dd class="report__more muted">{{ leagueAdvice }}</dd>
          </div>
        </dl>
        <RouterLink class="link-btn" to="/ligue">Voir le classement</RouterLink>
      </section>
    </div>
  </div>
</template>
