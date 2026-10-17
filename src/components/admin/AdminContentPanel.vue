<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";

import AdminAiQuestionsSheet from "@/components/admin/AdminAiQuestionsSheet.vue";
import {
  answerSummary,
  isChoiceKind,
  isStructuredKind,
  kindLabels,
} from "@/components/admin/questionSummary";
import { api, ApiError } from "@/services/api";
import type {
  AdminAnswerChoice,
  AdminCatalog,
  AdminQuestion,
  AdminQuestionInput,
  AdminQuestionItem,
  AdminTheme,
  AdminThemeInput,
  QuestionKind,
  QuestionStatus,
} from "@/types/domain";

type StatusFilter = "all" | QuestionStatus;

const route = useRoute();
const router = useRouter();

const catalog = ref<AdminCatalog>({ schoolLevels: [], subjects: [] });
const themes = ref<AdminTheme[]>([]);
const questions = ref<AdminQuestion[]>([]);
const editingThemeId = ref<string | null>(null);
const editingQuestionId = ref<string | null>(null);
const showThemeForm = ref(false);
const showQuestionForm = ref(false);
const showAiSheet = ref(false);
const isLoading = ref(true);
const isLoadingQuestions = ref(false);
const isSaving = ref(false);
const errorMessage = ref("");
const successMessage = ref("");
const questionColumn = ref<HTMLElement | null>(null);

const themeSearch = ref("");
const subjectFilter = ref("");
const levelFilter = ref("");
const statusFilter = ref<StatusFilter>("all");

let successTimer: ReturnType<typeof setTimeout> | undefined;
let themeFormSnapshot = "";
let questionFormSnapshot = "";
let themeListScroll = 0;

const themeForm = reactive<AdminThemeInput>({
  title: "",
  summary: "",
  subjectId: "",
  schoolLevelId: "",
  position: 0,
  isActive: true,
});

const questionForm = reactive<Omit<AdminQuestionInput, "choices" | "items">>({
  themeId: "",
  kind: "multiple_choice",
  prompt: "",
  explanation: "",
  expectedAnswer: "",
  acceptedAnswers: [],
  numericTolerance: null,
  answerUnit: "",
  difficulty: 1,
  xpReward: 10,
  status: "draft",
});
const choices = ref<AdminAnswerChoice[]>([]);
const items = ref<AdminQuestionItem[]>([]);

const questionKindOptions = Object.entries(kindLabels) as [QuestionKind, string][];

const statusLabels: Record<QuestionStatus, string> = {
  draft: "Brouillon",
  published: "Publiée",
  archived: "Archivée",
};

const statusFilterLabels: Record<QuestionStatus, string> = {
  published: "Publiées",
  draft: "Brouillons",
  archived: "Archivées",
};

const statusOptions = Object.entries(statusLabels) as [QuestionStatus, string][];

const selectedThemeId = computed(() =>
  typeof route.query.theme === "string" ? route.query.theme : null,
);

const selectedTheme = computed(
  () => themes.value.find((theme) => theme.id === selectedThemeId.value) ?? null,
);

function normalized(value: string): string {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("fr");
}

const subjectFilters = computed(() =>
  catalog.value.subjects
    .map((subject) => ({
      ...subject,
      themeCount: themes.value.filter((theme) => theme.subject.id === subject.id).length,
    }))
    .filter((subject) => subject.themeCount > 0),
);

const levelOptions = computed(() =>
  catalog.value.schoolLevels.filter((level) =>
    themes.value.some((theme) => theme.schoolLevel.id === level.id),
  ),
);

const filteredThemes = computed(() => {
  const search = normalized(themeSearch.value.trim());
  return themes.value.filter(
    (theme) =>
      (!subjectFilter.value || theme.subject.id === subjectFilter.value) &&
      (!levelFilter.value || theme.schoolLevel.id === levelFilter.value) &&
      (!search || normalized(`${theme.title} ${theme.summary}`).includes(search)),
  );
});

const hasThemeFilters = computed(
  () => Boolean(themeSearch.value.trim() || subjectFilter.value || levelFilter.value),
);

const statusCounts = computed(() => {
  const counts: Record<QuestionStatus, number> = { draft: 0, published: 0, archived: 0 };
  for (const question of questions.value) counts[question.status] += 1;
  return counts;
});

const filteredQuestions = computed(() =>
  statusFilter.value === "all"
    ? questions.value
    : questions.value.filter((question) => question.status === statusFilter.value),
);

function messageFrom(error: unknown): string {
  return error instanceof ApiError ? error.message : "Une erreur inattendue est survenue.";
}

function clearMessages(): void {
  errorMessage.value = "";
  successMessage.value = "";
}

function showSuccess(message: string): void {
  successMessage.value = message;
  clearTimeout(successTimer);
  successTimer = setTimeout(() => {
    successMessage.value = "";
  }, 4000);
}

function resetThemeFilters(): void {
  themeSearch.value = "";
  subjectFilter.value = "";
  levelFilter.value = "";
}

