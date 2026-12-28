<script setup lang="ts">
import { reactive, ref } from "vue";

import AdminSheet from "@/components/admin/AdminSheet.vue";
import AppIcon from "@/components/AppIcon.vue";
import { api, errorText } from "@/services/api";
import type {
  AdminAnswerChoice,
  AdminQuestion,
  AdminQuestionInput,
  AdminQuestionItem,
  QuestionKind,
  QuestionStatus,
} from "@/types/domain";
import { isChoiceKind, isStructuredKind, kindOptions } from "./questionSummary";

const MAX_DISTRACTORS = 6;

const props = defineProps<{
  theme: { id: string; title: string };
  /** Question à modifier, ou null pour en créer une. */
  question: AdminQuestion | null;
}>();
const emit = defineEmits<{ close: []; saved: [question: AdminQuestion] }>();

const statusOptions: Array<[QuestionStatus, string]> = [
  ["draft", "Brouillon"],
  ["published", "Publiée"],
  ["archived", "Archivée"],
];

const form = reactive({
  kind: props.question?.kind ?? ("multiple_choice" as QuestionKind),
  prompt: props.question?.prompt ?? "",
  explanation: props.question?.explanation ?? "",
  expectedAnswer: props.question?.expectedAnswer ?? "",
  acceptedAnswers: [...(props.question?.acceptedAnswers ?? [])],
  distractors: [...(props.question?.distractors ?? [])],
  numericTolerance: props.question?.numericTolerance ?? null,
  answerUnit: props.question?.answerUnit ?? "",
  difficulty: props.question?.difficulty ?? 1,
  xpReward: props.question?.xpReward ?? 10,
  status: props.question?.status ?? ("draft" as QuestionStatus),
  choices:
    props.question?.choices.map(({ label, isCorrect }) => ({ label, isCorrect })) ??
    defaultChoices("multiple_choice"),
  items: (props.question?.items ?? []).map((item) => ({
    prompt: item.prompt,
    answer: item.answer,
    acceptedAnswers: [...item.acceptedAnswers],
  })),
});
const isSaving = ref(false);
const errorMessage = ref("");
const initialState = JSON.stringify(form);

function defaultChoices(kind: QuestionKind): AdminAnswerChoice[] {
  if (kind === "true_false") {
    return [
      { label: "Vrai", isCorrect: true },
      { label: "Faux", isCorrect: false },
    ];
  }
  if (kind === "multiple_choice") {
    return [
      { label: "", isCorrect: true },
      { label: "", isCorrect: false },
    ];
  }
  return [];
}

function emptyItem(): AdminQuestionItem {
  return { prompt: "", answer: "", acceptedAnswers: [] };
}

function minimumItems(kind: QuestionKind): number {
  return kind === "fill_in_blank" ? 1 : 2;
}

function maximumItems(kind: QuestionKind): number {
  return kind === "fill_in_blank" ? 6 : 8;
}

function hasAnswerContent(): boolean {
  return (
    Boolean(form.expectedAnswer.trim()) ||
    [...form.acceptedAnswers, ...form.distractors].some((answer) => answer.trim()) ||
    (form.kind === "multiple_choice" && form.choices.some((choice) => choice.label.trim())) ||
    form.items.some((item) => item.prompt.trim() || item.answer.trim())
  );
}

function selectKind(kind: QuestionKind): void {
  if (kind === form.kind) return;
  if (
    hasAnswerContent() &&
    !window.confirm("Changer de type efface les réponses déjà saisies. Continuer ?")
  ) {
    return;
  }
  form.kind = kind;
  form.choices = defaultChoices(kind);
  form.items = isStructuredKind(kind) ? Array.from({ length: minimumItems(kind) }, emptyItem) : [];
  form.expectedAnswer = "";
  form.acceptedAnswers = [];
  form.distractors = [];
  form.numericTolerance = kind === "numeric" ? 0 : null;
  form.answerUnit = "";
}

function removeChoice(index: number): void {
  form.choices.splice(index, 1);
  if (form.choices[0] && form.choices.every((choice) => !choice.isCorrect)) {
    form.choices[0].isCorrect = true;
  }
}

function moveItem(index: number, direction: -1 | 1): void {
  const target = index + direction;
  [form.items[index], form.items[target]] = [form.items[target]!, form.items[index]!];
}

function close(): void {
  if (
    JSON.stringify(form) !== initialState &&
    !window.confirm("Abandonner les modifications non enregistrées ?")
  ) {
    return;
  }
  emit("close");
}

async function save(): Promise<void> {
  if (isSaving.value) return;
  isSaving.value = true;
  errorMessage.value = "";
  const isNumeric = form.kind === "numeric";
  const input: AdminQuestionInput = {
    themeId: props.theme.id,
    kind: form.kind,
    prompt: form.prompt,
    explanation: form.explanation,
    expectedAnswer: isNumeric ? form.expectedAnswer : null,
    acceptedAnswers: isNumeric ? form.acceptedAnswers : [],
    distractors: form.kind === "fill_in_blank" ? form.distractors : [],
    numericTolerance: isNumeric ? form.numericTolerance : null,
    answerUnit: isNumeric ? form.answerUnit : null,
    difficulty: form.difficulty,
    xpReward: form.xpReward,
    status: form.status,
    choices: isChoiceKind(form.kind) ? form.choices : [],
    items: isStructuredKind(form.kind) ? form.items : [],
  };
  try {
    const response = props.question
      ? await api.admin.updateQuestion(props.question.id, input)
      : await api.admin.createQuestion(input);
    emit("saved", response.question);
  } catch (error) {
    errorMessage.value = errorText(error);
  } finally {
    isSaving.value = false;
  }
}
</script>

