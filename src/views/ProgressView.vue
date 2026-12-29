<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";

import AppIcon from "@/components/AppIcon.vue";
import PageHeader from "@/components/PageHeader.vue";
import { api, ApiError } from "@/services/api";
import type { ProgressionDay, ProgressionResponse } from "@/types/domain";

type Period = 7 | 30;
type ChartMetric = "xp" | "accuracy" | "questions";

const route = useRoute();
const progression = ref<ProgressionResponse | null>(null);
const isLoading = ref(true);
const loadError = ref("");
const period = ref<Period>(7);
const chartMetric = ref<ChartMetric>("xp");

const weekDayInitials = ["L", "M", "M", "J", "V", "S", "D"];

const shortDateFormatter = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
});
const longDateFormatter = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
});
const timestampFormatter = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

function dateFromIso(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year ?? 0, (month ?? 1) - 1, day ?? 1);
}

function timestampFromDatabase(value: string): Date {
  if (value.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(value)) return new Date(value);
  return new Date(`${value.replace(" ", "T")}Z`);
}

function formatShortDate(value: string): string {
  return shortDateFormatter.format(dateFromIso(value));
}

function formatLongDate(value: string): string {
  return longDateFormatter.format(dateFromIso(value));
}

function formatTimestamp(value: string): string {
  return timestampFormatter.format(timestampFromDatabase(value));
}

function formatDuration(seconds: number | null): string {
  if (seconds === null) return "Durée non enregistrée";
  if (seconds < 60) return "Moins d’une minute";
  return `${Math.round(seconds / 60)} min`;
}

function historyMonth(value: string): string {
  return shortDateFormatter.format(dateFromIso(value)).replace(/^\d+\s*/, "");
}

function totalFor(
  days: ProgressionDay[],
  key: "earnedXp" | "answeredQuestions" | "correctAnswers",
): number {
  return days.reduce((sum, day) => sum + day[key], 0);
}

function metricValue(day: ProgressionDay): number {
  if (chartMetric.value === "xp") return day.earnedXp;
  if (chartMetric.value === "questions") return day.answeredQuestions;
  return day.answeredQuestions === 0
    ? 0
    : Math.round((day.correctAnswers * 100) / day.answeredQuestions);
}

const selectedDays = computed(() => progression.value?.activity.slice(-period.value) ?? []);
const previousDays = computed(() => {
  const activity = progression.value?.activity ?? [];
  return activity.slice(-(period.value * 2), -period.value);
});
const calendarDays = computed(() => progression.value?.activity.slice(-30) ?? []);

const summary = computed(() => {
  const answered = totalFor(selectedDays.value, "answeredQuestions");
  const correct = totalFor(selectedDays.value, "correctAnswers");
  return {
    xp: totalFor(selectedDays.value, "earnedXp"),
    answered,
    accuracy: answered === 0 ? 0 : Math.round((correct * 100) / answered),
  };
});

const metrics = computed<Array<{ value: ChartMetric; label: string; total: string }>>(() => [
  { value: "xp", label: "XP gagnés", total: String(summary.value.xp) },
  { value: "accuracy", label: "de réussite", total: `${summary.value.accuracy}\u00a0%` },
  { value: "questions", label: "questions", total: String(summary.value.answered) },
]);

const xpDifference = computed(
  () => summary.value.xp - totalFor(previousDays.value, "earnedXp"),
);

/** Haut de l’axe : la première graduation ronde au-dessus du meilleur jour. */
const chartMaximum = computed(() => {
  if (chartMetric.value === "accuracy") return 100;
  const best = Math.max(...selectedDays.value.map(metricValue), 0);
  const step = [4, 10, 20, 40, 60, 100, 200, 400].find((candidate) => candidate >= best);
  return step ?? Math.ceil(best / 100) * 100;
});

const chartUnit = computed(() => {
  if (chartMetric.value === "accuracy") return " %";
  if (chartMetric.value === "questions") return " questions";
  return " XP";
});

const chartBars = computed(() =>
  selectedDays.value.map((day) => {
    const value = metricValue(day);
    return {
      date: day.date,
      height: `${(value / chartMaximum.value) * 100}%`,
      label: `${formatLongDate(day.date)} : ${value}${chartUnit.value}`,
      value,
    };
  }),
);

const chartLabels = computed(() => {
  const days = selectedDays.value;
  if (period.value === 7) {
    return days.map((day) => weekDayInitials[(dateFromIso(day.date).getDay() + 6) % 7]!);
  }
  return [0, Math.floor((days.length - 1) / 2), days.length - 1].map((index) =>
    formatShortDate(days[index]?.date ?? ""),
  );
});

const selectedBarIndex = ref<number | null>(null);
const selectedBar = computed(() =>
  selectedBarIndex.value === null ? null : (chartBars.value[selectedBarIndex.value] ?? null),
);
watch([period, chartMetric], () => {
  selectedBarIndex.value = null;
});

