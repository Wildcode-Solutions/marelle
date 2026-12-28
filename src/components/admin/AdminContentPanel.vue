<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";

import AdminAiQuestionsSheet from "@/components/admin/AdminAiQuestionsSheet.vue";
import AdminQuestionForm from "@/components/admin/AdminQuestionForm.vue";
import AdminQuestionSummary from "@/components/admin/AdminQuestionSummary.vue";
import AdminSheet from "@/components/admin/AdminSheet.vue";
import AppIcon from "@/components/AppIcon.vue";
import { api, errorText } from "@/services/api";
import { showToast } from "@/services/toast";
import type {
  AdminCatalog,
  AdminQuestion,
  AdminTheme,
  AdminThemeInput,
  QuestionStatus,
} from "@/types/domain";

type StatusFilter = "all" | QuestionStatus;

const emit = defineEmits<{ changed: [] }>();

const route = useRoute();
const router = useRouter();

const catalog = ref<AdminCatalog>({ schoolLevels: [], subjects: [] });
const themes = ref<AdminTheme[]>([]);
const questions = ref<AdminQuestion[]>([]);
const editingThemeId = ref<string | null>(null);
/** Question ouverte dans le formulaire ; null pour une création, undefined si le formulaire est fermé. */
const openedQuestion = ref<AdminQuestion | null | undefined>(undefined);
const showThemeForm = ref(false);
const showAiSheet = ref(false);
const isLoading = ref(true);
const isLoadingQuestions = ref(false);
const isSaving = ref(false);
const errorMessage = ref("");
const questionColumn = ref<HTMLElement | null>(null);

const themeSearch = ref("");
const subjectFilter = ref("");
const levelFilter = ref("");
const statusFilter = ref<StatusFilter>("all");

let themeFormSnapshot = "";
let themeListScroll = 0;

const themeForm = reactive<AdminThemeInput>({
  title: "",
  summary: "",
  subjectId: "",
  schoolLevelId: "",
  position: 0,
  isActive: true,
});

const statusLabels: Record<QuestionStatus, string> = {
  draft: "Brouillon",
  published: "Publiée",
  archived: "Archivée",
};

const statusPills: Record<QuestionStatus, string> = {
  draft: "pill--yellow",
  published: "pill--green",
  archived: "",
};

const statusFilterLabels: Record<QuestionStatus, string> = {
  published: "Publiées",
  draft: "Brouillons",
  archived: "Archivées",
};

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
    errorMessage.value = errorText(error);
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
    errorMessage.value = errorText(error);
  } finally {
    isLoadingQuestions.value = false;
  }
}

