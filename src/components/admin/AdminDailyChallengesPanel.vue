<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";

import AdminSheet from "@/components/admin/AdminSheet.vue";
import AppIcon from "@/components/AppIcon.vue";
import { api, errorText } from "@/services/api";
import { drawQuestions } from "@/services/draw";
import { showToast } from "@/services/toast";
import type {
  AdminCatalog,
  AdminDailyChallenge,
  AdminDailyQuestion,
  DailyChallengeEffectiveStatus,
  QuestionKind,
} from "@/types/domain";
import { kindLabels, kindOptions, plainPrompt } from "./questionSummary";

const MIN_QUESTIONS = 3;
const MAX_QUESTIONS = 5;
const DAY_MS = 86_400_000;

const emit = defineEmits<{ changed: [] }>();

const challenges = ref<AdminDailyChallenge[]>([]);
const library = ref<AdminDailyQuestion[]>([]);
const catalog = ref<AdminCatalog>({ schoolLevels: [], subjects: [] });
const editingId = ref<string | null>(null);
const selectedIds = ref<string[]>([]);
const showForm = ref(false);
const isLoading = ref(true);
const isSaving = ref(false);
const errorMessage = ref("");
const formNotice = ref("");

const form = reactive({
  publicationDate: "",
  title: "Marelle du jour",
  status: "draft" as "draft" | "published",
});

const filters = reactive({
  search: "",
  subjectId: "",
  schoolLevelId: "",
  kind: "" as "" | QuestionKind,
  difficulty: "",
});

const statusLabels: Record<DailyChallengeEffectiveStatus, string> = {
  draft: "Brouillon",
  scheduled: "Programmée",
  active: "En ligne",
  finished: "Terminée",
};

const statusPills: Record<DailyChallengeEffectiveStatus, string> = {
  draft: "pill--yellow",
  scheduled: "pill--blue",
  active: "pill--green",
  finished: "",
};

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());

/** Les Marelles arrivent de la plus récente à la plus ancienne ; on lit l’agenda à venir dans l’ordre. */
const sections = computed(() => [
  {
    title: "À venir",
    challenges: challenges.value.filter((challenge) => challenge.date >= today).reverse(),
  },
  { title: "Passées", challenges: challenges.value.filter((challenge) => challenge.date < today) },
]);

const filteredQuestions = computed(() => {
  const search = filters.search.trim().toLocaleLowerCase("fr-FR");
  return library.value.filter(
    (question) =>
      (!filters.subjectId || question.subject.id === filters.subjectId) &&
      (!filters.schoolLevelId || question.schoolLevel.id === filters.schoolLevelId) &&
      (!filters.kind || question.kind === filters.kind) &&
      (!filters.difficulty || question.difficulty === Number(filters.difficulty)) &&
      (!search || question.prompt.toLocaleLowerCase("fr-FR").includes(search)),
  );
});
const isFiltered = computed(() => filteredQuestions.value.length < library.value.length);

const selectedQuestions = computed(() =>
  selectedIds.value
    .map((id) => library.value.find((question) => question.id === id))
    .filter((question): question is AdminDailyQuestion => Boolean(question)),
);

/** Dernière utilisation de chaque question, sans compter la Marelle en cours de modification. */
const lastUsed = computed(() => {
  const dates = new Map<string, string>();
  for (const challenge of challenges.value) {
    if (challenge.id === editingId.value) continue;
    for (const { id } of challenge.questions) {
      if ((dates.get(id) ?? "") < challenge.date) dates.set(id, challenge.date);
    }
  }
  return dates;
});

function formatDate(value: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("fr-FR", { ...options, timeZone: "UTC" }).format(
    new Date(`${value}T00:00:00Z`),
  );
}

function longDate(value: string): string {
  return formatDate(value, { weekday: "long", day: "numeric", month: "long" });
}

function firstFreeDate(): string {
  const taken = new Set(challenges.value.map((challenge) => challenge.date));
  let time = Date.parse(`${today}T00:00:00Z`);
  while (taken.has(new Date(time).toISOString().slice(0, 10))) time += DAY_MS;
  return new Date(time).toISOString().slice(0, 10);
}

function questionIdsInOrder(challenge: AdminDailyChallenge): string[] {
  return [...challenge.questions]
    .sort((left, right) => left.position - right.position)
    .map((question) => question.id);
}

