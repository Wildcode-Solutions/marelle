<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

import AdminQuestionSummary from "@/components/admin/AdminQuestionSummary.vue";
import AdminSheet from "@/components/admin/AdminSheet.vue";
import AppIcon from "@/components/AppIcon.vue";
import { api, errorText } from "@/services/api";
import type { AdminGeneratedQuestion, AdminTheme } from "@/types/domain";

interface Proposal {
  id: number;
  question: AdminGeneratedQuestion;
  keep: boolean;
}

const props = defineProps<{ theme: AdminTheme }>();
const emit = defineEmits<{ close: []; added: [count: number] }>();

const waitingMessages = [
  "Mistral lit le thème…",
  "Rédaction des questions…",
  "Vérification des réponses…",
  "Presque prêt…",
];

const proposals = ref<Proposal[]>([]);
const rejectedCount = ref(0);
const isGenerating = ref(false);
const isSaving = ref(false);
const savedCount = ref(0);
const errorMessage = ref("");
const waitingIndex = ref(0);
let waitingTimer: ReturnType<typeof setInterval> | undefined;
let isMounted = true;
let nextProposalId = 0;

const keptProposals = computed(() => proposals.value.filter((proposal) => proposal.keep));
const allKept = computed(
  () => proposals.value.length > 0 && keptProposals.value.length === proposals.value.length,
);

async function generate(): Promise<void> {
  if (
    keptProposals.value.length > 0 &&
    !window.confirm("Remplacer les questions proposées par une nouvelle série ?")
  ) {
    return;
  }
  isGenerating.value = true;
  errorMessage.value = "";
  waitingIndex.value = 0;
  waitingTimer = setInterval(() => {
    waitingIndex.value = Math.min(waitingIndex.value + 1, waitingMessages.length - 1);
  }, 6000);
  try {
    const response = await api.admin.generateQuestions(props.theme.id);
    if (!isMounted) return;
    proposals.value = response.questions.map((question) => ({
      id: nextProposalId++,
      question,
      keep: true,
    }));
    rejectedCount.value = response.rejectedCount;
  } catch (error) {
    if (isMounted) errorMessage.value = errorText(error);
  } finally {
    clearInterval(waitingTimer);
    isGenerating.value = false;
  }
}

function toggleAll(): void {
  const keep = !allKept.value;
  for (const proposal of proposals.value) proposal.keep = keep;
}

async function addKept(): Promise<void> {
  const toSave = keptProposals.value;
  if (toSave.length === 0) return;
  isSaving.value = true;
  savedCount.value = 0;
  errorMessage.value = "";
  const saved = new Set<number>();
  try {
    // Une question à la fois : la même validation que la saisie manuelle s’applique à chacune.
    for (const proposal of toSave) {
      await api.admin.createQuestion({ ...proposal.question, themeId: props.theme.id });
      saved.add(proposal.id);
      savedCount.value += 1;
    }
    emit("added", saved.size);
    emit("close");
  } catch (error) {
    // On retire ce qui a déjà été ajouté pour éviter les doublons au prochain essai.
    proposals.value = proposals.value.filter((proposal) => !saved.has(proposal.id));
    errorMessage.value = `${saved.size} question${saved.size > 1 ? "s" : ""} ajoutée${
      saved.size > 1 ? "s" : ""
    }, puis une erreur : ${errorText(error)}`;
    if (saved.size > 0) emit("added", saved.size);
  } finally {
    isSaving.value = false;
  }
}

function close(): void {
  if (isSaving.value) return;
  if (
    keptProposals.value.length > 0 &&
    !window.confirm("Fermer sans ajouter les questions proposées ?")
  ) {
    return;
  }
  emit("close");
}

onMounted(generate);
onBeforeUnmount(() => {
  isMounted = false;
  clearInterval(waitingTimer);
});
</script>

<template>
  <AdminSheet title="Questions générées" :subtitle="theme.title" wide @close="close" @submit="addKept">
    <div v-if="isGenerating" class="stack" role="status" aria-live="polite">
      <div class="empty">
        <AppIcon name="sparkle" :size="40" />
        <h3>{{ waitingMessages[waitingIndex] }}</h3>
        <p>
          Mistral écrit dix questions de {{ theme.subject.name }} pour le niveau
          {{ theme.schoolLevel.label }}. Cela prend en général 20 à 40 secondes.
        </p>
      </div>
      <span v-for="index in 3" :key="index" class="skeleton" style="height: 84px" aria-hidden="true"></span>
    </div>

    <template v-else>
      <p v-if="errorMessage" class="notice notice--error" role="alert">{{ errorMessage }}</p>
      <template v-if="proposals.length > 0">
        <div class="admin-head">
          <p class="muted">
            Décoche ce que tu ne veux pas garder. Le reste part en brouillon, à relire avant publication.
            <template v-if="rejectedCount > 0">
              {{ rejectedCount }} proposition{{ rejectedCount > 1 ? "s invalides ou en double ont été écartées" : " invalide ou en double a été écartée" }}.
            </template>
          </p>
          <button class="link-btn" type="button" :disabled="isSaving" @click="toggleAll">
            {{ allKept ? "Tout décocher" : "Tout cocher" }}
          </button>
        </div>
        <ol class="review review--framed">
          <li v-for="proposal in proposals" :key="proposal.id" :class="{ 'is-selected': proposal.keep }">
            <label>
              <input v-model="proposal.keep" type="checkbox" :disabled="isSaving" />
              <AdminQuestionSummary :question="proposal.question" explained />
            </label>
          </li>
        </ol>
      </template>
    </template>

    <template #actions>
      <button class="btn" type="button" :disabled="isGenerating || isSaving" @click="generate">
        <AppIcon name="refresh" :size="18" /> Recommencer
      </button>
      <button
        class="btn btn--primary"
        type="submit"
        :disabled="isGenerating || isSaving || keptProposals.length === 0"
      >
        <template v-if="isSaving">Ajout {{ savedCount }} sur {{ keptProposals.length }}…</template>
        <template v-else>Ajouter {{ keptProposals.length }} question{{ keptProposals.length > 1 ? "s" : "" }}</template>
      </button>
    </template>
  </AdminSheet>
</template>