watch(
  selectedThemeId,
  (themeId, previousThemeId) => {
    questions.value = [];
    statusFilter.value = "all";
    openedQuestion.value = undefined;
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
  errorMessage.value = "";
  if (!selectedThemeId.value) themeListScroll = window.scrollY;
  // Une entrée d’historique par thème : le bouton retour du téléphone ramène à la liste.
  void router.push({ query: { ...route.query, theme: theme.id } });
}

function closeTheme(): void {
  const previous = window.history.state?.back;
  const previousRoute = typeof previous === "string" ? router.resolve(previous) : null;
  if (
    previousRoute?.name === route.name &&
    previousRoute?.query.tab === route.query.tab &&
    !previousRoute?.query.theme
  ) {
    router.back();
  } else {
    void router.replace({ query: { ...route.query, theme: undefined } });
  }
}

function themeFormState(): string {
  return JSON.stringify(themeForm);
}

function closeThemeForm(): void {
  if (
    themeFormState() !== themeFormSnapshot &&
    !window.confirm("Abandonner les modifications non enregistrées ?")
  ) {
    return;
  }
  showThemeForm.value = false;
  errorMessage.value = "";
}

function newTheme(): void {
  errorMessage.value = "";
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
  errorMessage.value = "";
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
  errorMessage.value = "";
  try {
    const input: AdminThemeInput = { ...themeForm };
    const isCreation = !editingThemeId.value;
    const response = editingThemeId.value
      ? await api.admin.updateTheme(editingThemeId.value, input)
      : await api.admin.createTheme(input);
    showThemeForm.value = false;
    await loadWorkspace();
    showToast(`Thème « ${response.theme.title} » enregistré.`);
    if (isCreation) openTheme(response.theme);
  } catch (error) {
    errorMessage.value = errorText(error);
  } finally {
    isSaving.value = false;
  }
}

/** Le thème affiche son nombre de questions : on recharge aussi la liste des thèmes. */
async function refreshSelectedTheme(): Promise<void> {
  if (!selectedThemeId.value) return;
  emit("changed");
  await Promise.all([loadQuestions(selectedThemeId.value), loadWorkspace()]);
}

async function onQuestionSaved(): Promise<void> {
  openedQuestion.value = undefined;
  showToast("Question enregistrée.");
  await refreshSelectedTheme();
}

async function onAiQuestionsAdded(count: number): Promise<void> {
  statusFilter.value = "all";
  showToast(`${count} question${count > 1 ? "s ajoutées" : " ajoutée"} en brouillon.`);
  await refreshSelectedTheme();
}

onMounted(loadWorkspace);
</script>

<template>
  <section class="stack" aria-labelledby="content-title">
    <header class="admin-head" :class="{ 'admin-head--covered': selectedTheme }">
      <div>
        <h2 id="content-title">Thèmes et questions</h2>
        <p class="muted">Les élèves ne voient jamais le nom des thèmes.</p>
      </div>
      <button class="btn btn--small" type="button" @click="newTheme">
        <AppIcon name="plus" :size="18" :stroke="2.5" /> Nouveau thème
      </button>
    </header>

    <p v-if="errorMessage && !showThemeForm" class="notice notice--error" role="alert">{{ errorMessage }}</p>
    <template v-if="isLoading">
      <span v-for="index in 5" :key="index" class="skeleton" style="height: 72px"></span>
      <span class="sr-only" aria-live="polite">Chargement des thèmes</span>
    </template>

    <div v-else class="library-layout" :class="{ 'library-layout--open': selectedTheme }">
      <section class="library-layout__themes" aria-label="Thèmes">
        <template v-if="themes.length > 0">
          <label class="search">
            <span class="sr-only">Rechercher un thème</span>
            <AppIcon name="search" :size="20" />
            <input
              v-model="themeSearch"
              class="input"
              type="search"
              placeholder="Rechercher un thème"
              enterkeyhint="search"
              autocomplete="off"
            />
          </label>
          <div class="form-grid">
            <label v-if="subjectFilters.length > 1" class="field">
              <span class="sr-only">Matière</span>
              <select v-model="subjectFilter">
                <option value="">Toutes les matières</option>
                <option v-for="subject in subjectFilters" :key="subject.id" :value="subject.id">
                  {{ subject.name }} ({{ subject.themeCount }})
                </option>
              </select>
            </label>
            <label v-if="levelOptions.length > 1" class="field">
              <span class="sr-only">Niveau</span>
              <select v-model="levelFilter">
                <option value="">Tous les niveaux</option>
                <option v-for="level in levelOptions" :key="level.id" :value="level.id">{{ level.label }}</option>
              </select>
            </label>
          </div>
          <p v-if="hasThemeFilters" class="help">
            {{ filteredThemes.length }} sur {{ themes.length }} thèmes
            <button class="link-btn" type="button" @click="resetThemeFilters">Effacer les filtres</button>
          </p>
        </template>

        <div v-if="themes.length === 0" class="card empty">
          <AppIcon name="book" :size="36" />
          <h3>Aucun thème</h3>
          <p>Crée le premier pour y ranger des questions.</p>
        </div>
        <ul v-else class="card themes">
          <li v-for="theme in filteredThemes" :key="theme.id">
            <button
              type="button"
              :aria-current="selectedThemeId === theme.id ? 'true' : undefined"
              @click="openTheme(theme)"
            >
              <span class="rows__icon" aria-hidden="true">{{ theme.subject.icon }}</span>
              <span class="rows__copy">
                <strong>{{ theme.title }}</strong>
                <small>
                  {{ theme.subject.name }}, {{ theme.schoolLevel.label }}
                  <template v-if="!theme.isActive">, désactivé</template>
                </small>
              </span>
              <span class="pill" :class="{ 'pill--red': theme.questionCount === 0 }">
                {{ theme.questionCount }}<span class="sr-only"> questions</span>
              </span>
              <AppIcon name="chevron" :size="18" />
            </button>
          </li>
        </ul>
      </section>

      <section ref="questionColumn" class="library-layout__questions" aria-label="Questions du thème">
        <template v-if="selectedTheme">
          <button class="link-btn library-layout__back" type="button" @click="closeTheme">
            <AppIcon name="arrow-left" :size="18" /> Tous les thèmes
          </button>

          <header class="card section theme-head">
            <div>
              <h3>{{ selectedTheme.title }}</h3>
              <p class="muted">
                {{ selectedTheme.subject.name }}, {{ selectedTheme.schoolLevel.label }}
                <template v-if="!selectedTheme.isActive">, désactivé</template>
              </p>
              <p v-if="selectedTheme.summary">{{ selectedTheme.summary }}</p>
            </div>
            <div class="theme-head__actions">
              <button class="btn btn--small btn--primary" type="button" @click="openedQuestion = null">
                <AppIcon name="plus" :size="18" :stroke="2.5" /> Question
              </button>
              <button class="btn btn--small" type="button" @click="showAiSheet = true">
                <AppIcon name="sparkle" :size="18" /> Générer
              </button>
              <button
                class="icon-btn"
                type="button"
                :aria-label="`Modifier le thème ${selectedTheme.title}`"
                @click="editTheme(selectedTheme)"
              ><AppIcon name="pencil" :size="20" /></button>
            </div>
          </header>

          <p v-if="statusCounts.draft > 0" class="notice notice--warning">
            <span>
              {{ statusCounts.draft }} brouillon{{ statusCounts.draft > 1 ? "s attendent" : " attend" }} une relecture.
            </span>
            <RouterLink class="link-btn notice__action" :to="{ query: { tab: 'review', theme: selectedTheme.id } }">
              Relire et valider
            </RouterLink>
          </p>

          <div v-if="questions.length > 0" class="chips" role="group" aria-label="Filtrer par statut">
            <button type="button" :aria-pressed="statusFilter === 'all'" @click="statusFilter = 'all'">
              Toutes <small>{{ questions.length }}</small>
            </button>
            <template v-for="(label, status) in statusFilterLabels" :key="status">
              <button
                v-if="statusCounts[status] > 0"
                type="button"
                :aria-pressed="statusFilter === status"
                @click="statusFilter = statusFilter === status ? 'all' : status"
              >{{ label }} <small>{{ statusCounts[status] }}</small></button>
            </template>
          </div>

          <template v-if="isLoadingQuestions && questions.length === 0">
            <span v-for="index in 4" :key="index" class="skeleton" style="height: 110px"></span>
            <span class="sr-only" aria-live="polite">Chargement des questions</span>
          </template>
          <div v-else-if="questions.length === 0" class="card empty">
            <AppIcon name="pencil" :size="36" />
            <h3>Aucune question dans ce thème</h3>
            <p>Écris la première, ou demande dix propositions à Mistral.</p>
          </div>
          <ol v-else class="card questions">
            <li v-for="question in filteredQuestions" :key="question.id">
              <button type="button" @click="openedQuestion = question">
                <span class="sr-only">Modifier la question</span>
                <AdminQuestionSummary :question="question">
                  <span class="pill" :class="statusPills[question.status]">{{ statusLabels[question.status] }}</span>
                </AdminQuestionSummary>
              </button>
            </li>
          </ol>
        </template>
        <div v-else class="card empty">
          <AppIcon name="arrow-left" :size="36" />
          <h3>Choisis un thème</h3>
          <p>Ses questions s’afficheront ici.</p>
        </div>
      </section>
    </div>

    <AdminAiQuestionsSheet
      v-if="showAiSheet && selectedTheme"
      :theme="selectedTheme"
      @close="showAiSheet = false"
      @added="onAiQuestionsAdded"
    />

    <AdminQuestionForm
      v-if="openedQuestion !== undefined && selectedTheme"
      :theme="selectedTheme"
      :question="openedQuestion"
      @close="openedQuestion = undefined"
      @saved="onQuestionSaved"
    />

    <AdminSheet
      v-if="showThemeForm"
      :title="editingThemeId ? 'Modifier le thème' : 'Nouveau thème'"
      @close="closeThemeForm"
      @submit="saveTheme"
    >
      <label class="field">
        <span>Titre</span>
        <input v-model="themeForm.title" required minlength="3" maxlength="120" placeholder="Les fractions" />
      </label>
      <label class="field">
        <span>Résumé</span>
        <textarea v-model="themeForm.summary" maxlength="500" rows="3"></textarea>
        <small>Mistral s’en sert pour générer des questions dans le sujet.</small>
      </label>
      <div class="form-grid">
        <label class="field">
          <span>Matière</span>
          <select v-model="themeForm.subjectId" required>
            <option v-for="subject in catalog.subjects" :key="subject.id" :value="subject.id">{{ subject.name }}</option>
          </select>
        </label>
        <label class="field">
          <span>Niveau</span>
          <select v-model="themeForm.schoolLevelId" required>
            <option v-for="level in catalog.schoolLevels" :key="level.id" :value="level.id">{{ level.label }}</option>
          </select>
        </label>
        <label class="field">
          <span>Position dans la liste</span>
          <input v-model.number="themeForm.position" type="number" min="0" max="10000" required />
        </label>
      </div>
      <label class="check-field">
        <input v-model="themeForm.isActive" type="checkbox" />
        <span>Proposer les questions de ce thème pour les Marelles</span>
      </label>
      <p v-if="errorMessage" class="notice notice--error" role="alert">{{ errorMessage }}</p>
      <template #actions>
        <button class="btn" type="button" @click="closeThemeForm">Annuler</button>
        <button class="btn btn--primary" type="submit" :disabled="isSaving">
          {{ isSaving ? "Enregistrement…" : "Enregistrer" }}
        </button>
      </template>
    </AdminSheet>
  </section>
</template>
