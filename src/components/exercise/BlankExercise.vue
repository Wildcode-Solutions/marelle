<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";

import { elementRegistry, slideFrom } from "@/services/motion";
import type { DailyChallengeQuestion, QuestionSubmission } from "@/types/domain";

const props = defineProps<{
  disabled: boolean;
  isCorrect: boolean | null;
  question: DailyChallengeQuestion;
}>();
const emit = defineEmits<{ change: [answer: Partial<QuestionSubmission> | null] }>();

const usesWordBank = props.question.wordBank.length > 0;
/** Texte situé avant chaque trou, puis texte final. */
const segments = computed(() =>
  props.question.prompt
    .split(/\{\{\d+\}\}/)
    // Un liant invisible évite qu’un point ou une virgule passe seul à la ligne après un trou.
    .map((segment, index) => (index > 0 && /^[^\s]/.test(segment) ? `\u2060${segment}` : segment)),
);

/** Pour chaque trou, la position du mot choisi dans la banque (un mot peut y figurer deux fois). */
const placedWords = ref<Array<number | null>>(
  Array.from({ length: props.question.blankCount }, () => null),
);
const typedWords = ref<string[]>(Array.from({ length: props.question.blankCount }, () => ""));
const selectedGap = ref<number | null>(null);
/** Mot affiché dans chaque trou, et mots encore disponibles dans la banque. */
const gapElements = elementRegistry<number>();
const wordElements = elementRegistry<number>();
const announcement = ref("");

const activeGap = computed(() => {
  if (props.disabled) return null;
  if (selectedGap.value !== null) return selectedGap.value;
  const firstEmpty = placedWords.value.indexOf(null);
  return firstEmpty >= 0 ? firstEmpty : null;
});

function wordIn(gap: number): string {
  const word = placedWords.value[gap];
  return word === null || word === undefined ? "" : props.question.wordBank[word]!;
}

async function placeWord(word: number): Promise<void> {
  const gap = activeGap.value;
  const origin = wordElements.get(word)?.getBoundingClientRect();
  if (gap === null || !origin || placedWords.value.includes(word)) return;
  placedWords.value[gap] = word;
  selectedGap.value = null;
  announcement.value = `« ${props.question.wordBank[word]} » placé dans le trou ${gap + 1}.`;
  await nextTick();
  slideFrom(gapElements.get(gap), origin);
}

async function selectGap(gap: number): Promise<void> {
  const word = placedWords.value[gap];
  selectedGap.value = gap;
  if (word === null || word === undefined) return;
  const origin = gapElements.get(gap)?.getBoundingClientRect();
  placedWords.value[gap] = null;
  announcement.value = `Trou ${gap + 1} vidé.`;
  await nextTick();
  if (origin) slideFrom(wordElements.get(word), origin);
}

watch(
  [placedWords, typedWords],
  () => {
    const blankAnswers = usesWordBank
      ? placedWords.value.map((_, gap) => wordIn(gap))
      : typedWords.value.map((word) => word.trim());
    emit("change", blankAnswers.every(Boolean) ? { blankAnswers } : null);
  },
  { deep: true },
);
</script>

<template>
  <div
    class="blanks"
    :class="{ 'is-correct': isCorrect === true, 'is-wrong': isCorrect === false }"
  >
    <p class="blanks__sentence">
      <template v-for="(segment, index) in segments" :key="index">
        <template v-if="index > 0">
          <button
            v-if="usesWordBank"
            class="gap"
            :class="{ 'gap--filled': wordIn(index - 1), 'gap--active': activeGap === index - 1 }"
            type="button"
            :disabled="disabled"
            :aria-label="wordIn(index - 1)
              ? `Trou ${index} : ${wordIn(index - 1)}. Appuie pour retirer le mot.`
              : `Trou ${index}, vide`"
            @click="selectGap(index - 1)"
          ><span
            v-if="wordIn(index - 1)"
            :ref="(element) => gapElements.set(index - 1, element)"
            class="word"
          >{{ wordIn(index - 1) }}</span></button>
          <input
            v-else
            v-model="typedWords[index - 1]"
            class="gap gap--typed"
            type="text"
            maxlength="200"
            autocomplete="off"
            autocapitalize="off"
            :spellcheck="false"
            :size="Math.max(8, (typedWords[index - 1]?.length ?? 0) + 1)"
            :disabled="disabled"
            :aria-label="`Trou ${index}`"
          />
        </template>
        <span>{{ segment }}</span>
      </template>
    </p>

    <div v-if="usesWordBank" class="word-bank" role="group" aria-label="Mots à placer">
      <span v-for="(word, index) in question.wordBank" :key="index" class="word-bank__slot">
        <span class="word word--ghost" aria-hidden="true">{{ word }}</span>
        <button
          v-if="!placedWords.includes(index)"
          :ref="(element) => wordElements.set(index, element)"
          class="word"
          type="button"
          :disabled="disabled || activeGap === null"
          @click="placeWord(index)"
        >{{ word }}</button>
      </span>
    </div>
    <p v-else class="muted">Écris le mot qui manque directement dans la phrase.</p>
    <p class="sr-only" role="status">{{ announcement }}</p>
  </div>
</template>