async function load(): Promise<void> {
  errorMessage.value = "";
  try {
    const [challengeResponse, libraryResponse, catalogResponse] = await Promise.all([
      api.admin.dailyChallenges(),
      api.admin.dailyQuestionLibrary(),
      api.admin.catalog(),
    ]);
    challenges.value = challengeResponse.challenges;
    library.value = libraryResponse.questions;
    catalog.value = catalogResponse;
  } catch (error) {
    errorMessage.value = errorText(error);
  } finally {
    isLoading.value = false;
  }
}

function openForm(challenge: AdminDailyChallenge | null): void {
  errorMessage.value = "";
  formNotice.value = "";
  editingId.value = challenge?.id ?? null;
  form.publicationDate = challenge?.date ?? firstFreeDate();
  form.title = challenge?.title ?? "Marelle du jour";
  form.status = challenge?.status ?? "draft";

  const available = new Set(library.value.map((question) => question.id));
  const ids = challenge ? questionIdsInOrder(challenge) : [];
  selectedIds.value = ids.filter((id) => available.has(id));
  const missing = ids.length - selectedIds.value.length;
  if (missing > 0) {
    formNotice.value =
      missing > 1
        ? `${missing} questions de cette Marelle ne sont plus publiées. Remplace-les avant d’enregistrer.`
        : "Une question de cette Marelle n’est plus publiée. Remplace-la avant d’enregistrer.";
  }
  showForm.value = true;
}

function draw(): void {
  selectedIds.value = drawQuestions(filteredQuestions.value, {
    count: MAX_QUESTIONS,
    lastUsed: lastUsed.value,
    previous: new Set(selectedIds.value),
  }).map((question) => question.id);
  formNotice.value =
    selectedIds.value.length < MIN_QUESTIONS
      ? "Ces filtres laissent trop peu de questions : il en faut au moins trois."
      : "";
}

function toggleQuestion(questionId: string): void {
  if (selectedIds.value.includes(questionId)) {
    selectedIds.value = selectedIds.value.filter((id) => id !== questionId);
  } else if (selectedIds.value.length < MAX_QUESTIONS) {
    selectedIds.value.push(questionId);
  }
}

function moveQuestion(index: number, direction: -1 | 1): void {
  const reordered = [...selectedIds.value];
  const target = index + direction;
  [reordered[index], reordered[target]] = [reordered[target]!, reordered[index]!];
  selectedIds.value = reordered;
}

async function save(): Promise<void> {
  if (isSaving.value || selectedIds.value.length < MIN_QUESTIONS) return;
  isSaving.value = true;
  errorMessage.value = "";
  const input = { ...form, questionIds: selectedIds.value };
  try {
    const { challenge } = editingId.value
      ? await api.admin.updateDailyChallenge(editingId.value, input)
      : await api.admin.createDailyChallenge(input);
    showForm.value = false;
    showToast(`Marelle du ${longDate(challenge.date)} enregistrée.`);
    emit("changed");
    await load();
  } catch (error) {
    errorMessage.value = errorText(error);
  } finally {
    isSaving.value = false;
  }
}

async function togglePublication(challenge: AdminDailyChallenge): Promise<void> {
  const status = challenge.status === "published" ? "draft" : "published";
  try {
    await api.admin.updateDailyChallenge(challenge.id, {
      publicationDate: challenge.date,
      title: challenge.title,
      status,
      questionIds: questionIdsInOrder(challenge),
    });
    await load();
    showToast(status === "published" ? "Marelle publiée." : "Marelle repassée en brouillon.");
    emit("changed");
  } catch (error) {
    errorMessage.value = errorText(error);
  }
}

async function deleteChallenge(challenge: AdminDailyChallenge): Promise<void> {
  if (!window.confirm(`Supprimer la Marelle du ${longDate(challenge.date)} ?`)) return;
  try {
    await api.admin.deleteDailyChallenge(challenge.id);
    await load();
    showToast("Marelle supprimée.");
    emit("changed");
  } catch (error) {
    errorMessage.value = errorText(error);
  }
}

onMounted(load);
</script>

