<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { useRoute } from "vue-router";

import AppIcon from "@/components/AppIcon.vue";
import CompletionCelebration from "@/components/CompletionCelebration.vue";
import QuestionExercise from "@/components/exercise/QuestionExercise.vue";
import MarelleTrack from "@/components/MarelleTrack.vue";
import { api, ApiError } from "@/services/api";
import { tileStatesFrom } from "@/services/marelle";
import { markWidgetDone } from "@/services/widget";
import type {
  DailyChallenge,
  DailyChallengeAnswerResponse,
  DailyChallengeQuestion,
  QuestionSubmission,
} from "@/types/domain";

const route = useRoute();
const challenge = ref<DailyChallenge | null>(null);
const answers = ref<Record<string, boolean>>({});
const currentIndex = ref(0);
const submission = ref<QuestionSubmission | null>(null);
const feedback = ref<DailyChallengeAnswerResponse["feedback"] | null>(null);
const continueButton = ref<HTMLButtonElement | null>(null);
const isLoading = ref(true);
const isStarting = ref(false);
const isAnswering = ref(false);
const isFinishing = ref(false);
const isAdvancing = ref(false);
const isAutoContinuePending = ref(false);
const displayedScore = ref(0);
const showCompletionCelebration = ref(false);
const errorMessage = ref("");
let questionStartedAt = performance.now();
let celebrationTimer: number | undefined;
let scoreAnimationFrame: number | undefined;
let autoContinueTimer: number | undefined;

const AUTO_CONTINUE_DELAY = 3_000;

const currentQuestion = computed<DailyChallengeQuestion | null>(() =>
  challenge.value?.questions[currentIndex.value] ?? null,
);
const isCompleted = computed(() => challenge.value?.participation.status === "completed");
const isPlaying = computed(() => challenge.value?.participation.status === "in_progress");
const tiles = computed(() =>
  tileStatesFrom(
    challenge.value?.questions.map((question) => question.id) ?? [],
    answers.value,
    isPlaying.value ? (currentQuestion.value?.id ?? null) : null,
  ),
);
const score = computed(() => challenge.value?.participation.score ?? 0);
const total = computed(() => challenge.value?.participation.totalQuestions ?? 0);
const streak = computed(() => challenge.value?.participation.currentStreak ?? 0);
const teacherComment = computed(() => {
  const ratio = total.value === 0 ? 0 : score.value / total.value;
  if (ratio === 1) return "Excellent, sans une faute !";
  if (ratio >= 0.6) return "Très bon travail !";
  if (ratio >= 0.4) return "C’est en bonne voie.";
  return "Relis tes erreurs, ça va venir.";
});

function messageFrom(error: unknown): string {
  return error instanceof ApiError ? error.message : "Une erreur inattendue est survenue.";
}

function initializeProgress(value: DailyChallenge): void {
  answers.value = Object.fromEntries(
    value.participation.answers.map((answer) => [answer.questionId, answer.isCorrect]),
  );
  const unansweredIndex = value.questions.findIndex(
    (question) => !Object.prototype.hasOwnProperty.call(answers.value, question.id),
  );
  currentIndex.value = unansweredIndex >= 0 ? unansweredIndex : Math.max(0, value.questions.length - 1);
  feedback.value = null;
  submission.value = null;
  questionStartedAt = performance.now();
}

async function loadChallenge(): Promise<void> {
  isLoading.value = true;
  errorMessage.value = "";
  try {
    challenge.value = (await api.dailyChallenge.current()).challenge;
    if (challenge.value) {
      initializeProgress(challenge.value);
      displayedScore.value = challenge.value.participation.score ?? 0;
    }
    if (
      challenge.value?.participation.status === "available" &&
      route.query.start === "1"
    ) {
      await startChallenge();
    }
  } catch (error) {
    errorMessage.value = messageFrom(error);
  } finally {
    isLoading.value = false;
  }
}

function animateScore(target: number): void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    displayedScore.value = target;
    return;
  }

  const duration = 1_000;
  const delay = 350;
  const startedAt = performance.now();
  const tick = (now: number): void => {
    const elapsed = Math.max(0, now - startedAt - delay);
    const progress = Math.min(1, elapsed / duration);
    const easedProgress = 1 - Math.pow(1 - progress, 3);
    displayedScore.value = Math.round(target * easedProgress);
    if (progress < 1) scoreAnimationFrame = window.requestAnimationFrame(tick);
  };

  scoreAnimationFrame = window.requestAnimationFrame(tick);
}