async function loadAllThemes(): Promise<AdminTheme[]> {
  const loaded: AdminTheme[] = [];
  for (;;) {
    const response = await api.admin.themes(loaded.length);
    loaded.push(...response.themes);
    if (!response.pagination.hasMore || response.themes.length === 0) return loaded;
  }
}

async function loadWorkspace(): Promise<void> {
  isLoading.value = themes.value.length === 0;
  errorMessage.value = "";
  try {
    const [catalogResponse, loadedThemes] = await Promise.all([
      api.admin.catalog(),
      loadAllThemes(),
    ]);
    catalog.value = catalogResponse;
    themes.value = loadedThemes;
  } catch (error) {
    errorMessage.value = messageFrom(error);
  } finally {
    isLoading.value = false;
  }
}

async function loadQuestions(themeId: string): Promise<void> {
  isLoadingQuestions.value = true;
  errorMessage.value = "";
  try {
    const response = await api.admin.questions(themeId);
    if (selectedThemeId.value === themeId) questions.value = response.questions;
  } catch (error) {
    errorMessage.value = messageFrom(error);
  } finally {
    isLoadingQuestions.value = false;
  }
}

watch(
  selectedThemeId,
  (themeId, previousThemeId) => {
    questions.value = [];
    statusFilter.value = "all";
    showQuestionForm.value = false;
    showAiSheet.value = false;
    if (themeId) {
      void loadQuestions(themeId);
      // Sur mobile, les questions remplacent la liste des thèmes : on remonte en haut de la colonne.
      void nextTick(() => {
        const top = questionColumn.value?.getBoundingClientRect().top ?? 0;
        if (top < 0) questionColumn.value?.scrollIntoView({ block: "start" });
      });
    } else if (previousThemeId) {
      void nextTick(() => window.scrollTo({ top: themeListScroll }));
    }
  },
  { immediate: true },
);

function openTheme(theme: AdminTheme): void {
  if (theme.id === selectedThemeId.value) return;
  clearMessages();
  if (!selectedThemeId.value) themeListScroll = window.scrollY;
  // Une entrée d’historique par thème : le bouton retour du téléphone ramène à la liste.
  void router.push({ query: { ...route.query, theme: theme.id } });
}

function closeTheme(): void {
  const previous = window.history.state?.back;
  const previousRoute = typeof previous === "string" ? router.resolve(previous) : null;
  if (previousRoute?.name === route.name && !previousRoute?.query.theme) {
    router.back();
  } else {
    void router.replace({ query: { ...route.query, theme: undefined } });
  }
}

function themeFormState(): string {
  return JSON.stringify(themeForm);
}

function questionFormState(): string {
  return JSON.stringify({ questionForm, choices: choices.value, items: items.value });
}

function confirmDiscard(isDirty: boolean): boolean {
  return !isDirty || window.confirm("Abandonner les modifications non enregistrées ?");
}

function closeThemeForm(): void {
  if (!confirmDiscard(themeFormState() !== themeFormSnapshot)) return;
  showThemeForm.value = false;
  errorMessage.value = "";
}

function closeQuestionForm(): void {
  if (!confirmDiscard(questionFormState() !== questionFormSnapshot)) return;
  showQuestionForm.value = false;
  errorMessage.value = "";
}

function newTheme(): void {
  clearMessages();
  editingThemeId.value = null;
  themeForm.title = "";
  themeForm.summary = "";
  themeForm.subjectId = subjectFilter.value || (catalog.value.subjects[0]?.id ?? "");
  themeForm.schoolLevelId = levelFilter.value || (catalog.value.schoolLevels[0]?.id ?? "");
  themeForm.position = themes.value.length;
  themeForm.isActive = true;
  themeFormSnapshot = themeFormState();
  showThemeForm.value = true;
}

function editTheme(theme: AdminTheme): void {
  clearMessages();
  editingThemeId.value = theme.id;
  themeForm.title = theme.title;
  themeForm.summary = theme.summary;
  themeForm.subjectId = theme.subject.id;
  themeForm.schoolLevelId = theme.schoolLevel.id;
  themeForm.position = theme.position;
  themeForm.isActive = theme.isActive;
  themeFormSnapshot = themeFormState();
  showThemeForm.value = true;
}

async function saveTheme(): Promise<void> {
  isSaving.value = true;
  clearMessages();
  try {
    const input: AdminThemeInput = { ...themeForm };
    const isCreation = !editingThemeId.value;
    const response = editingThemeId.value
      ? await api.admin.updateTheme(editingThemeId.value, input)
      : await api.admin.createTheme(input);
    showThemeForm.value = false;
    await loadWorkspace();
    showSuccess(`Le thème « ${response.theme.title} » a été enregistré.`);
    if (isCreation) openTheme(response.theme);
  } catch (error) {
    errorMessage.value = messageFrom(error);
  } finally {
    isSaving.value = false;
  }
}