function moveSelection(offset: -1 | 1): void {
  const last = chartBars.value.length - 1;
  const current = selectedBarIndex.value ?? (offset === 1 ? -1 : last + 1);
  selectedBarIndex.value = Math.min(last, Math.max(0, current + offset));
}

const calendarCells = computed<Array<ProgressionDay | null>>(() => {
  const days = calendarDays.value;
  if (days.length === 0) return [];
  const firstDay = dateFromIso(days[0]?.date ?? "").getDay();
  const mondayOffset = (firstDay + 6) % 7;
  return [...Array.from({ length: mondayOffset }, () => null), ...days];
});

const activeDayCount = computed(() => calendarDays.value.filter((day) => day.earnedXp > 0).length);

function activityLevel(day: ProgressionDay): number {
  if (day.goalReached) return 4;
  if (day.earnedXp >= 15) return 3;
  if (day.earnedXp >= 5) return 2;
  if (day.earnedXp > 0) return 1;
  return 0;
}

function activityLabel(day: ProgressionDay): string {
  if (day.earnedXp === 0) return `${formatLongDate(day.date)} : aucune activité`;
  return `${formatLongDate(day.date)} : ${day.earnedXp} XP et ${day.answeredQuestions} questions`;
}

async function loadProgression(): Promise<void> {
  loadError.value = "";
  isLoading.value = true;
  try {
    progression.value = await api.progression();
    if (route.hash === "#erreurs") {
      void nextTick(() => document.getElementById("erreurs")?.scrollIntoView());
    }
  } catch (error) {
    loadError.value = error instanceof ApiError
      ? error.message
      : "Impossible de charger ton carnet de progrès pour le moment.";
  } finally {
    isLoading.value = false;
  }
}

onMounted(loadProgression);
</script>

