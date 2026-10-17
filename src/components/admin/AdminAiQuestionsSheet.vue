<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

import { answerSummary, kindLabels } from "@/components/admin/questionSummary";
import { api, ApiError } from "@/services/api";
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

function messageFrom(error: unknown): string {
  return error instanceof ApiError ? error.message : "Une erreur inattendue est survenue.";
}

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
    if (isMounted) errorMessage.value = messageFrom(error);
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
    }, puis une erreur : ${messageFrom(error)}`;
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
  <Teleport to="body">
    <div class="admin-editor-overlay" @click.self="close" @keydown.esc="close">
      <section
        class="admin-editor admin-editor--wide ai-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-sheet-title"
      >
        <div class="admin-editor-heading">
          <div>
            <p class="eyebrow">{{ theme.title }}</p>
            <h2 id="ai-sheet-title"><span aria-hidden="true">✨</span> Questions magiques</h2>
          </div>
          <button
            class="icon-button"
            type="button"
            aria-label="Fermer"
            :disabled="isSaving"
            @click="close"
          >×</button>
        </div>

        <div v-if="isGenerating" class="ai-sheet__waiting" role="status" aria-live="polite">
          <span class="ai-sheet__wand" aria-hidden="true">✨</span>
          <strong>{{ waitingMessages[waitingIndex] }}</strong>
          <p>
            Mistral prépare 10 questions sur « {{ theme.title }} »
            ({{ theme.subject.name }}, {{ theme.schoolLevel.label }}). Cela prend en général
            20 à 40 secondes.
          </p>
          <div class="ai-sheet__skeletons" aria-hidden="true">
            <span v-for="index in 3" :key="index" class="skeleton"></span>
          </div>
        </div>

        <template v-else>
          <p v-if="errorMessage" class="form-error" role="alert">{{ errorMessage }}</p>

          <template v-if="proposals.length > 0">
            <div class="ai-sheet__summary">
              <p>
                <strong>{{ keptProposals.length }} / {{ proposals.length }}</strong> questions
                gardées. Touche une question pour la garder ou la retirer.
                <template v-if="rejectedCount > 0">
                  {{ rejectedCount }} proposition{{ rejectedCount > 1 ? "s" : "" }}
                  invalide{{ rejectedCount > 1 ? "s" : "" }} ou en double
                  {{ rejectedCount > 1 ? "ont été écartées" : "a été écartée" }}.
                </template>
              </p>
              <button class="text-button" type="button" :disabled="isSaving" @click="toggleAll">
                {{ allKept ? "Tout retirer" : "Tout garder" }}
              </button>
            </div>

            <ol class="ai-proposals">
              <li v-for="(proposal, index) in proposals" :key="proposal.id">
                <button
                  class="ai-proposal"
                  :class="{ 'ai-proposal--discarded': !proposal.keep }"
                  type="button"
                  role="checkbox"
                  :aria-checked="proposal.keep"
                  :disabled="isSaving"
                  @click="proposal.keep = !proposal.keep"
                >
                  <span class="ai-proposal__check" aria-hidden="true">
                    {{ proposal.keep ? "✓" : "" }}
                  </span>
                  <span class="ai-proposal__body">
                    <span class="admin-question-badges">
                      <span>{{ index + 1 }} · {{ kindLabels[proposal.question.kind] }}</span>
                      <span class="admin-difficulty" :aria-label="`Difficulté ${proposal.question.difficulty} sur 5`">
                        <span
                          v-for="level in 5"
                          :key="level"
                          :class="{ 'admin-difficulty--on': level <= proposal.question.difficulty }"
                        ></span>
                      </span>
                    </span>
                    <strong>{{ proposal.question.prompt }}</strong>
                    <span
                      v-if="proposal.question.kind === 'multiple_choice'"
                      class="ai-proposal__choices"
                    >
                      <span
                        v-for="choice in proposal.question.choices"
                        :key="choice.label"
                        :class="{ 'ai-proposal__choice--correct': choice.isCorrect }"
                      >
                        {{ choice.isCorrect ? "✓" : "✗" }} {{ choice.label }}
                      </span>
                    </span>
                    <span
                      v-else-if="answerSummary(proposal.question)"
                      class="admin-question-answer"
                    >
                      <span aria-hidden="true">✓</span>
                      {{ answerSummary(proposal.question) }}
                    </span>
                    <small v-if="proposal.question.explanation">
                      {{ proposal.question.explanation }}
                    </small>
                  </span>
                </button>
              </li>
            </ol>

            <p class="admin-help">
              Les questions sont ajoutées en <strong>brouillon</strong> : relis-les et
              modifie-les si besoin avant de les publier.
            </p>
          </template>
        </template>

        <div class="admin-form-actions">
          <button
            class="secondary-button"
            type="button"
            :disabled="isGenerating || isSaving"
            @click="generate"
          >
            ↻ Régénérer
          </button>
          <button
            class="primary-button admin-primary-button"
            type="button"
            :disabled="isGenerating || isSaving || keptProposals.length === 0"
            @click="addKept"
          >
            <template v-if="isSaving">Ajout {{ savedCount }} / {{ keptProposals.length }}…</template>
            <template v-else>
              Ajouter {{ keptProposals.length }} question{{ keptProposals.length > 1 ? "s" : "" }}
            </template>
          </button>
        </div>
      </section>
    </div>
  </Teleport>
</template>