function defaultChoices(kind: QuestionKind): AdminAnswerChoice[] {
  if (kind === "true_false") {
    return [
      { label: "Vrai", isCorrect: true },
      { label: "Faux", isCorrect: false },
    ];
  }
  if (kind === "multiple_choice") {
    return [
      { label: "", isCorrect: true },
      { label: "", isCorrect: false },
    ];
  }
  return [];
}

function defaultItems(kind: QuestionKind): AdminQuestionItem[] {
  const count = kind === "fill_in_blank" ? 1 : kind === "ordering" || kind === "matching" ? 2 : 0;
  return Array.from({ length: count }, () => ({
    prompt: "",
    answer: "",
    acceptedAnswers: [],
  }));
}

function newQuestion(): void {
  if (!selectedTheme.value) return;
  clearMessages();
  editingQuestionId.value = null;
  questionForm.themeId = selectedTheme.value.id;
  questionForm.kind = "multiple_choice";
  questionForm.prompt = "";
  questionForm.explanation = "";
  questionForm.expectedAnswer = "";
  questionForm.acceptedAnswers = [];
  questionForm.numericTolerance = null;
  questionForm.answerUnit = "";
  questionForm.difficulty = 1;
  questionForm.xpReward = 10;
  questionForm.status = "draft";
  choices.value = defaultChoices("multiple_choice");
  items.value = [];
  questionFormSnapshot = questionFormState();
  showQuestionForm.value = true;
}

function editQuestion(question: AdminQuestion): void {
  clearMessages();
  editingQuestionId.value = question.id;
  questionForm.themeId = question.themeId;
  questionForm.kind = question.kind;
  questionForm.prompt = question.prompt;
  questionForm.explanation = question.explanation;
  questionForm.expectedAnswer = question.expectedAnswer ?? "";
  questionForm.acceptedAnswers = [...question.acceptedAnswers];
  questionForm.numericTolerance = question.numericTolerance;
  questionForm.answerUnit = question.answerUnit ?? "";
  questionForm.difficulty = question.difficulty;
  questionForm.xpReward = question.xpReward;
  questionForm.status = question.status;
  choices.value = question.choices.map((choice) => ({
    label: choice.label,
    isCorrect: choice.isCorrect,
  }));
  items.value = question.items.map((item) => ({
    prompt: item.prompt,
    answer: item.answer,
    acceptedAnswers: [...item.acceptedAnswers],
  }));
  questionFormSnapshot = questionFormState();
  showQuestionForm.value = true;
}

function hasAnswerContent(): boolean {
  return (
    Boolean(questionForm.expectedAnswer?.trim()) ||
    questionForm.acceptedAnswers.some((answer) => answer.trim()) ||
    (questionForm.kind === "multiple_choice" && choices.value.some((choice) => choice.label.trim())) ||
    items.value.some((item) => item.prompt.trim() || item.answer.trim())
  );
}

function selectQuestionKind(kind: QuestionKind): void {
  if (kind === questionForm.kind) return;
  if (
    hasAnswerContent() &&
    !window.confirm("Changer de type efface les réponses déjà saisies. Continuer ?")
  ) {
    return;
  }
  questionForm.kind = kind;
  choices.value = defaultChoices(kind);
  items.value = defaultItems(kind);
  questionForm.expectedAnswer = "";
  questionForm.acceptedAnswers = [];
  questionForm.numericTolerance = kind === "numeric" ? 0 : null;
  questionForm.answerUnit = "";
}

function addChoice(): void {
  if (choices.value.length < 6) choices.value.push({ label: "", isCorrect: false });
}

function removeChoice(index: number): void {
  if (choices.value.length <= 2) return;
  const removedWasCorrect = choices.value[index]?.isCorrect;
  choices.value.splice(index, 1);
  if (removedWasCorrect && choices.value.every((choice) => !choice.isCorrect) && choices.value[0]) {
    choices.value[0].isCorrect = true;
  }
}

function addAcceptedAnswer(): void {
  if (questionForm.acceptedAnswers.length < 10) questionForm.acceptedAnswers.push("");
}

function removeAcceptedAnswer(index: number): void {
  questionForm.acceptedAnswers.splice(index, 1);
}

function addItemAcceptedAnswer(item: AdminQuestionItem): void {
  if (item.acceptedAnswers.length < 5) item.acceptedAnswers.push("");
}

function removeItemAcceptedAnswer(item: AdminQuestionItem, index: number): void {
  item.acceptedAnswers.splice(index, 1);
}

function addItem(): void {
  const maximum = questionForm.kind === "fill_in_blank" ? 6 : 8;
  if (items.value.length >= maximum) return;
  items.value.push({ prompt: "", answer: "", acceptedAnswers: [] });
}

function removeItem(index: number): void {
  const minimum = questionForm.kind === "fill_in_blank" ? 1 : 2;
  if (items.value.length <= minimum) return;
  items.value.splice(index, 1);
}

function moveItem(index: number, direction: -1 | 1): void {
  const target = index + direction;
  if (target < 0 || target >= items.value.length) return;
  [items.value[index], items.value[target]] = [items.value[target]!, items.value[index]!];
}