<template>
  <div class="page">
    <PageHeader title="Mes progrès" />

    <div v-if="isLoading" class="split split--even" aria-live="polite">
      <span class="skeleton" style="height: 380px"></span>
      <span class="skeleton" style="height: 380px"></span>
      <span class="sr-only">Chargement de la progression</span>
    </div>

    <section v-else-if="loadError" class="card empty" role="alert">
      <AppIcon name="alert" :size="36" />
      <h2>Tes progrès ne s’affichent pas</h2>
      <p>{{ loadError }}</p>
      <div class="empty__actions">
        <button class="btn btn--primary" type="button" @click="loadProgression">Réessayer</button>
      </div>
    </section>

    <div v-else-if="progression" class="stack">
      <div class="split">
        <section class="card section" aria-labelledby="chart-title">
          <div class="section__head">
            <h2 id="chart-title">Jour après jour</h2>
            <div class="segmented" role="group" aria-label="Période affichée">
              <button
                v-for="days in ([7, 30] as Period[])"
                :key="days"
                type="button"
                :aria-pressed="period === days"
                @click="period = days"
              >{{ days }} jours</button>
            </div>
          </div>

          <div class="metrics" role="group" aria-label="Valeur affichée dans le graphique">
            <button
              v-for="metric in metrics"
              :key="metric.value"
              type="button"
              :aria-pressed="chartMetric === metric.value"
              @click="chartMetric = metric.value"
            >
              <strong>{{ metric.total }}</strong>
              <span>{{ metric.label }}</span>
            </button>
          </div>

          <div
            class="bars"
            tabindex="0"
            role="group"
            aria-label="Graphique par jour. Utilise les flèches pour lire chaque jour."
            @keydown.left.prevent="moveSelection(-1)"
            @keydown.right.prevent="moveSelection(1)"
            @pointerleave="selectedBarIndex = null"
          >
            <p class="bars__readout" aria-live="polite">
              <template v-if="selectedBar">{{ selectedBar.label }}</template>
              <span v-else class="muted">Touche une barre pour voir le détail du jour.</span>
            </p>
            <div class="bars__plot">
              <div class="bars__axis" aria-hidden="true">
                <span>{{ chartMaximum }}</span>
                <span>{{ chartMaximum / 2 }}</span>
                <span>0</span>
              </div>
              <div class="bars__columns" aria-hidden="true">
                <span
                  v-for="(bar, index) in chartBars"
                  :key="bar.date"
                  class="bars__slot"
                  :class="{ 'is-selected': selectedBarIndex === index }"
                  @pointerenter="selectedBarIndex = index"
                  @click="selectedBarIndex = index"
                ><i :style="{ height: bar.height }"></i></span>
              </div>
            </div>
            <div class="bars__labels" :class="{ 'bars__labels--days': period === 7 }" aria-hidden="true">
              <span v-for="(label, index) in chartLabels" :key="index">{{ label }}</span>
            </div>
          </div>

          <p class="progress-delta">
            <strong>{{ xpDifference >= 0 ? "+" : "−" }}{{ Math.abs(xpDifference) }} XP</strong>
            par rapport aux {{ period }} jours précédents
          </p>
        </section>

        <section class="card section" aria-labelledby="activity-title">
          <div class="section__head">
            <h2 id="activity-title">Mes 30 derniers jours</h2>
          </div>
          <p class="progress-active">
            <strong>{{ activeDayCount }}</strong> jour{{ activeDayCount > 1 ? "s" : "" }} de révision
          </p>
          <div class="calendar" role="list" aria-label="Activité des 30 derniers jours">
            <span
              v-for="(dayName, index) in weekDayInitials"
              :key="`${dayName}-${index}`"
              class="calendar__name"
              aria-hidden="true"
            >{{ dayName }}</span>
            <template v-for="(day, index) in calendarCells" :key="day?.date ?? `blank-${index}`">
              <span v-if="!day" aria-hidden="true"></span>
              <span
                v-else
                class="calendar__day"
                :class="[
                  `calendar__day--${activityLevel(day)}`,
                  { 'calendar__day--today': day.date === progression.today },
                ]"
                role="listitem"
                :aria-label="activityLabel(day)"
                :title="activityLabel(day)"
              >{{ dateFromIso(day.date).getDate() }}</span>
            </template>
          </div>
          <div class="calendar-legend" aria-hidden="true">
            Repos
            <i v-for="level in [0, 1, 2, 3, 4]" :key="level" :class="`calendar__day--${level}`"></i>
            Objectif atteint
          </div>
        </section>
      </div>

      <div class="split split--even">
        <section id="erreurs" class="card section" aria-labelledby="mistakes-title">
          <div class="section__head">
            <h2 id="mistakes-title">Mes erreurs à revoir</h2>
            <span v-if="progression.mistakes.length" class="pill pill--red">{{ progression.mistakes.length }}</span>
          </div>
          <div v-if="progression.review?.due" class="section">
            <RouterLink class="btn btn--primary btn--block" :to="{ name: 'review' }">
              M’entraîner ({{ progression.review.due }})
            </RouterLink>
          </div>
          <p v-else-if="progression.review?.waiting" class="muted">
            L’entraînement s’ouvrira le lendemain de tes erreurs.
          </p>
          <ul v-if="progression.mistakes.length" class="mistakes">
            <li v-for="mistake in progression.mistakes" :key="mistake.questionId">
              <p class="mistakes__subject">
                <span aria-hidden="true">{{ mistake.subject.icon }}</span> {{ mistake.subject.name }}
                <span v-if="mistake.chapterTitle" class="mistakes__theme" title="Visible des admins uniquement">
                  <AppIcon name="shield" :size="14" /> {{ mistake.chapterTitle }}
                </span>
              </p>
              <h3>{{ mistake.prompt.replace(/\{\{\d+\}\}/g, "……") }}</h3>
              <details>
                <summary>Voir la correction</summary>
                <p v-if="mistake.correctAnswer" class="mistakes__answer">{{ mistake.correctAnswer }}</p>
                <p v-if="mistake.explanation">{{ mistake.explanation }}</p>
                <p class="muted">
                  {{ mistake.correctAnswers }} réussite{{ mistake.correctAnswers > 1 ? "s" : "" }} sur
                  {{ mistake.attempts }} essai{{ mistake.attempts > 1 ? "s" : "" }}, dernier le
                  {{ formatTimestamp(mistake.lastAnsweredAt) }}
                </p>
              </details>
            </li>
          </ul>
          <div v-else class="empty">
            <AppIcon name="check" :size="36" />
            <h3>Rien à revoir</h3>
            <p>Les questions ratées s’afficheront ici avec leur correction.</p>
          </div>
        </section>

        <section class="card section" aria-labelledby="history-title">
          <div class="section__head">
            <h2 id="history-title">Mes dernières Marelles</h2>
          </div>
          <ol v-if="progression.history.length" class="rows">
            <li v-for="attempt in progression.history" :key="attempt.id">
              <span class="rows__date">
                <strong>{{ dateFromIso(attempt.date).getDate() }}</strong>
                {{ historyMonth(attempt.date) }}
              </span>
              <span class="rows__copy">
                <strong>{{ attempt.title }}</strong>
                <small>{{ formatDuration(attempt.durationSeconds) }}</small>
              </span>
              <span class="rows__score">{{ attempt.score }}<small>/{{ attempt.totalQuestions }}</small></span>
            </li>
          </ol>
          <div v-else class="empty">
            <AppIcon name="marelle" :size="36" />
            <h3>Ta première Marelle t’attend</h3>
            <p>Ton score s’affichera ici dès que tu l’auras terminée.</p>
            <div class="empty__actions">
              <RouterLink class="btn btn--primary" :to="{ name: 'daily-challenge' }">Jouer</RouterLink>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>