async function celebrateCompletion(value: DailyChallenge): Promise<void> {
  window.clearTimeout(celebrationTimer);
  if (scoreAnimationFrame !== undefined) window.cancelAnimationFrame(scoreAnimationFrame);
  displayedScore.value = 0;
  showCompletionCelebration.value = true;
  await nextTick();
  animateScore(value.participation.score ?? 0);
  celebrationTimer = window.setTimeout(() => {
    showCompletionCelebration.value = false;
  }, 2_600);
}

async function startChallenge(): Promise<void> {
  isStarting.value = true;
  errorMessage.value = "";
  try {
    challenge.value = (await api.dailyChallenge.start()).challenge;
    if (!challenge.value) throw new Error("La Marelle publiée est introuvable.");
    initializeProgress(challenge.value);
  } catch (error) {
    errorMessage.value = messageFrom(error);
  } finally {
    isStarting.value = false;
  }
}

function submitForm(): void {
  if (feedback.value) void continueChallenge();
  else void submitAnswer();
}

async function submitAnswer(): Promise<void> {
  if (
    isAnswering.value ||
    !submission.value ||
    !challenge.value?.participation.attemptId ||
    !currentQuestion.value
  ) {
    return;
  }
  isAnswering.value = true;
  errorMessage.value = "";
  try {
    const response = await api.dailyChallenge.answer({
      attemptId: challenge.value.participation.attemptId,
      questionId: currentQuestion.value.id,
      ...submission.value,
      responseTimeMs: Math.max(0, Math.round(performance.now() - questionStartedAt)),
    });
    feedback.value = response.feedback;
    answers.value = {
      ...answers.value,
      [currentQuestion.value.id]: response.feedback.isCorrect,
    };
    if (response.feedback.isCorrect) scheduleAutoContinue();
    await nextTick();
    continueButton.value?.focus({ preventScroll: true });
  } catch (error) {
    errorMessage.value = messageFrom(error);
  } finally {
    isAnswering.value = false;
  }
}

function cancelAutoContinue(): void {
  window.clearTimeout(autoContinueTimer);
  autoContinueTimer = undefined;
  isAutoContinuePending.value = false;
}

function scheduleAutoContinue(): void {
  cancelAutoContinue();
  isAutoContinuePending.value = true;
  autoContinueTimer = window.setTimeout(() => {
    void continueChallenge();
  }, AUTO_CONTINUE_DELAY);
}

/** Place le lecteur d’écran et le clavier au début de la nouvelle question. */
function focusQuestion(): void {
  document.getElementById("exercise-title")?.focus({ preventScroll: true });
}

async function finishChallenge(): Promise<void> {
  const attemptId = challenge.value?.participation.attemptId;
  if (!attemptId) return;
  isFinishing.value = true;
  errorMessage.value = "";
  try {
    const completedChallenge = (await api.dailyChallenge.finish(attemptId)).challenge;
    challenge.value = completedChallenge;
    if (completedChallenge) {
      initializeProgress(completedChallenge);
      markWidgetDone(completedChallenge);
      await celebrateCompletion(completedChallenge);
    }
  } catch (error) {
    errorMessage.value = messageFrom(error);
  } finally {
    isFinishing.value = false;
  }
}

async function continueChallenge(): Promise<void> {
  cancelAutoContinue();
  if (isAdvancing.value || !challenge.value || !currentQuestion.value) return;
  isAdvancing.value = true;
  const nextIndex = challenge.value.questions.findIndex(
    (question, index) =>
      index > currentIndex.value &&
      !Object.prototype.hasOwnProperty.call(answers.value, question.id),
  );
  if (nextIndex < 0) {
    await finishChallenge();
    isAdvancing.value = false;
    return;
  }
  currentIndex.value = nextIndex;
  feedback.value = null;
  submission.value = null;
  errorMessage.value = "";
  questionStartedAt = performance.now();
  window.scrollTo({ top: 0 });
  await nextTick();
  isAdvancing.value = false;
}

function durationLabel(seconds: number | null): string {
  if (seconds === null) return "—";
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return minutes > 0 ? `${minutes} min ${remainingSeconds.toString().padStart(2, "0")}` : `${remainingSeconds} s`;
}