async function saveQuestion(): Promise<void> {
  if (!selectedTheme.value) return;
  const themeId = selectedTheme.value.id;
  isSaving.value = true;
  clearMessages();
  try {
    const input: AdminQuestionInput = {
      ...questionForm,
      themeId,
      expectedAnswer: questionForm.kind === "short_answer" || questionForm.kind === "numeric"
        ? questionForm.expectedAnswer
        : null,
      acceptedAnswers: questionForm.kind === "short_answer" || questionForm.kind === "numeric"
        ? [...questionForm.acceptedAnswers]
        : [],
      numericTolerance: questionForm.kind === "numeric" ? questionForm.numericTolerance : null,
      answerUnit: questionForm.kind === "numeric" ? questionForm.answerUnit : null,
      choices: isChoiceKind(questionForm.kind)
        ? choices.value.map((choice) => ({
            label: choice.label,
            isCorrect: choice.isCorrect,
          }))
        : [],
      items: isStructuredKind(questionForm.kind)
        ? items.value.map((item) => ({
            prompt: item.prompt,
            answer: item.answer,
            acceptedAnswers: [...item.acceptedAnswers],
          }))
        : [],
    };
    const response = editingQuestionId.value
      ? await api.admin.updateQuestion(editingQuestionId.value, input)
      : await api.admin.createQuestion(input);
    showQuestionForm.value = false;
    // Le thème affiche son nombre de questions : on recharge aussi la liste des thèmes.
    await Promise.all([loadQuestions(themeId), loadWorkspace()]);
    showSuccess(`La question « ${response.question.prompt} » a été enregistrée.`);
  } catch (error) {
    errorMessage.value = messageFrom(error);
  } finally {
    isSaving.value = false;
  }
}

async function onAiQuestionsAdded(count: number): Promise<void> {
  if (!selectedTheme.value) return;
  statusFilter.value = "all";
  await Promise.all([loadQuestions(selectedTheme.value.id), loadWorkspace()]);
  showSuccess(
    `${count} question${count > 1 ? "s" : ""} ajoutée${count > 1 ? "s" : ""} en brouillon.`,
  );
}

onMounted(loadWorkspace);
onBeforeUnmount(() => clearTimeout(successTimer));
</script>

