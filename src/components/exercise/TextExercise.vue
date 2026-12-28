<script setup lang="ts">
import { ref, watch } from "vue";

import type { DailyChallengeQuestion, QuestionSubmission } from "@/types/domain";

defineProps<{ disabled: boolean; isCorrect: boolean | null; question: DailyChallengeQuestion }>();
const emit = defineEmits<{ change: [answer: Partial<QuestionSubmission> | null] }>();

const text = ref("");
watch(text, (value) => {
  const answerText = value.trim();
  emit("change", answerText ? { answerText } : null);
});
</script>

<template>
  <label
    class="written"
    :class="{ 'is-correct': isCorrect === true, 'is-wrong': isCorrect === false }"
  >
    <span class="sr-only">Ta réponse</span>
    <input
      v-model="text"
      type="text"
      maxlength="300"
      autocomplete="off"
      autocapitalize="off"
      :inputmode="question.kind === 'numeric' ? 'decimal' : 'text'"
      :disabled="disabled"
      :placeholder="question.kind === 'numeric' ? '0' : 'Ta réponse'"
    />
    <span v-if="question.answerUnit" class="written__unit">{{ question.answerUnit }}</span>
  </label>
</template>