onMounted(loadChallenge);
onBeforeUnmount(() => {
  cancelAutoContinue();
  window.clearTimeout(celebrationTimer);
  if (scoreAnimationFrame !== undefined) window.cancelAnimationFrame(scoreAnimationFrame);
});
</script>

<template>
  <div class="play">
    <CompletionCelebration v-if="showCompletionCelebration" />

    <header class="play__header">
      <RouterLink class="icon-btn" to="/" aria-label="Quitter et revenir à l’accueil">
        <AppIcon name="close" />
      </RouterLink>
      <MarelleTrack v-if="isPlaying" :tiles="tiles" />
      <strong v-else>Marelle du jour</strong>
    </header>

    <div v-if="isLoading" class="play__body" aria-live="polite">
      <span class="skeleton" style="height: 28px; width: 40%"></span>
      <span class="skeleton" style="height: 72px"></span>
      <span v-for="index in 3" :key="index" class="skeleton" style="height: 60px"></span>
      <span class="sr-only">Chargement de la Marelle</span>
    </div>

    <div v-else-if="errorMessage && !challenge" class="empty empty--page">
      <AppIcon name="alert" :size="40" />
      <h1>La Marelle n’a pas pu s’ouvrir</h1>
      <p>{{ errorMessage }}</p>
      <div class="empty__actions">
        <button class="btn btn--primary" type="button" @click="loadChallenge">Réessayer</button>
      </div>
    </div>

    <section v-else-if="!challenge" class="empty empty--page">
      <AppIcon name="calendar" :size="40" />
      <h1>Pas encore de Marelle aujourd’hui</h1>
      <p>Reviens un peu plus tard pour découvrir le défi commun.</p>
      <div class="empty__actions">
        <RouterLink class="btn" to="/">Retour à l’accueil</RouterLink>
      </div>
    </section>

    <section v-else-if="isCompleted" class="result" aria-labelledby="result-title">
      <div class="result__sheet seyes">
        <p class="result__comment hand">{{ teacherComment }}</p>
        <p class="result__score" :aria-label="`Score : ${score} sur ${total}`">
          <span aria-hidden="true">{{ displayedScore }}<small>/{{ total }}</small></span>
        </p>
      </div>
      <h1 id="result-title">Marelle terminée</h1>
      <MarelleTrack :tiles="tiles" size="large" :replay="showCompletionCelebration" />
      <dl class="result__facts">
        <div>
          <dt>Temps</dt>
          <dd>{{ durationLabel(challenge.participation.durationSeconds) }}</dd>
        </div>
        <div>
          <dt>Série</dt>
          <dd>{{ streak }} jour{{ streak > 1 ? "s" : "" }}</dd>
        </div>
      </dl>
      <div class="result__actions">
        <RouterLink class="btn btn--primary btn--block" to="/">Retour à l’accueil</RouterLink>
        <RouterLink v-if="score < total" class="btn btn--block" to="/progression#erreurs">
          Revoir mes erreurs
        </RouterLink>
      </div>
    </section>

    <section v-else-if="challenge.participation.status === 'available'" class="result">
      <MarelleTrack :tiles="tiles" size="large" />
      <h1>{{ challenge.title }}</h1>
      <p class="muted">
        {{ challenge.questionCount }} questions, les mêmes pour tous les élèves aujourd’hui.
        Tu n’as qu’un seul essai.
      </p>
      <p v-if="errorMessage" class="notice notice--error" role="alert">{{ errorMessage }}</p>
      <div class="result__actions">
        <button
          class="btn btn--primary btn--block"
          type="button"
          :disabled="isStarting"
          @click="startChallenge"
        >
          {{ isStarting ? "Préparation…" : "Commencer" }}
        </button>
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
                {{ feedback.isCorrect ? "Bien joué, une case de plus !" : "Pas cette fois" }}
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
            :class="[
              feedback.isCorrect ? 'btn--success' : 'btn--wrong',
              { 'btn--auto': isAutoContinuePending },
            ]"
            type="submit"
            :disabled="isFinishing || isAdvancing"
          >
            {{ isFinishing ? "Calcul du résultat…" : "Continuer" }}
          </button>
        </div>
      </footer>
    </form>
  </div>
</template>