<template>
  <section
    class="admin-workspace"
    :class="{ 'admin-workspace--theme-open': selectedTheme }"
    aria-labelledby="content-title"
  >
    <div class="admin-section-heading">
      <div>
        <p class="eyebrow">Studio pédagogique</p>
        <h2 id="content-title">Thèmes et questions</h2>
        <p>Construis les différents exercices proposés aux élèves.</p>
      </div>
      <button class="compact-button compact-button--primary" type="button" @click="newTheme">
        + Nouveau thème
      </button>
    </div>

    <p v-if="errorMessage && !showThemeForm && !showQuestionForm" class="form-error" role="alert">
      {{ errorMessage }}
    </p>
    <p v-if="isLoading" class="notice" aria-live="polite">Chargement du contenu…</p>

    <div
      v-else
      class="admin-content-layout"
      :class="{ 'admin-content-layout--theme-open': selectedTheme }"
    >
      <section class="admin-theme-column" aria-labelledby="themes-title">
        <div class="admin-list-title">
          <h3 id="themes-title">Thèmes</h3>
          <span>
            {{ hasThemeFilters ? `${filteredThemes.length} / ${themes.length}` : themes.length }}
          </span>
        </div>

        <div v-if="themes.length > 0" class="admin-content-filters">
          <label class="admin-search-field">
            <span class="sr-only">Rechercher un thème</span>
            <span aria-hidden="true">🔍</span>
            <input
              v-model="themeSearch"
              type="search"
              placeholder="Rechercher un thème…"
              enterkeyhint="search"
              autocomplete="off"
            />
          </label>
          <div
            v-if="subjectFilters.length > 1"
            class="admin-filter-chips"
            role="group"
            aria-label="Filtrer par matière"
          >
            <button
              type="button"
              :aria-pressed="subjectFilter === ''"
              @click="subjectFilter = ''"
            >
              Toutes <small>{{ themes.length }}</small>
            </button>
            <button
              v-for="subject in subjectFilters"
              :key="subject.id"
              type="button"
              :aria-pressed="subjectFilter === subject.id"
              @click="subjectFilter = subjectFilter === subject.id ? '' : subject.id"
            >
              <span aria-hidden="true">{{ subject.icon }}</span>
              {{ subject.shortName || subject.name }}
              <small>{{ subject.themeCount }}</small>
            </button>
          </div>
          <label v-if="levelOptions.length > 1" class="form-field admin-level-filter">
            <span>Niveau</span>
            <select v-model="levelFilter">
              <option value="">Tous les niveaux</option>
              <option v-for="level in levelOptions" :key="level.id" :value="level.id">
                {{ level.label }}
              </option>
            </select>
          </label>
        </div>

        <p v-if="themes.length === 0" class="admin-empty">
          Aucun thème. Crée le premier pour commencer.
        </p>
        <div v-else-if="filteredThemes.length === 0" class="admin-empty">
          <p>Aucun thème ne correspond à ces filtres.</p>
          <button class="text-button" type="button" @click="resetThemeFilters">
            Effacer les filtres
          </button>
        </div>
        <ul v-else class="admin-theme-list">
          <li
            v-for="theme in filteredThemes"
            :key="theme.id"
            class="admin-theme-item"
            :class="{
              'admin-theme-item--selected': selectedThemeId === theme.id,
              'admin-theme-item--inactive': !theme.isActive,
            }"
          >
            <button
              class="admin-theme-select"
              type="button"
              :aria-current="selectedThemeId === theme.id ? 'true' : undefined"
              @click="openTheme(theme)"
            >
              <span class="admin-theme-icon" aria-hidden="true">{{ theme.subject.icon }}</span>
              <span>
                <strong>{{ theme.title }}</strong>
                <small>
                  {{ theme.subject.name }} · {{ theme.schoolLevel.label }}
                </small>
                <small class="admin-theme-counts">
                  <span :class="{ 'admin-theme-counts--empty': theme.questionCount === 0 }">
                    {{ theme.questionCount }} question{{ theme.questionCount > 1 ? "s" : "" }}
                  </span>
                  <span v-if="!theme.isActive" class="status-pill--muted">Masqué</span>
                </small>
              </span>
              <span class="admin-chevron" aria-hidden="true">›</span>
            </button>
            <button
              class="admin-theme-edit"
              type="button"
              :aria-label="`Modifier le thème ${theme.title}`"
              @click="editTheme(theme)"
            >
              <span aria-hidden="true">✎</span>
            </button>
          </li>
        </ul>
      </section>

      <section
        ref="questionColumn"
        class="admin-question-column"
        aria-labelledby="questions-title"
      >
        <template v-if="selectedTheme">
          <button class="admin-back-button" type="button" @click="closeTheme">
            <span aria-hidden="true">←</span>
            Tous les thèmes
          </button>

          <header class="admin-theme-detail">
            <span class="admin-theme-icon admin-theme-icon--large" aria-hidden="true">
              {{ selectedTheme.subject.icon }}
            </span>
            <div>
              <p class="eyebrow">
                {{ selectedTheme.subject.name }} · {{ selectedTheme.schoolLevel.label }}
              </p>
              <h3 id="questions-title">{{ selectedTheme.title }}</h3>
              <p v-if="selectedTheme.summary">{{ selectedTheme.summary }}</p>
              <span v-if="!selectedTheme.isActive" class="status-pill--muted">
                Masqué aux élèves
              </span>
            </div>
            <div class="admin-theme-detail__actions">
              <button class="compact-button" type="button" @click="editTheme(selectedTheme)">
                Modifier le thème
              </button>
              <button
                class="compact-button admin-magic-button"
                type="button"
                @click="showAiSheet = true"
              >
                <span aria-hidden="true">✨</span> Magie
              </button>
              <button
                class="compact-button compact-button--primary admin-add-question"
                type="button"
                @click="newQuestion"
              >
                + Question
              </button>
            </div>
          </header>

          <div
            v-if="questions.length > 0"
            class="admin-filter-chips"
            role="group"
            aria-label="Filtrer par statut"
          >
            <button
              type="button"
              :aria-pressed="statusFilter === 'all'"
              @click="statusFilter = 'all'"
            >
              Toutes <small>{{ questions.length }}</small>
            </button>
            <template v-for="(label, status) in statusFilterLabels" :key="status">
              <button
                v-if="statusCounts[status] > 0"
                type="button"
                :aria-pressed="statusFilter === status"
                @click="statusFilter = statusFilter === status ? 'all' : status"
              >
                <span class="admin-status-dot" :class="`question-status--${status}`"></span>
                {{ label }} <small>{{ statusCounts[status] }}</small>
              </button>
            </template>
          </div>

          <p v-if="isLoadingQuestions" class="notice" aria-live="polite">
            Chargement des questions…
          </p>
          <div v-else-if="questions.length === 0" class="admin-empty admin-empty--large">
            <span aria-hidden="true">✏️</span>
            <strong>Aucune question pour l’instant</strong>
            <p>Ajoute la première question de ce thème, ou laisse Mistral t’en proposer dix.</p>
            <div class="admin-empty__actions">
              <button
                class="compact-button admin-magic-button"
                type="button"
                @click="showAiSheet = true"
              >
                <span aria-hidden="true">✨</span> Générer 10 questions
              </button>
              <button
                class="compact-button compact-button--primary"
                type="button"
                @click="newQuestion"
              >
                + Créer une question
              </button>
            </div>
          </div>
          <ol v-else class="admin-question-list">
            <li v-for="question in filteredQuestions" :key="question.id">
              <button
                class="admin-question-card"
                type="button"
                :aria-label="`Modifier la question : ${question.prompt}`"
                @click="editQuestion(question)"
              >
                <span class="admin-question-badges">
                  <span>{{ kindLabels[question.kind] }}</span>
                  <span :class="`question-status--${question.status}`">
                    {{ statusLabels[question.status] }}
                  </span>
                </span>
                <strong>{{ question.prompt }}</strong>
                <span v-if="answerSummary(question)" class="admin-question-answer">
                  <span aria-hidden="true">✓</span>
                  {{ answerSummary(question) }}
                </span>
                <span class="admin-question-meta">
                  <span
                    class="admin-difficulty"
                    :aria-label="`Difficulté ${question.difficulty} sur 5`"
                  >
                    <span
                      v-for="level in 5"
                      :key="level"
                      :class="{ 'admin-difficulty--on': level <= question.difficulty }"
                    ></span>
                  </span>
                  {{ question.xpReward }} XP
                  <template v-if="isChoiceKind(question.kind)">
                    · {{ question.choices.length }} choix
                  </template>
                  <template v-else-if="isStructuredKind(question.kind)">
                    · {{ question.items.length }} élément{{ question.items.length > 1 ? "s" : "" }}
                  </template>
                </span>
                <span class="admin-chevron" aria-hidden="true">›</span>
              </button>
            </li>
          </ol>
        </template>
        <div v-else class="admin-empty admin-empty--large">
          <span aria-hidden="true">🧩</span>
          <strong>Sélectionne un thème</strong>
          <p>Ses questions apparaîtront ici.</p>
        </div>
      </section>
    </div>

    <button
      v-if="selectedTheme && !isLoadingQuestions && questions.length > 0"
      class="admin-fab"
      type="button"
      @click="newQuestion"
    >
      <span aria-hidden="true">+</span>
      Question
    </button>

    <AdminAiQuestionsSheet
      v-if="showAiSheet && selectedTheme"
      :theme="selectedTheme"
      @close="showAiSheet = false"
      @added="onAiQuestionsAdded"
    />

    <Teleport to="body">
      <Transition name="admin-toast">
        <p v-if="successMessage" class="admin-toast" role="status">
          <span aria-hidden="true">✓</span>
          {{ successMessage }}
        </p>
      </Transition>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="showThemeForm"
        class="admin-editor-overlay"
        @click.self="closeThemeForm"
        @keydown.esc="closeThemeForm"
      >
        <form class="admin-editor" @submit.prevent="saveTheme">
        <div class="admin-editor-heading">
          <div>
            <p class="eyebrow">Studio pédagogique</p>
            <h2>{{ editingThemeId ? "Modifier le thème" : "Nouveau thème" }}</h2>
          </div>
          <button class="icon-button" type="button" aria-label="Fermer" @click="closeThemeForm">×</button>
        </div>
        <p v-if="errorMessage" class="form-error" role="alert">{{ errorMessage }}</p>
        <label class="form-field">
          <span>Titre</span>
          <input v-model="themeForm.title" required minlength="3" maxlength="120" placeholder="Les fractions" />
        </label>
        <label class="form-field">
          <span>Résumé</span>
          <textarea v-model="themeForm.summary" maxlength="500" rows="3" placeholder="Ce que l’élève va apprendre…"></textarea>
        </label>
        <div class="admin-form-grid">
          <label class="form-field">
            <span>Matière</span>
            <select v-model="themeForm.subjectId" required>
              <option v-for="subject in catalog.subjects" :key="subject.id" :value="subject.id">
                {{ subject.icon }} {{ subject.name }}
              </option>
            </select>
          </label>
          <label class="form-field">
            <span>Niveau</span>
            <select v-model="themeForm.schoolLevelId" required>
              <option v-for="level in catalog.schoolLevels" :key="level.id" :value="level.id">
                {{ level.label }}
              </option>
            </select>
          </label>
        </div>
        <div class="admin-form-grid">
          <label class="form-field">
            <span>Position</span>
            <input v-model.number="themeForm.position" type="number" min="0" max="10000" required />
          </label>
          <label class="admin-check-field">
            <input v-model="themeForm.isActive" type="checkbox" />
            <span>Thème visible par les élèves</span>
          </label>
        </div>
        <div class="admin-form-actions">
          <button class="secondary-button" type="button" @click="closeThemeForm">Annuler</button>
          <button class="primary-button admin-primary-button" type="submit" :disabled="isSaving">
            {{ isSaving ? "Enregistrement…" : "Enregistrer le thème" }}
          </button>
        </div>
        </form>
      </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="showQuestionForm"
        class="admin-editor-overlay"
        @click.self="closeQuestionForm"
        @keydown.esc="closeQuestionForm"
      >
        <form class="admin-editor admin-editor--wide" @submit.prevent="saveQuestion">
        <div class="admin-editor-heading">
          <div>
            <p class="eyebrow">{{ selectedTheme?.title }}</p>
            <h2>{{ editingQuestionId ? "Modifier la question" : "Nouvelle question" }}</h2>
          </div>
          <button class="icon-button" type="button" aria-label="Fermer" @click="closeQuestionForm">×</button>
        </div>
        <p v-if="errorMessage" class="form-error" role="alert">{{ errorMessage }}</p>
        <fieldset class="question-kind-picker">
          <legend>Type d’exercice</legend>
          <div class="question-kind-picker__options" role="radiogroup" aria-label="Type d’exercice">
            <button
              v-for="([value, label]) in questionKindOptions"
              :key="value"
              type="button"
              role="radio"
              :aria-checked="questionForm.kind === value"
              @click="selectQuestionKind(value)"
            >
              {{ label }}
            </button>
          </div>
        </fieldset>
        <label class="form-field">
          <span>Question</span>
          <textarea
            v-model="questionForm.prompt"
            required
            minlength="3"
            maxlength="500"
            rows="3"
            :placeholder="questionForm.kind === 'fill_in_blank'
              ? 'Ex. La capitale de la France est {{1}}.'
              : 'Écris la consigne ou la question…'"
          ></textarea>
          <small v-if="questionForm.kind === 'fill_in_blank'">
            Place <code v-pre>{{1}}</code>, puis <code v-pre>{{2}}</code>, dans le texte pour chaque blanc.
          </small>
        </label>

        <fieldset v-if="isChoiceKind(questionForm.kind)" class="choice-editor">
          <legend>Réponses <small>— coche une ou plusieurs bonnes réponses</small></legend>
          <div v-for="(choice, index) in choices" :key="index" class="choice-editor-row">
            <input
              v-model="choice.isCorrect"
              type="checkbox"
              :aria-label="`Marquer la réponse ${index + 1} comme correcte`"
            />
            <input
              v-model="choice.label"
              required
              maxlength="120"
              :readonly="questionForm.kind === 'true_false'"
              :placeholder="`Réponse ${index + 1}`"
            />
            <button
              v-if="questionForm.kind === 'multiple_choice'"
              class="icon-button icon-button--small"
              type="button"
              :disabled="choices.length <= 2"
              :aria-label="`Supprimer la réponse ${index + 1}`"
              @click="removeChoice(index)"
            >
              ×
            </button>
          </div>
          <button
            v-if="questionForm.kind === 'multiple_choice' && choices.length < 6"
            class="compact-button"
            type="button"
            @click="addChoice"
          >
            + Ajouter une réponse
          </button>
        </fieldset>

        <fieldset
          v-else-if="questionForm.kind === 'short_answer' || questionForm.kind === 'numeric'"
          class="choice-editor answer-variants-editor"
        >
          <legend>Bonnes réponses <small>— une seule suffit pour valider</small></legend>
          <label class="form-field">
            <span>Réponse principale</span>
            <input
              v-model="questionForm.expectedAnswer"
              required
              maxlength="200"
              :inputmode="questionForm.kind === 'numeric' ? 'decimal' : 'text'"
              :placeholder="questionForm.kind === 'numeric' ? 'Ex. 12,5' : 'Ex. Français'"
            />
          </label>
          <div
            v-for="(_, index) in questionForm.acceptedAnswers"
            :key="index"
            class="choice-editor-row answer-variant-row"
          >
            <span class="question-item-editor__position">{{ index + 2 }}</span>
            <input
              v-model="questionForm.acceptedAnswers[index]"
              required
              maxlength="200"
              :inputmode="questionForm.kind === 'numeric' ? 'decimal' : 'text'"
              :placeholder="questionForm.kind === 'numeric' ? 'Autre valeur acceptée' : 'Ex. French'"
              :aria-label="`Variante acceptée ${index + 1}`"
            />
            <button
              class="icon-button icon-button--small"
              type="button"
              :aria-label="`Supprimer la variante ${index + 1}`"
              @click="removeAcceptedAnswer(index)"
            >×</button>
          </div>
          <button
            v-if="questionForm.acceptedAnswers.length < 10"
            class="compact-button"
            type="button"
            @click="addAcceptedAnswer"
          >
            + Ajouter une bonne réponse
          </button>
        </fieldset>

        <div v-if="questionForm.kind === 'numeric'" class="admin-form-grid">
          <label class="form-field">
            <span>Tolérance acceptée</span>
            <input
              v-model.number="questionForm.numericTolerance"
              type="number"
              min="0"
              max="1000000000"
              step="any"
              required
            />
          </label>
          <label class="form-field">
            <span>Unité <small>(facultatif)</small></span>
            <input v-model="questionForm.answerUnit" maxlength="30" placeholder="cm, kg, %…" />
          </label>
        </div>

        <fieldset v-if="isStructuredKind(questionForm.kind)" class="choice-editor">
          <legend>
            <template v-if="questionForm.kind === 'fill_in_blank'">Réponses des blancs</template>
            <template v-else-if="questionForm.kind === 'ordering'">Éléments dans l’ordre correct</template>
            <template v-else>Paires à associer</template>
          </legend>
          <div
            v-for="(item, index) in items"
            :key="index"
            class="question-item-editor-group"
          >
            <div
              class="question-item-editor"
              :class="{ 'question-item-editor--matching': questionForm.kind === 'matching' }"
            >
              <span class="question-item-editor__position">{{ index + 1 }}</span>
              <input
                v-if="questionForm.kind === 'matching'"
                v-model="item.prompt"
                required
                maxlength="200"
                :placeholder="`Élément ${index + 1}`"
                :aria-label="`Élément à associer ${index + 1}`"
              />
              <input
                v-model="item.answer"
                required
                maxlength="300"
                :placeholder="questionForm.kind === 'matching'
                  ? `Réponse associée ${index + 1}`
                  : `Réponse ${index + 1}`"
                :aria-label="`Réponse ${index + 1}`"
              />
              <span class="question-item-editor__actions">
                <button
                  v-if="questionForm.kind === 'ordering'"
                  class="icon-button icon-button--small"
                  type="button"
                  :disabled="index === 0"
                  :aria-label="`Monter l’élément ${index + 1}`"
                  @click="moveItem(index, -1)"
                >↑</button>
                <button
                  v-if="questionForm.kind === 'ordering'"
                  class="icon-button icon-button--small"
                  type="button"
                  :disabled="index === items.length - 1"
                  :aria-label="`Descendre l’élément ${index + 1}`"
                  @click="moveItem(index, 1)"
                >↓</button>
                <button
                  class="icon-button icon-button--small"
                  type="button"
                  :disabled="items.length <= (questionForm.kind === 'fill_in_blank' ? 1 : 2)"
                  :aria-label="`Supprimer l’élément ${index + 1}`"
                  @click="removeItem(index)"
                >×</button>
              </span>
            </div>
            <div v-if="questionForm.kind === 'fill_in_blank'" class="item-answer-variants">
              <label
                v-for="(_, answerIndex) in item.acceptedAnswers"
                :key="answerIndex"
                class="answer-variant-row"
              >
                <span>Variante {{ answerIndex + 1 }}</span>
                <input
                  v-model="item.acceptedAnswers[answerIndex]"
                  required
                  maxlength="200"
                  placeholder="Autre réponse acceptée"
                />
                <button
                  class="icon-button icon-button--small"
                  type="button"
                  :aria-label="`Supprimer la variante ${answerIndex + 1} du blanc ${index + 1}`"
                  @click="removeItemAcceptedAnswer(item, answerIndex)"
                >×</button>
              </label>
              <button
                v-if="item.acceptedAnswers.length < 5"
                class="text-button"
                type="button"
                @click="addItemAcceptedAnswer(item)"
              >+ Ajouter une variante pour ce blanc</button>
            </div>
          </div>
          <button
            v-if="items.length < (questionForm.kind === 'fill_in_blank' ? 6 : 8)"
            class="compact-button"
            type="button"
            @click="addItem"
          >
            + Ajouter
            {{ questionForm.kind === "fill_in_blank"
              ? "un blanc"
              : questionForm.kind === "matching"
                ? "une paire"
                : "un élément" }}
          </button>
        </fieldset>

        <label class="form-field">
          <span>Explication après la réponse</span>
          <textarea v-model="questionForm.explanation" maxlength="1000" rows="3" placeholder="Pourquoi cette réponse est correcte…"></textarea>
        </label>
        <div class="admin-question-settings">
          <fieldset class="admin-segmented-field">
            <legend>Difficulté</legend>
            <div class="admin-segmented" role="radiogroup" aria-label="Difficulté">
              <button
                v-for="value in 5"
                :key="value"
                type="button"
                role="radio"
                :aria-checked="questionForm.difficulty === value"
                @click="questionForm.difficulty = value"
              >
                {{ value }}
              </button>
            </div>
          </fieldset>
          <label class="form-field admin-xp-field">
            <span>Récompense XP</span>
            <input
              v-model.number="questionForm.xpReward"
              type="number"
              inputmode="numeric"
              min="1"
              max="100"
              required
            />
          </label>
          <fieldset class="admin-segmented-field admin-status-field">
            <legend>Statut</legend>
            <div class="admin-segmented" role="radiogroup" aria-label="Statut">
              <button
                v-for="([value, label]) in statusOptions"
                :key="value"
                type="button"
                role="radio"
                :class="`admin-segmented--${value}`"
                :aria-checked="questionForm.status === value"
                @click="questionForm.status = value"
              >
                {{ label }}
              </button>
            </div>
          </fieldset>
        </div>
        <div class="admin-form-actions">
          <button class="secondary-button" type="button" @click="closeQuestionForm">Annuler</button>
          <button class="primary-button admin-primary-button" type="submit" :disabled="isSaving">
            {{ isSaving ? "Enregistrement…" : "Enregistrer la question" }}
          </button>
        </div>
        </form>
      </div>
    </Teleport>
  </section>
</template>
