<script setup lang="ts">
import { computed } from "vue";

import AppIcon from "@/components/AppIcon.vue";
import BlankExercise from "@/components/exercise/BlankExercise.vue";
import ChoiceExercise from "@/components/exercise/ChoiceExercise.vue";
import MatchingExercise from "@/components/exercise/MatchingExercise.vue";
import OrderingExercise from "@/components/exercise/OrderingExercise.vue";
import TextExercise from "@/components/exercise/TextExercise.vue";
import type { DailyChallengeQuestion, QuestionSubmission } from "@/types/domain";

const props = defineProps<{
  disabled: boolean;
  question: DailyChallengeQuestion;
  /** Résultat une fois la réponse corrigée, sinon null. */
  isCorrect: boolean | null;
}>();

const emit = defineEmits<{
  /** La réponse prête à envoyer, ou null tant qu’elle est incomplète. */
  change: [answer: QuestionSubmission | null];
}>();

const exercises = {
  multiple_choice: { component: ChoiceExercise, instruction: "Choisis la bonne réponse" },
  true_false: { component: ChoiceExercise, instruction: "Vrai ou faux ?" },
  numeric: { component: TextExercise, instruction: "Écris le résultat" },
  short_answer: { component: TextExercise, instruction: "Écris ta réponse" },
  fill_in_blank: { component: BlankExercise, instruction: "Complète la phrase" },
  ordering: { component: OrderingExercise, instruction: "Remets dans l’ordre" },
  matching: { component: MatchingExercise, instruction: "Associe les paires" },
};
const exercise = computed(() => exercises[props.question.kind]);

function update(answer: Partial<QuestionSubmission> | null): void {
  emit("change", answer && {
    answerChoiceId: null,
    answerText: null,
    blankAnswers: null,
    matches: null,
    orderedItemIds: null,
    ...answer,
  });
}
</script>

<template>
  <section class="exercise" aria-labelledby="exercise-title">
    <div class="exercise__meta">
      <p>{{ exercise.instruction }}</p>
      <span
        class="difficulty"
        role="img"
        :aria-label="`Difficulté ${question.difficulty} sur 5`"
        :title="`Difficulté ${question.difficulty} sur 5`"
      >
        <i v-for="level in 5" :key="level" :class="{ 'is-on': level <= question.difficulty }"></i>
      </span>
    </div>
    <p v-if="question.themeTitle" class="exercise__theme">
      <AppIcon name="shield" :size="16" /> Thème : {{ question.themeTitle }} (visible des admins)
    </p>
    <h1
      id="exercise-title"
      :class="{ 'sr-only': question.kind === 'fill_in_blank' }"
      tabindex="-1"
    >
      {{ question.kind === "fill_in_blank" ? "Complète la phrase" : question.prompt }}
    </h1>
    <component
      :is="exercise.component"
      :question="question"
      :disabled="disabled"
      :is-correct="isCorrect"
      @change="update"
    />
  </section>
</template>
