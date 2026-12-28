<script setup lang="ts">
import { computed } from "vue";

import AppIcon from "@/components/AppIcon.vue";
import type { TileState } from "@/services/marelle";

const props = defineProps<{
  tiles: TileState[];
  size?: "small" | "large";
}>();

const stateLabels: Record<TileState, string> = {
  active: "en cours",
  correct: "réussie",
  future: "à venir",
  missed: "ratée",
};

/** Comme dans la cour, les cases 3 et 4 se franchissent côte à côte. */
const columns = computed(() => {
  const numbered = props.tiles.map((state, index) => ({ number: index + 1, state }));
  return numbered.length >= 4
    ? [[numbered[0]!], [numbered[1]!], [numbered[2]!, numbered[3]!], ...numbered.slice(4).map((tile) => [tile])]
    : numbered.map((tile) => [tile]);
});
const isFinished = computed(() =>
  props.tiles.length > 0 && props.tiles.every((state) => state === "correct" || state === "missed"),
);
</script>

<template>
  <div class="marelle" :class="{ 'marelle--large': size === 'large' }">
    <span class="marelle__end marelle__end--earth" aria-hidden="true">Terre</span>
    <ol class="marelle__path" aria-label="Cases de la marelle">
      <li v-for="(column, index) in columns" :key="index" class="marelle__column">
        <span
          v-for="tile in column"
          :key="tile.number"
          class="marelle__tile"
          :class="`marelle__tile--${tile.state}`"
        >
          <span class="sr-only">Case {{ tile.number }} : {{ stateLabels[tile.state] }}</span>
          <AppIcon v-if="tile.state === 'correct'" name="check" :size="20" :stroke="3" />
          <AppIcon v-else-if="tile.state === 'missed'" name="close" :size="20" :stroke="3" />
          <span v-else aria-hidden="true">{{ tile.number }}</span>
          <i v-if="tile.state === 'active'" class="marelle__palet" aria-hidden="true"></i>
        </span>
      </li>
    </ol>
    <span
      class="marelle__end marelle__end--sky"
      :class="{ 'marelle__end--reached': isFinished }"
      aria-hidden="true"
    >Ciel</span>
  </div>
</template>
