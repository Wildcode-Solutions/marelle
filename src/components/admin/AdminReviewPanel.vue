<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";

import AdminQuestionForm from "@/components/admin/AdminQuestionForm.vue";
import AdminQuestionSummary from "@/components/admin/AdminQuestionSummary.vue";
import AppIcon from "@/components/AppIcon.vue";
import { api, errorText } from "@/services/api";
import { showToast } from "@/services/toast";
import type { AdminQuestion } from "@/types/domain";

interface DraftGroup {
  themeId: string;
  title: string;
  icon: string;
  subtitle: string;
  questions: AdminQuestion[];
}

const emit = defineEmits<{ changed: [] }>();

const route = useRoute();
const router = useRouter();

const questions = ref<AdminQuestion[]>([]);
const total = ref(0);
const selectedIds = ref(new Set<string>());
const editedQuestion = ref<AdminQuestion | null>(null);
const isLoading = ref(true);
const isApplying = ref(false);
const errorMessage = ref("");

const themeId = computed(() => (typeof route.query.theme === "string" ? route.query.theme : null));

const groups = computed(() => {
  const byTheme = new Map<string, DraftGroup>();
  for (const question of questions.value) {
    const group = byTheme.get(question.themeId) ?? {
      themeId: question.themeId,
      title: question.themeTitle,
      icon: question.subject.icon,
      subtitle: `${question.subject.name}, ${question.schoolLevelLabel}`,
      questions: [],
    };
    group.questions.push(question);
    byTheme.set(question.themeId, group);
  }
  return [...byTheme.values()];
});

