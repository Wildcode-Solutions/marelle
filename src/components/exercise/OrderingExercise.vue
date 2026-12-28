<script setup lang="ts">
import { computed, nextTick, ref } from "vue";

import { elementRegistry, slideFrom } from "@/services/motion";
import type { DailyChallengeQuestion, QuestionSubmission } from "@/types/domain";

const props = defineProps<{
  disabled: boolean;
  isCorrect: boolean | null;
  question: DailyChallengeQuestion;
}>();
const emit = defineEmits<{ change: [answer: Partial<QuestionSubmission> | null] }>();

const orderedIds = ref<string[]>([]);
const placedElements = elementRegistry<string>();
const poolElements = elementRegistry<string>();

const slots = computed(() =>
  props.question.orderingItems.map((_, index) => {
    const id = orderedIds.value[index];
    return props.question.orderingItems.find((item) => item.id === id) ?? null;
  }),
);

async function toggle(id: string): Promise<void> {
  const isPlaced = orderedIds.value.includes(id);
  const origin = (isPlaced ? placedElements : poolElements).get(id)?.getBoundingClientRect();
  orderedIds.value = isPlaced
    ? orderedIds.value.filter((orderedId) => orderedId !== id)
    : [...orderedIds.value, id];
  emit(
    "change",
    orderedIds.value.length === props.question.orderingItems.length
      ? { orderedItemIds: [...orderedIds.value] }
      : null,
  );
  await nextTick();
  if (origin) slideFrom((isPlaced ? poolElements : placedElements).get(id), origin);
}
</script>

<template>
  <div
    class="ordering"
    :class="{ 'is-correct': isCorrect === true, 'is-wrong': isCorrect === false }"
  >
    <ol class="ordering__slots" aria-label="Ton classement">
      <li v-for="(item, index) in slots" :key="index">
        <span class="ordering__rank" aria-hidden="true">{{ index + 1 }}</span>
        <button
          v-if="item"
          :ref="(element) => placedElements.set(item.id, element)"
          class="word"
          type="button"
          :disabled="disabled"
          :aria-label="`${item.label}, en position ${index + 1}. Appuie pour retirer.`"
          @click="toggle(item.id)"
        >{{ item.label }}</button>
        <span v-else class="sr-only">Vide</span>
      </li>
    </ol>
    <div class="word-bank" role="group" aria-label="Éléments à placer dans l’ordre">
      <span v-for="item in question.orderingItems" :key="item.id" class="word-bank__slot">
        <span class="word word--ghost" aria-hidden="true">{{ item.label }}</span>
        <button
          v-if="!orderedIds.includes(item.id)"
          :ref="(element) => poolElements.set(item.id, element)"
          class="word"
          type="button"
          :disabled="disabled"
          @click="toggle(item.id)"
        >{{ item.label }}</button>
      </span>
    </div>
  </div>
</template>