<template>
  <section class="stack" aria-labelledby="daily-title">
    <header class="admin-head">
      <div>
        <h2 id="daily-title">Marelles du jour</h2>
        <p class="muted">Trois à cinq questions, les mêmes pour tous les élèves.</p>
      </div>
      <button class="btn btn--small btn--primary" type="button" :disabled="isLoading" @click="openForm(null)">
        <AppIcon name="plus" :size="18" :stroke="2.5" /> Nouvelle Marelle
      </button>
    </header>

    <p v-if="errorMessage && !showForm" class="notice notice--error" role="alert">{{ errorMessage }}</p>
    <template v-if="isLoading">
      <span v-for="index in 3" :key="index" class="skeleton" style="height: 110px"></span>
      <span class="sr-only" aria-live="polite">Chargement des Marelles</span>
    </template>

    <template v-for="section in sections" v-else :key="section.title">
      <h3 v-if="section.challenges.length">{{ section.title }}</h3>
      <p v-else-if="section.title === 'À venir'" class="notice notice--warning">
        Aucune Marelle n’est prévue à partir d’aujourd’hui. Les élèves n’ont rien à jouer.
      </p>
      <article v-for="challenge in section.challenges" :key="challenge.id" class="card agenda">
        <p class="agenda__date">
          <span>{{ formatDate(challenge.date, { weekday: "short" }) }}</span>
          <strong>{{ formatDate(challenge.date, { day: "numeric" }) }}</strong>
          <span>{{ formatDate(challenge.date, { month: "short" }) }}</span>
        </p>
        <div class="agenda__copy">
          <h4>{{ challenge.title }}</h4>
          <p>
            <span class="pill" :class="statusPills[challenge.effectiveStatus]">
              {{ statusLabels[challenge.effectiveStatus] }}
            </span>
            {{ challenge.participantCount }} participant{{ challenge.participantCount > 1 ? "s" : "" }}
          </p>
          <details>
            <summary>{{ challenge.questionCount }} questions</summary>
            <ol>
              <li v-for="question in challenge.questions" :key="question.id">
                <span :title="question.subject.name">{{ question.subject.icon }}</span>
                {{ plainPrompt(question.prompt) }}
              </li>
            </ol>
          </details>
        </div>
        <div v-if="challenge.participantCount === 0" class="agenda__actions">
          <button class="btn btn--small" type="button" @click="openForm(challenge)">Modifier</button>
          <button class="btn btn--small" type="button" @click="togglePublication(challenge)">
            {{ challenge.status === "published" ? "Dépublier" : "Publier" }}
          </button>
          <button
            class="icon-btn"
            type="button"
            :aria-label="`Supprimer la Marelle du ${longDate(challenge.date)}`"
            @click="deleteChallenge(challenge)"
          ><AppIcon name="trash" :size="20" /></button>
        </div>
      </article>
    </template>

    <AdminSheet
      v-if="showForm"
      :title="editingId ? 'Modifier la Marelle' : 'Nouvelle Marelle'"
      :subtitle="form.publicationDate ? longDate(form.publicationDate) : undefined"
      wide
      @close="showForm = false"
      @submit="save"
    >
      <label class="field">
        <span>Titre</span>
        <input v-model="form.title" required minlength="3" maxlength="120" />
      </label>
      <div class="form-grid form-grid--dates">
        <label class="field">
          <span>Date</span>
          <input v-model="form.publicationDate" type="date" required />
        </label>
        <label class="field">
          <span>Statut</span>
          <select v-model="form.status">
            <option value="draft">Brouillon</option>
            <option value="published">Publiée</option>
          </select>
        </label>
      </div>

      <section class="draw" aria-labelledby="selected-title">
        <div class="section__head">
          <h3 id="selected-title">Questions choisies ({{ selectedQuestions.length }} sur {{ MAX_QUESTIONS }})</h3>
          <button
            class="btn btn--small"
            :class="{ 'btn--primary': selectedQuestions.length === 0 }"
            type="button"
            :disabled="filteredQuestions.length === 0"
            @click="draw"
          >
            <AppIcon name="dice" :size="20" />
            {{ selectedQuestions.length ? "Relancer le tirage" : "Tirer au sort" }}
          </button>
        </div>
        <p v-if="formNotice" class="notice notice--warning" role="status">{{ formNotice }}</p>
        <p v-if="selectedQuestions.length === 0" class="help">
          Le tirage pioche cinq questions parmi les {{ filteredQuestions.length }}
          {{ isFiltered ? "retenues par tes filtres" : "publiées" }}, varie les matières et les
          exercices, et évite celles qui ont déjà servi. Tu peux aussi les choisir une par une plus bas.
        </p>
        <ol v-else class="draw__list">
          <li v-for="(question, index) in selectedQuestions" :key="question.id">
            <span class="draw__rank">{{ index + 1 }}</span>
            <span class="rows__copy">
              <strong>{{ plainPrompt(question.prompt) }}</strong>
              <small>
                {{ question.subject.name }}, {{ question.schoolLevel.label }}, {{ kindLabels[question.kind] }}
                <span v-if="lastUsed.has(question.id)" class="pill pill--yellow">
                  déjà jouée le {{ formatDate(lastUsed.get(question.id)!, { day: "numeric", month: "short" }) }}
                </span>
              </small>
            </span>
            <span class="draw__actions">
              <button
                class="icon-btn icon-btn--small"
                type="button"
                :disabled="index === 0"
                :aria-label="`Monter la question ${index + 1}`"
                @click="moveQuestion(index, -1)"
              ><AppIcon name="up" :size="18" /></button>
              <button
                class="icon-btn icon-btn--small"
                type="button"
                :disabled="index === selectedQuestions.length - 1"
                :aria-label="`Descendre la question ${index + 1}`"
                @click="moveQuestion(index, 1)"
              ><AppIcon name="down" :size="18" /></button>
              <button
                class="icon-btn icon-btn--small"
                type="button"
                :aria-label="`Enlever la question ${index + 1}`"
                @click="toggleQuestion(question.id)"
              ><AppIcon name="close" :size="18" /></button>
            </span>
          </li>
        </ol>
      </section>

      <section class="stack" aria-labelledby="library-title">
        <h3 id="library-title">Questions publiées ({{ filteredQuestions.length }})</h3>
        <div class="library-filters">
          <label class="field library-filters__search">
            <span>Rechercher</span>
            <input v-model="filters.search" type="search" />
          </label>
          <label class="field">
            <span>Matière</span>
            <select v-model="filters.subjectId">
              <option value="">Toutes</option>
              <option v-for="subject in catalog.subjects" :key="subject.id" :value="subject.id">{{ subject.name }}</option>
            </select>
          </label>
          <label class="field">
            <span>Niveau</span>
            <select v-model="filters.schoolLevelId">
              <option value="">Tous</option>
              <option v-for="level in catalog.schoolLevels" :key="level.id" :value="level.id">{{ level.label }}</option>
            </select>
          </label>
          <label class="field">
            <span>Exercice</span>
            <select v-model="filters.kind">
              <option value="">Tous</option>
              <option v-for="[value, label] in kindOptions" :key="value" :value="value">{{ label }}</option>
            </select>
          </label>
          <label class="field">
            <span>Difficulté</span>
            <select v-model="filters.difficulty">
              <option value="">Toutes</option>
              <option v-for="value in 5" :key="value" :value="String(value)">{{ value }} sur 5</option>
            </select>
          </label>
        </div>
        <p v-if="filteredQuestions.length === 0" class="notice">Aucune question publiée ne correspond.</p>
        <ul v-else class="library">
          <li v-for="question in filteredQuestions" :key="question.id">
            <label :class="{ 'is-selected': selectedIds.includes(question.id) }">
              <input
                type="checkbox"
                :checked="selectedIds.includes(question.id)"
                :disabled="selectedIds.length >= MAX_QUESTIONS && !selectedIds.includes(question.id)"
                @change="toggleQuestion(question.id)"
              />
              <span class="rows__copy">
                <strong>{{ plainPrompt(question.prompt) }}</strong>
                <small>
                  {{ question.subject.name }}, {{ question.schoolLevel.label }},
                  {{ kindLabels[question.kind] }}, difficulté {{ question.difficulty }}
                </small>
              </span>
            </label>
          </li>
        </ul>
      </section>

      <p v-if="errorMessage" class="notice notice--error" role="alert">{{ errorMessage }}</p>

      <template #actions>
        <button class="btn" type="button" @click="showForm = false">Annuler</button>
        <button
          class="btn btn--primary"
          type="submit"
          :disabled="isSaving || selectedQuestions.length < MIN_QUESTIONS"
        >
          {{ isSaving ? "Enregistrement…" : "Enregistrer" }}
        </button>
      </template>
    </AdminSheet>
  </section>
</template>