const selectedCount = computed(() => selectedIds.value.size);

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count > 1 ? many : one}`;
}

function selectedIn(list: AdminQuestion[]): number {
  return list.filter((question) => selectedIds.value.has(question.id)).length;
}

function toggle(questionId: string): void {
  if (!selectedIds.value.delete(questionId)) selectedIds.value.add(questionId);
}

/** Sélectionne toute la liste, ou la vide si elle est déjà entièrement sélectionnée. */
function toggleAll(list: AdminQuestion[]): void {
  const select = selectedIn(list) < list.length;
  for (const { id } of list) {
    if (select) selectedIds.value.add(id);
    else selectedIds.value.delete(id);
  }
}

async function load(): Promise<void> {
  const requestedTheme = themeId.value;
  isLoading.value = true;
  errorMessage.value = "";
  try {
    const response = await api.admin.drafts(requestedTheme);
    if (requestedTheme !== themeId.value) return;
    questions.value = response.questions;
    total.value = response.total;
    selectedIds.value = new Set();
  } catch (error) {
    errorMessage.value = errorText(error);
  } finally {
    isLoading.value = false;
  }
}

async function apply(status: "published" | "archived"): Promise<void> {
  const ids = [...selectedIds.value];
  if (ids.length === 0 || isApplying.value) return;
  isApplying.value = true;
  errorMessage.value = "";
  try {
    await api.admin.updateQuestionsStatus(ids, status);
    questions.value = questions.value.filter((question) => !selectedIds.value.has(question.id));
    total.value -= ids.length;
    selectedIds.value = new Set();
    showToast(
      status === "published"
        ? `${plural(ids.length, "question validée", "questions validées")}.`
        : `${plural(ids.length, "question archivée", "questions archivées")}.`,
      { label: "Annuler", run: () => undo(ids) },
    );
    emit("changed");
    if (questions.value.length === 0 && total.value > 0) await load();
  } catch (error) {
    errorMessage.value = errorText(error);
  } finally {
    isApplying.value = false;
  }
}

async function undo(ids: string[]): Promise<void> {
  try {
    await api.admin.updateQuestionsStatus(ids, "draft");
    emit("changed");
    await load();
  } catch (error) {
    errorMessage.value = errorText(error);
  }
}

function onSaved(question: AdminQuestion): void {
  editedQuestion.value = null;
  if (question.status === "draft") {
    questions.value = questions.value.map((item) => (item.id === question.id ? question : item));
  } else {
    questions.value = questions.value.filter((item) => item.id !== question.id);
    selectedIds.value.delete(question.id);
    total.value -= 1;
    emit("changed");
  }
  showToast("Question enregistrée.");
}

watch(themeId, load, { immediate: true });
</script>

<template>
  <section class="stack" aria-labelledby="review-title">
    <header class="admin-head">
      <div>
        <h2 id="review-title">À valider</h2>
        <p v-if="!isLoading && total > 0" class="muted">
          {{ plural(total, "brouillon") }}{{ total > questions.length ? `, les ${questions.length} premiers affichés` : "" }}.
          Une question validée peut entrer dans une Marelle.
        </p>
      </div>
      <button v-if="questions.length" class="btn btn--small" type="button" @click="toggleAll(questions)">
        {{ selectedIn(questions) === questions.length ? "Tout décocher" : "Tout cocher" }}
      </button>
    </header>

    <p v-if="themeId && !isLoading" class="notice">
      <span>Seul le thème « {{ questions[0]?.themeTitle ?? "choisi" }} » est affiché.</span>
      <button class="link-btn notice__action" type="button" @click="router.replace({ query: { tab: 'review' } })">
        Voir tous les thèmes
      </button>
    </p>
    <p v-if="errorMessage" class="notice notice--error" role="alert">{{ errorMessage }}</p>

    <template v-if="isLoading">
      <span v-for="index in 4" :key="index" class="skeleton" style="height: 120px"></span>
      <span class="sr-only" aria-live="polite">Chargement des brouillons</span>
    </template>

    <div v-else-if="questions.length === 0 && !errorMessage" class="card empty">
      <AppIcon name="check" :size="40" />
      <h3>Tout est relu</h3>
      <p>Les prochains brouillons, écrits à la main ou générés, arriveront ici.</p>
    </div>

    <section v-for="group in groups" :key="group.themeId" class="card review" :aria-label="group.title">
      <label class="review__group">
        <input
          type="checkbox"
          :checked="selectedIn(group.questions) === group.questions.length"
          :indeterminate="selectedIn(group.questions) > 0 && selectedIn(group.questions) < group.questions.length"
          @change="toggleAll(group.questions)"
        />
        <span aria-hidden="true">{{ group.icon }}</span>
        <span class="review__title">
          <strong>{{ group.title }}</strong>
          <small>{{ group.subtitle }}</small>
        </span>
        <span class="pill">{{ group.questions.length }}</span>
      </label>
      <ul>
        <li v-for="question in group.questions" :key="question.id" :class="{ 'is-selected': selectedIds.has(question.id) }">
          <label>
            <input type="checkbox" :checked="selectedIds.has(question.id)" @change="toggle(question.id)" />
            <AdminQuestionSummary :question="question" explained />
          </label>
          <button
            class="icon-btn"
            type="button"
            :aria-label="`Modifier la question : ${question.prompt}`"
            @click="editedQuestion = question"
          ><AppIcon name="pencil" :size="20" /></button>
        </li>
      </ul>
    </section>

    <div v-if="selectedCount > 0" class="action-bar">
      <strong aria-live="polite">{{ plural(selectedCount, "cochée") }}</strong>
      <button class="btn btn--small" type="button" :disabled="isApplying" @click="apply('archived')">
        <AppIcon name="archive" :size="18" /> Archiver
      </button>
      <button class="btn btn--small btn--primary" type="button" :disabled="isApplying" @click="apply('published')">
        <AppIcon name="check" :size="18" :stroke="3" /> Valider
      </button>
    </div>

    <AdminQuestionForm
      v-if="editedQuestion"
      :key="editedQuestion.id"
      :theme="{ id: editedQuestion.themeId, title: editedQuestion.themeTitle }"
      :question="editedQuestion"
      @close="editedQuestion = null"
      @saved="onSaved"
    />
  </section>
</template>
