<script setup lang="ts">
import { computed, ref } from "vue";

import type { DailyChallengeQuestion, QuestionSubmission } from "@/types/domain";

const props = defineProps<{
  disabled: boolean;
  isCorrect: boolean | null;
  question: DailyChallengeQuestion;
}>();
const emit = defineEmits<{ change: [answer: Partial<QuestionSubmission> | null] }>();

/** Réponse associée à chaque élément, repérée par la position de l’élément. */
const matches = ref<Record<number, string>>({});
const selectedPosition = ref<number | null>(null);

const activePosition = computed(() => {
  if (props.disabled) return null;
  return (
    selectedPosition.value ??
    props.question.matchingPrompts.find((prompt) => !matches.value[prompt.position])?.position ??
    null
  );
});

function pairNumber(position: number): number {
  return props.question.matchingPrompts.findIndex((prompt) => prompt.position === position) + 1;
}

function positionOf(optionId: string): number | null {
  const entry = Object.entries(matches.value).find(([, id]) => id === optionId);
  return entry ? Number(entry[0]) : null;
}

function publish(): void {
  const { matchingPrompts } = props.question;
  emit(
    "change",
    matchingPrompts.every((prompt) => matches.value[prompt.position])
      ? {
          matches: matchingPrompts.map((prompt) => ({
            promptPosition: prompt.position,
            answerItemId: matches.value[prompt.position]!,
          })),
        }
      : null,
  );
}

function selectPrompt(position: number): void {
  delete matches.value[position];
  selectedPosition.value = position;
  publish();
}

function selectOption(optionId: string): void {
  const previous = positionOf(optionId);
  const target = activePosition.value;
  if (previous !== null) delete matches.value[previous];
  // Sans élément à relier, toucher une réponse déjà associée défait simplement la paire.
  if (target !== null) matches.value[target] = optionId;
  selectedPosition.value = null;
  publish();
}
</script>

<template>
  <div
    class="matching"
    :class="{ 'is-correct': isCorrect === true, 'is-wrong': isCorrect === false }"
  >
    <ul aria-label="Éléments">
      <li v-for="prompt in question.matchingPrompts" :key="prompt.position">
        <button
          class="match"
          :class="{
            'match--active': activePosition === prompt.position,
            'match--paired': matches[prompt.position],
          }"
          type="button"
          :disabled="disabled"
          :aria-pressed="activePosition === prompt.position"
          @click="selectPrompt(prompt.position)"
        >
          <span class="match__badge">{{ pairNumber(prompt.position) }}</span>
          <span>{{ prompt.label }}</span>
        </button>
      </li>
    </ul>
    <ul aria-label="Réponses à associer">
      <li v-for="option in question.matchingOptions" :key="option.id">
        <button
          class="match"
          :class="{ 'match--paired': positionOf(option.id) !== null }"
          type="button"
          :disabled="disabled"
          @click="selectOption(option.id)"
        >
          <span class="match__badge">
            <template v-if="positionOf(option.id) !== null">
              <span class="sr-only">Associé à l’élément</span>
              {{ pairNumber(positionOf(option.id)!) }}
            </template>
          </span>
          <span>{{ option.label }}</span>
        </button>
      </li>
    </ul>
  </div>
</template>
