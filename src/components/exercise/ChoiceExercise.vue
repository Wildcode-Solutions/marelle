<script setup lang="ts">
import { ref, watch } from "vue";

import type { DailyChallengeQuestion, QuestionSubmission } from "@/types/domain";

defineProps<{ disabled: boolean; isCorrect: boolean | null; question: DailyChallengeQuestion }>();
const emit = defineEmits<{ change: [answer: Partial<QuestionSubmission> | null] }>();

const selectedId = ref<string | null>(null);
watch(selectedId, (answerChoiceId) => emit("change", answerChoiceId ? { answerChoiceId } : null));
</script>

<template>
  <fieldset
    class="choices"
    :class="{ 'choices--pair': question.kind === 'true_false' }"
    :disabled="disabled"
  >
    <legend class="sr-only">Choisis une réponse</legend>
    <label
      v-for="(choice, index) in question.choices"
      :key="choice.id"
      class="choice"
      :class="{
        'is-selected': selectedId === choice.id,
        'is-correct': selectedId === choice.id && isCorrect === true,
        'is-wrong': selectedId === choice.id && isCorrect === false,
      }"
    >
      <input v-model="selectedId" class="sr-only" type="radio" :value="choice.id" name="answer" />
      <span v-if="question.kind !== 'true_false'" class="choice__key" aria-hidden="true">
        {{ String.fromCharCode(65 + index) }}
      </span>
      <span>{{ choice.label }}</span>
    </label>
  </fieldset>
</template>