<template>
  <AdminSheet
    :title="question ? 'Modifier la question' : 'Nouvelle question'"
    :subtitle="theme.title"
    wide
    @close="close"
    @submit="save"
  >
    <fieldset class="field">
      <legend class="field-legend">Type d’exercice</legend>
      <div class="chips" role="radiogroup" aria-label="Type d’exercice">
        <button
          v-for="[value, label] in kindOptions"
          :key="value"
          type="button"
          role="radio"
          :aria-checked="form.kind === value"
          @click="selectKind(value)"
        >{{ label }}</button>
      </div>
    </fieldset>

    <label class="field">
      <span>{{ form.kind === "fill_in_blank" ? "Phrase à compléter" : "Question" }}</span>
      <textarea
        v-model="form.prompt"
        required
        minlength="3"
        maxlength="500"
        rows="3"
        :placeholder="form.kind === 'fill_in_blank' ? 'La capitale de la France est {{1}}.' : undefined"
      ></textarea>
      <small v-if="form.kind === 'fill_in_blank'">
        Écris <code v-pre>{{1}}</code>, puis <code v-pre>{{2}}</code>, à l’endroit de chaque trou.
      </small>
    </label>

    <fieldset v-if="isChoiceKind(form.kind)" class="field">
      <legend class="field-legend">Réponses</legend>
      <small>Coche la ou les bonnes réponses.</small>
      <div v-for="(choice, index) in form.choices" :key="index" class="answer-row">
        <input v-model="choice.isCorrect" type="checkbox" :aria-label="`La réponse ${index + 1} est correcte`" />
        <input
          v-model="choice.label"
          required
          maxlength="120"
          :readonly="form.kind === 'true_false'"
          :aria-label="`Réponse ${index + 1}`"
        />
        <button
          v-if="form.kind === 'multiple_choice'"
          class="icon-btn"
          type="button"
          :disabled="form.choices.length <= 2"
          :aria-label="`Supprimer la réponse ${index + 1}`"
          @click="removeChoice(index)"
        ><AppIcon name="trash" :size="20" /></button>
      </div>
      <button
        v-if="form.kind === 'multiple_choice' && form.choices.length < 6"
        class="link-btn"
        type="button"
        @click="form.choices.push({ label: '', isCorrect: false })"
      ><AppIcon name="plus" :size="16" /> Ajouter une réponse</button>
    </fieldset>

    <template v-else-if="form.kind === 'numeric'">
      <fieldset class="field">
        <legend class="field-legend">Bonne réponse</legend>
        <div class="answer-row">
          <input v-model="form.expectedAnswer" required maxlength="200" inputmode="decimal" placeholder="12,5" aria-label="Bonne réponse" />
        </div>
        <div v-for="(_, index) in form.acceptedAnswers" :key="index" class="answer-row">
          <input
            v-model="form.acceptedAnswers[index]"
            required
            maxlength="200"
            inputmode="decimal"
            :aria-label="`Autre valeur acceptée ${index + 1}`"
          />
          <button
            class="icon-btn"
            type="button"
            :aria-label="`Supprimer la valeur ${index + 1}`"
            @click="form.acceptedAnswers.splice(index, 1)"
          ><AppIcon name="trash" :size="20" /></button>
        </div>
        <button
          v-if="form.acceptedAnswers.length < 10"
          class="link-btn"
          type="button"
          @click="form.acceptedAnswers.push('')"
        ><AppIcon name="plus" :size="16" /> Accepter une autre valeur</button>
      </fieldset>
      <div class="form-grid">
        <label class="field">
          <span>Écart toléré</span>
          <input v-model.number="form.numericTolerance" type="number" min="0" max="1000000000" step="any" required />
        </label>
        <label class="field">
          <span>Unité (facultatif)</span>
          <input v-model="form.answerUnit" maxlength="30" placeholder="cm, kg, %" />
        </label>
      </div>
    </template>

    <fieldset v-if="isStructuredKind(form.kind)" class="field">
      <legend class="field-legend">
        <template v-if="form.kind === 'fill_in_blank'">Mots à placer</template>
        <template v-else-if="form.kind === 'ordering'">Éléments, dans le bon ordre</template>
        <template v-else>Paires à associer</template>
      </legend>
      <template v-for="(item, index) in form.items" :key="index">
        <div class="answer-row" :class="{ 'answer-row--pair': form.kind === 'matching' }">
          <span class="answer-row__rank">{{ index + 1 }}</span>
          <input
            v-if="form.kind === 'matching'"
            v-model="item.prompt"
            required
            maxlength="200"
            :aria-label="`Élément ${index + 1}`"
          />
          <input
            v-model="item.answer"
            required
            maxlength="300"
            :aria-label="form.kind === 'matching' ? `Réponse associée à l’élément ${index + 1}` : `Réponse ${index + 1}`"
          />
          <template v-if="form.kind === 'ordering'">
            <button
              class="icon-btn icon-btn--small"
              type="button"
              :disabled="index === 0"
              :aria-label="`Monter l’élément ${index + 1}`"
              @click="moveItem(index, -1)"
            ><AppIcon name="up" :size="18" /></button>
            <button
              class="icon-btn icon-btn--small"
              type="button"
              :disabled="index === form.items.length - 1"
              :aria-label="`Descendre l’élément ${index + 1}`"
              @click="moveItem(index, 1)"
            ><AppIcon name="down" :size="18" /></button>
          </template>
          <button
            class="icon-btn"
            type="button"
            :disabled="form.items.length <= minimumItems(form.kind)"
            :aria-label="`Supprimer l’élément ${index + 1}`"
            @click="form.items.splice(index, 1)"
          ><AppIcon name="trash" :size="20" /></button>
        </div>
        <template v-if="form.kind === 'fill_in_blank'">
          <div
            v-for="(_, variant) in item.acceptedAnswers"
            :key="variant"
            class="answer-row answer-row--variant"
          >
            <input
              v-model="item.acceptedAnswers[variant]"
              required
              maxlength="200"
              placeholder="Autre réponse acceptée"
              :aria-label="`Variante ${variant + 1} du trou ${index + 1}`"
            />
            <button
              class="icon-btn"
              type="button"
              :aria-label="`Supprimer la variante ${variant + 1} du trou ${index + 1}`"
              @click="item.acceptedAnswers.splice(variant, 1)"
            ><AppIcon name="trash" :size="20" /></button>
          </div>
          <button
            v-if="item.acceptedAnswers.length < 5"
            class="link-btn answer-row--variant"
            type="button"
            @click="item.acceptedAnswers.push('')"
          >Accepter une variante pour le trou {{ index + 1 }}</button>
        </template>
      </template>
      <button
        v-if="form.items.length < maximumItems(form.kind)"
        class="link-btn"
        type="button"
        @click="form.items.push(emptyItem())"
      >
        <AppIcon name="plus" :size="16" />
        {{ form.kind === "fill_in_blank" ? "Ajouter un trou" : form.kind === "matching" ? "Ajouter une paire" : "Ajouter un élément" }}
      </button>
    </fieldset>

    <fieldset v-if="form.kind === 'fill_in_blank'" class="field">
      <legend class="field-legend">Mots pièges</legend>
      <small>
        Ils se mélangent aux bonnes réponses dans la banque de mots. Sans mot piège, Marelle en
        emprunte à d’autres phrases de la même matière.
      </small>
      <div v-for="(_, index) in form.distractors" :key="index" class="answer-row">
        <input v-model="form.distractors[index]" required maxlength="60" :aria-label="`Mot piège ${index + 1}`" />
        <button
          class="icon-btn"
          type="button"
          :aria-label="`Supprimer le mot piège ${index + 1}`"
          @click="form.distractors.splice(index, 1)"
        ><AppIcon name="trash" :size="20" /></button>
      </div>
      <button
        v-if="form.distractors.length < MAX_DISTRACTORS"
        class="link-btn"
        type="button"
        @click="form.distractors.push('')"
      ><AppIcon name="plus" :size="16" /> Ajouter un mot piège</button>
    </fieldset>

    <label class="field">
      <span>Explication, affichée après une erreur</span>
      <textarea v-model="form.explanation" maxlength="1000" rows="3"></textarea>
    </label>

    <div class="form-grid">
      <fieldset class="field">
        <legend class="field-legend">Difficulté</legend>
        <div class="segmented" role="radiogroup" aria-label="Difficulté">
          <button
            v-for="value in 5"
            :key="value"
            type="button"
            role="radio"
            :aria-checked="form.difficulty === value"
            @click="form.difficulty = value"
          >{{ value }}</button>
        </div>
      </fieldset>
      <label class="field">
        <span>Récompense en XP</span>
        <input v-model.number="form.xpReward" type="number" inputmode="numeric" min="1" max="100" required />
      </label>
      <fieldset class="field">
        <legend class="field-legend">Statut</legend>
        <div class="segmented" role="radiogroup" aria-label="Statut">
          <button
            v-for="[value, label] in statusOptions"
            :key="value"
            type="button"
            role="radio"
            :aria-checked="form.status === value"
            @click="form.status = value"
          >{{ label }}</button>
        </div>
      </fieldset>
    </div>

    <p v-if="errorMessage" class="notice notice--error" role="alert">{{ errorMessage }}</p>

    <template #actions>
      <button class="btn" type="button" @click="close">Annuler</button>
      <button class="btn btn--primary" type="submit" :disabled="isSaving">
        {{ isSaving ? "Enregistrement…" : "Enregistrer" }}
      </button>
    </template>
  </AdminSheet>
</template>
