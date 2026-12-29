<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue";

import AppIcon from "@/components/AppIcon.vue";
import QuestionExercise from "@/components/exercise/QuestionExercise.vue";
import MarelleTrack from "@/components/MarelleTrack.vue";
import { api, ApiError } from "@/services/api";
import { tileStatesFrom } from "@/services/marelle";
import type { DailyChallengeAnswerResponse, QuestionSubmission, ReviewResponse } from "@/types/domain";

const session = ref<ReviewResponse | null>(null);
const answers = ref<Record<string, boolean>>({});
const currentIndex = ref(0);
const submission = ref<QuestionSubmission | null>(null);
const feedback = ref<DailyChallengeAnswerResponse["feedback"] | null>(null);
const continueButton = ref<HTMLButtonElement | null>(null);
const isLoading = ref(true);
const isAnswering = ref(false);
const errorMessage = ref("");

const currentQuestion = computed(() => session.value?.questions[currentIndex.value] ?? null);
const total = computed(() => session.value?.questions.length ?? 0);
const score = computed(() => Object.values(answers.value).filter(Boolean).length);
const tiles = computed(() =>
  tileStatesFrom(
    session.value?.questions.map((question) => question.id) ?? [],
    answers.value,
    currentQuestion.value?.id ?? null,
  ),
);
// Une séance est limitée à dix questions : il peut en rester pour la suivante.
const remaining = computed(() => (session.value?.dueCount ?? 0) - total.value);

function plural(count: number, word: string): string {
  return `${count} ${word}${count > 1 ? "s" : ""}`;
}

function messageFrom(error: unknown): string {
  return error instanceof ApiError ? error.message : "Une erreur inattendue est survenue.";
}

async function loadSession(): Promise<void> {
  isLoading.value = true;
  errorMessage.value = "";
  try {
    session.value = await api.review.current();
    answers.value = {};
    currentIndex.value = 0;
    feedback.value = null;
    submission.value = null;
  } catch (error) {
    errorMessage.value = messageFrom(error);
  } finally {
    isLoading.value = false;
  }
}

async function submitAnswer(): Promise<void> {
  const question = currentQuestion.value;
  if (isAnswering.value || !submission.value || !question) return;
  isAnswering.value = true;
  errorMessage.value = "";
  try {
    const response = await api.review.answer({ questionId: question.id, ...submission.value });
    feedback.value = response.feedback;
    answers.value = { ...answers.value, [question.id]: response.feedback.isCorrect };
    await nextTick();
    continueButton.value?.focus({ preventScroll: true });
  } catch (error) {
    errorMessage.value = messageFrom(error);
  } finally {
    isAnswering.value = false;
  }
}

function continueSession(): void {
  currentIndex.value += 1;
  feedback.value = null;
  submission.value = null;
  errorMessage.value = "";
  window.scrollTo({ top: 0 });
}

function submitForm(): void {
  if (feedback.value) continueSession();
  else void submitAnswer();
}

/** Place le lecteur d’écran et le clavier au début de la nouvelle question. */
function focusQuestion(): void {
  document.getElementById("exercise-title")?.focus({ preventScroll: true });
}

onMounted(loadSession);
</script>

<template>
  <div class="play">
    <header class="play__header">
      <RouterLink class="icon-btn" to="/progression" aria-label="Quitter et revenir à mes progrès">
        <AppIcon name="close" />
      </RouterLink>
      <MarelleTrack v-if="currentQuestion" :tiles="tiles" />
      <strong v-else>Entraînement</strong>
    </header>

    <div v-if="isLoading" class="play__body" aria-live="polite">
      <span class="skeleton" style="height: 28px; width: 40%"></span>
      <span class="skeleton" style="height: 72px"></span>
      <span v-for="index in 3" :key="index" class="skeleton" style="height: 60px"></span>
      <span class="sr-only">Chargement de l’entraînement</span>
    </div>

    <div v-else-if="!session" class="empty empty--page">
      <AppIcon name="alert" :size="40" />
      <h1>L’entraînement n’a pas pu s’ouvrir</h1>
      <p>{{ errorMessage }}</p>
      <div class="empty__actions">
        <button class="btn btn--primary" type="button" @click="loadSession">Réessayer</button>
      </div>
    </div>

    <section v-else-if="!total" class="empty empty--page">
      <AppIcon name="check" :size="40" />
      <h1>Rien à retravailler aujourd’hui</h1>
      <p v-if="session.waitingCount">
        {{ plural(session.waitingCount, "question") }} à revoir un autre jour. Laisse passer une
        nuit, on retient mieux.
      </p>
      <p v-else>Les questions ratées dans tes Marelles viendront ici.</p>
      <div class="empty__actions">
        <RouterLink class="btn" to="/">Retour à l’accueil</RouterLink>
      </div>
    </section>

    <form v-else-if="currentQuestion" class="play__form" @submit.prevent="submitForm">
      <div class="play__body">
        <Transition name="hop" mode="out-in" appear @after-enter="focusQuestion">
          <QuestionExercise
            :key="currentQuestion.id"
            :question="currentQuestion"
            :disabled="isAnswering || feedback !== null"
            :is-correct="feedback?.isCorrect ?? null"
            @change="submission = $event"
          />
        </Transition>
      </div>

      <footer
        class="play__footer"
        :class="feedback && (feedback.isCorrect ? 'play__footer--correct' : 'play__footer--wrong')"
      >
        <div class="play__footer-inner">
          <div class="play__feedback" aria-live="polite">
            <template v-if="feedback">
              <p class="play__verdict">
                <AppIcon :name="feedback.isCorrect ? 'check' : 'close'" :size="22" :stroke="3" />
                {{ feedback.isCorrect ? "Bien joué, erreur effacée !" : "Elle reviendra demain" }}
              </p>
              <template v-if="!feedback.isCorrect">
                <p>Bonne réponse : <strong>{{ feedback.correctAnswer }}</strong></p>
                <p v-if="feedback.explanation">{{ feedback.explanation }}</p>
              </template>
            </template>
            <p v-if="errorMessage" class="play__error" role="alert">{{ errorMessage }}</p>
          </div>
          <button
            v-if="!feedback"
            class="btn btn--primary"
            type="submit"
            :disabled="isAnswering || !submission"
          >
            {{ isAnswering ? "Vérification…" : "Valider" }}
          </button>
          <button
            v-else
            ref="continueButton"
            class="btn"
            :class="feedback.isCorrect ? 'btn--success' : 'btn--wrong'"
            type="submit"
          >
            Continuer
          </button>
        </div>
      </footer>
    </form>

    <section v-else class="result" aria-labelledby="result-title">
      <AppIcon name="check" :size="40" />
      <h1 id="result-title">Entraînement terminé</h1>
      <p>{{ score }} sur {{ total }} réussie{{ score > 1 ? "s" : "" }}.</p>
      <p v-if="score < total" class="muted">Les questions ratées reviendront demain.</p>
      <div class="result__actions">
        <button v-if="remaining > 0" class="btn btn--primary btn--block" type="button" @click="loadSession">
          Continuer ({{ remaining }} en attente)
        </button>
        <RouterLink class="btn btn--block" to="/">Retour à l’accueil</RouterLink>
      </div>
    </section>
  </div>
</template>
