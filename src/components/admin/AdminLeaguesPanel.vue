<script setup lang="ts">
import { onMounted, ref } from "vue";

import AppIcon from "@/components/AppIcon.vue";
import { api, errorText } from "@/services/api";
import type { AdminLeagueStats } from "@/types/domain";

const stats = ref<AdminLeagueStats | null>(null);
const isLoading = ref(true);
const errorMessage = ref("");

const numberFormatter = new Intl.NumberFormat("fr-FR");

function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

function formatWeek(start: string, end: string): string {
  const format = (value: string): string =>
    new Date(`${value}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  return `du ${format(start)} au ${format(end)}`;
}

async function loadStats(): Promise<void> {
  isLoading.value = true;
  errorMessage.value = "";
  try {
    stats.value = await api.admin.leagues();
  } catch (error) {
    errorMessage.value = errorText(error);
  } finally {
    isLoading.value = false;
  }
}

onMounted(loadStats);
</script>

<template>
  <section class="stack" aria-labelledby="leagues-title">
    <header class="admin-head">
      <div>
        <h2 id="leagues-title">Ligues</h2>
        <p v-if="stats" class="muted">
          Semaine en cours, {{ formatWeek(stats.currentWeek.weekStart, stats.currentWeek.weekEnd) }}
        </p>
      </div>
      <button class="btn btn--small" type="button" :disabled="isLoading" @click="loadStats">
        <AppIcon name="refresh" :size="18" /> Actualiser
      </button>
    </header>

    <p v-if="errorMessage" class="notice notice--error" role="alert">{{ errorMessage }}</p>
    <template v-if="isLoading">
      <span class="skeleton" style="height: 110px"></span>
      <span class="skeleton" style="height: 320px"></span>
      <span class="sr-only" aria-live="polite">Chargement des ligues</span>
    </template>

    <template v-else-if="stats">
      <dl class="card figures">
        <div><dt>Joueurs actifs</dt><dd>{{ formatNumber(stats.totals.activePlayers) }}</dd></div>
        <div><dt>Groupes</dt><dd>{{ formatNumber(stats.totals.groups) }}</dd></div>
        <div><dt>XP gagnés</dt><dd>{{ formatNumber(stats.totals.weeklyXp) }}</dd></div>
        <div><dt>XP par joueur actif</dt><dd>{{ formatNumber(stats.totals.averageXpPerActivePlayer) }}</dd></div>
      </dl>

      <section class="card section" aria-labelledby="distribution-title">
        <div class="section__head">
          <h3 id="distribution-title">Répartition des {{ formatNumber(stats.totals.players) }} joueurs</h3>
          <span class="muted">Un nouveau compte commence en Fer.</span>
        </div>
        <div class="table-scroll" tabindex="0" role="group" aria-label="Tableau des ligues">
          <table>
            <thead>
              <tr>
                <th scope="col">Ligue</th>
                <th scope="col">Joueurs</th>
                <th scope="col">Actifs</th>
                <th scope="col">Groupes</th>
                <th scope="col">XP</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="league in stats.leagues" :key="league.key">
                <th scope="row"><span aria-hidden="true">{{ league.icon }}</span> {{ league.name }}</th>
                <td>{{ formatNumber(league.players) }}</td>
                <td>{{ formatNumber(league.activePlayers) }}</td>
                <td>{{ formatNumber(league.groups) }}</td>
                <td>{{ formatNumber(league.weeklyXp) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="card section" aria-labelledby="weeks-title">
        <div class="section__head">
          <h3 id="weeks-title">Semaines récentes</h3>
          <span class="muted">
            Au total : {{ formatNumber(stats.outcomes.promoted) }} promotions,
            {{ formatNumber(stats.outcomes.stayed) }} maintiens,
            {{ formatNumber(stats.outcomes.relegated) }} relégations
          </span>
        </div>
        <p v-if="stats.weeks.length === 0" class="muted">Aucune semaine de compétition n’a encore démarré.</p>
        <div v-else class="table-scroll" tabindex="0" role="group" aria-label="Tableau des semaines">
          <table>
            <thead>
              <tr>
                <th scope="col">Semaine</th>
                <th scope="col">Joueurs</th>
                <th scope="col">Groupes</th>
                <th scope="col">XP</th>
                <th scope="col">État</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="week in stats.weeks" :key="week.weekId">
                <th scope="row">{{ formatWeek(week.weekStart, week.weekEnd) }}</th>
                <td>{{ formatNumber(week.totalActivePlayers) }}</td>
                <td>{{ formatNumber(week.totalGroups) }}</td>
                <td>{{ formatNumber(week.totalWeeklyXp) }}</td>
                <td>
                  <span class="pill" :class="{ 'pill--blue': !week.processedAt }">
                    {{ week.processedAt ? "Traitée" : "En cours" }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </section>
</template>
