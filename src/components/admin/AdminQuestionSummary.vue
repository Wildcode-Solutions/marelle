<script setup lang="ts">
import AppIcon from "@/components/AppIcon.vue";
import { isChoiceKind, kindLabels, promptParts, type SummarizedQuestion } from "./questionSummary";

/** Une question avec sa correction, lisible d’un coup d’œil. Uniquement des `span` : elle vit dans des boutons. */
defineProps<{ question: SummarizedQuestion; explained?: boolean }>();
</script>

<template>
  <span class="summary">
    <span class="summary__meta">
      <span>{{ kindLabels[question.kind] }}</span>
      <span class="difficulty" role="img" :aria-label="`Difficulté ${question.difficulty} sur 5`">
        <i v-for="level in 5" :key="level" :class="{ 'is-on': level <= question.difficulty }"></i>
      </span>
      <slot />
    </span>

    <strong class="summary__prompt">
      <template v-for="(part, index) in promptParts(question.prompt)" :key="index">
        <span v-if="part.blank !== null" class="summary__blank">{{
          question.items[part.blank - 1]?.answer ?? "……"
        }}</span>
        <template v-else>{{ part.text }}</template>
      </template>
    </strong>

    <span v-if="isChoiceKind(question.kind)" class="summary__choices">
      <span v-for="choice in question.choices" :key="choice.label" :class="{ 'is-right': choice.isCorrect }">
        <AppIcon v-if="choice.isCorrect" name="check" :size="16" :stroke="3" />
        <span v-if="choice.isCorrect" class="sr-only">Bonne réponse :</span>
        {{ choice.label }}
      </span>
    </span>
    <span v-else-if="question.kind === 'numeric'" class="summary__choices">
      <span
        v-for="answer in [question.expectedAnswer, ...question.acceptedAnswers].filter(Boolean)"
        :key="answer ?? ''"
        class="is-right"
      >
        <AppIcon name="check" :size="16" :stroke="3" /> {{ answer }} {{ question.answerUnit }}
      </span>
    </span>
    <span v-else-if="question.kind === 'matching'" class="summary__pairs">
      <span v-for="item in question.items" :key="item.prompt">
        {{ item.prompt }} <AppIcon name="arrow-right" :size="14" /> <b>{{ item.answer }}</b>
      </span>
    </span>
    <span v-else-if="question.kind === 'ordering'" class="summary__pairs">
      <span v-for="(item, index) in question.items" :key="index">{{ index + 1 }}. <b>{{ item.answer }}</b></span>
    </span>
    <span v-else-if="question.distractors.length" class="summary__note">
      Mots pièges : {{ question.distractors.join(", ") }}
    </span>

    <span v-if="explained && question.explanation" class="summary__note">{{ question.explanation }}</span>
  </span>
</template>
