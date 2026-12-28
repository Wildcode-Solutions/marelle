<script setup lang="ts">
import { nextTick, onMounted, ref, useId } from "vue";

import AppIcon from "@/components/AppIcon.vue";

/** Fenêtre d’édition. Elle demande sa fermeture ; le parent décide (et peut demander confirmation). */
defineProps<{ title: string; subtitle?: string; wide?: boolean }>();
const emit = defineEmits<{ close: []; submit: [] }>();

const titleId = useId();
const dialog = ref<HTMLDialogElement | null>(null);
let pressedBackdrop = false;

onMounted(() => dialog.value?.showModal());

function onPointerDown(event: PointerEvent): void {
  pressedBackdrop = event.target === event.currentTarget;
}

function onBackdropClick(): void {
  // Une sélection de texte relâchée hors de la fenêtre ne doit pas la fermer.
  if (pressedBackdrop) emit("close");
}

/** Le navigateur peut fermer la fenêtre de force (geste retour) : on la rouvre si le parent la garde. */
async function onNativeClose(): Promise<void> {
  emit("close");
  await nextTick();
  if (dialog.value && !dialog.value.open) dialog.value.showModal();
}
</script>

<template>
  <dialog
    ref="dialog"
    class="overlay"
    :aria-labelledby="titleId"
    @pointerdown="onPointerDown"
    @click.self="onBackdropClick"
    @keydown.esc.prevent="emit('close')"
    @cancel.prevent="emit('close')"
    @close="onNativeClose"
  >
    <form class="sheet" :class="{ 'sheet--wide': wide }" @submit.prevent="emit('submit')">
      <header class="sheet__head">
        <div>
          <h2 :id="titleId" tabindex="-1" autofocus>{{ title }}</h2>
          <p v-if="subtitle">{{ subtitle }}</p>
        </div>
        <button class="icon-btn" type="button" aria-label="Fermer" @click="emit('close')">
          <AppIcon name="close" />
        </button>
      </header>
      <slot />
      <footer class="sheet__actions"><slot name="actions" /></footer>
    </form>
  </dialog>
</template>
