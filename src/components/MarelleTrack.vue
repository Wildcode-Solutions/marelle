<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from "vue";

import AppIcon from "@/components/AppIcon.vue";
import { isAnswered, paletSpot, type TileState } from "@/services/marelle";
import { prefersReducedMotion } from "@/services/motion";

const props = defineProps<{
  tiles: TileState[];
  size?: "small" | "large";
  /** Au montage, le palet refait tout le parcours depuis la Terre et retourne les cases en passant. */
  replay?: boolean;
}>();

const stateLabels: Record<TileState, string> = {
  active: "en cours",
  correct: "réussie",
  future: "à venir",
  missed: "ratée",
};

// Durées en millisecondes.
const HOP = 520;
const REPLAY_HOP = 340;
const REPLAY_DELAY = 250;
/** Décalage entre deux cases déjà jouées, à l’ouverture d’une Marelle entamée. */
const CASCADE_STEP = 70;
/** Après la dernière réponse, le temps de voir la case se retourner avant de filer au Ciel. */
const SKY_DELAY = 900;

/** Part d’un saut où le palet quitte le sol, puis le retrouve. */
const TAKE_OFF = 0.12;
const LANDING = 0.8;

/** Toutes les étapes listent les mêmes fonctions : sinon le navigateur interpole mal la rotation. */
const HOP_FRAMES: Keyframe[] = [
  { transform: "translateY(0) scale(1, 1) rotate(0deg)", easing: "ease-out" },
  {
    offset: TAKE_OFF,
    transform: "translateY(0) scale(1.25, 0.7) rotate(0deg)",
    easing: "cubic-bezier(0.2, 0.7, 0.4, 1)",
  },
  {
    offset: (TAKE_OFF + LANDING) / 2,
    transform: "translateY(calc(var(--tile) * -0.8)) scale(0.95, 1.1) rotate(180deg)",
    easing: "cubic-bezier(0.6, 0, 0.8, 0.3)",
  },
  { offset: LANDING, transform: "translateY(0) scale(1, 1) rotate(360deg)", easing: "ease-out" },
  { offset: 0.88, transform: "translateY(0) scale(1.35, 0.65) rotate(360deg)", easing: "ease-out" },
  { transform: "translateY(0) scale(1, 1) rotate(360deg)" },
];
const SHADOW_FRAMES: Keyframe[] = [
  { transform: "none", opacity: 1 },
  { offset: TAKE_OFF, transform: "none", opacity: 1 },
  { offset: (TAKE_OFF + LANDING) / 2, transform: "scale(0.5)", opacity: 0.4 },
  { offset: LANDING, transform: "none", opacity: 1 },
  { transform: "none", opacity: 1 },
];
const WOBBLE_FRAMES: Keyframe[] = [
  { transform: "none" },
  { transform: "rotate(-32deg)" },
  { transform: "rotate(24deg)" },
  { transform: "rotate(-14deg)" },
  { transform: "rotate(7deg)" },
  { transform: "none" },
];

/** Huit traits de stylo autour d’une case réussie. */
const BURST_PATH = Array.from({ length: 8 }, (_, index) => {
  const angle = ((index + 0.5) * Math.PI) / 4;
  const point = (radius: number): string =>
    `${(50 + radius * Math.cos(angle)).toFixed(1)} ${(50 + radius * Math.sin(angle)).toFixed(1)}`;
  return `M${point(34)}L${point(48)}`;
}).join("");

const root = useTemplateRef<HTMLElement>("root");
const palet = useTemplateRef<HTMLElement>("palet");
const stone = useTemplateRef<HTMLElement>("stone");
const shadow = useTemplateRef<HTMLElement>("shadow");

const reducedMotion = prefersReducedMotion();
const answeredAtMount = props.tiles.map(isAnswered);
const finishedAtMount = paletSpot(props.tiles) === props.tiles.length;
const paletTransform = ref("");
/** Délai avant que le palet touche sa case : l’effet d’arrivée l’attend. */
const arrival = ref(0);

/** Comme dans la cour, les cases 3 et 4 se franchissent côte à côte. */
const columns = computed(() => {
  const numbered = props.tiles.map((state, index) => ({
    number: index + 1,
    state,
    delay: flipDelay(index),
    hasBurst: state === "correct" && (props.replay || !answeredAtMount[index]),
  }));
  return numbered.length >= 4
    ? [[numbered[0]!], [numbered[1]!], [numbered[2]!, numbered[3]!], ...numbered.slice(4).map((tile) => [tile])]
    : numbered.map((tile) => [tile]);
});
const spot = computed(() => paletSpot(props.tiles));
const isFinished = computed(() => props.tiles.length > 0 && spot.value === props.tiles.length);

/** Une case jouée sous les yeux de l’élève se retourne tout de suite ; les autres, en cascade. */
function flipDelay(index: number): number {
  if (reducedMotion || !answeredAtMount[index]) return 0;
  return props.replay ? REPLAY_DELAY + REPLAY_HOP * (index + LANDING) : CASCADE_STEP * index;
}

/** Position du palet : le coin d’une case, ou le bas de la Terre (-1) et du Ciel. */
function transformAt(index: number): string {
  const element = root.value?.querySelectorAll<HTMLElement>("[data-spot]")[index + 1];
  if (!element) return paletTransform.value;
  const isTile = index >= 0 && index < props.tiles.length;
  const x = element.offsetLeft + element.offsetWidth * (isTile ? 1 : 0.6);
  return `translate(${x}px, ${element.offsetTop + element.offsetHeight}px)`;
}

/** Fait sauter le palet d’étape en étape, de la première à la dernière. */
function hopAlong(route: number[], duration: number, delay = 0): void {
  const stops = route.map(transformAt);
  const hops = stops.length - 1;
  paletTransform.value = stops[hops]!;
  if (reducedMotion || hops < 1) return;

  arrival.value = delay + duration * (hops - 1 + LANDING);
  palet.value?.getAnimations({ subtree: true }).forEach((animation) => animation.cancel());
  const frames = stops.slice(1).flatMap((stop, index): Keyframe[] => [
    { offset: (index + TAKE_OFF) / hops, transform: stops[index]! },
    { offset: (index + LANDING) / hops, transform: stop },
  ]);
  palet.value?.animate(
    [{ transform: stops[0]! }, ...frames, { transform: stops[hops]! }],
    { duration: duration * hops, delay, fill: "backwards" },
  );
  stone.value?.animate(HOP_FRAMES, { duration, delay, iterations: hops });
  shadow.value?.animate(SHADOW_FRAMES, { duration, delay, iterations: hops });
}

/** Sur sa case, le palet fait un bond quand la réponse est juste, et vacille sinon. */
function react(isCorrect: boolean): void {
  if (reducedMotion) return;
  stone.value?.animate(isCorrect ? HOP_FRAMES : WOBBLE_FRAMES, { duration: 620 });
  if (isCorrect) shadow.value?.animate(SHADOW_FRAMES, { duration: 620 });
}

watch(
  () => props.tiles,
  (tiles, previous) => {
    const from = paletSpot(previous);
    if (spot.value !== from) {
      hopAlong([from, spot.value], HOP, isFinished.value ? SKY_DELAY : 0);
    }
    const answered = tiles.find((state, index) => isAnswered(state) && previous[index] === "active");
    if (answered) react(answered === "correct");
  },
);

// La largeur des cases change avec l’écran, et celle de la Terre avec le chargement de la police.
const resizeObserver = new ResizeObserver(() => {
  paletTransform.value = transformAt(spot.value);
});

onMounted(() => {
  if (props.replay) {
    hopAlong(Array.from({ length: spot.value + 2 }, (_, index) => index - 1), REPLAY_HOP, REPLAY_DELAY);
  } else {
    const cascade = CASCADE_STEP * answeredAtMount.filter(Boolean).length;
    hopAlong(spot.value < 0 ? [-1] : [spot.value - 1, spot.value], HOP, cascade);
  }
  if (root.value) resizeObserver.observe(root.value);
});
onBeforeUnmount(() => resizeObserver.disconnect());
</script>

<template>
  <div
    ref="root"
    class="marelle"
    :class="{ 'marelle--large': size === 'large' }"
    :style="{ '--arrival': `${arrival}ms` }"
  >
    <span class="marelle__end marelle__end--earth" data-spot aria-hidden="true">Terre</span>
    <ol class="marelle__path" aria-label="Cases de la marelle">
      <li v-for="(column, index) in columns" :key="index" class="marelle__column">
        <span
          v-for="tile in column"
          :key="tile.number"
          class="marelle__tile"
          :class="`marelle__tile--${tile.state}`"
          :style="{ '--delay': `${tile.delay}ms` }"
          data-spot
        >
          <span class="sr-only">Case {{ tile.number }} : {{ stateLabels[tile.state] }}</span>
          <span class="marelle__side" aria-hidden="true">{{ tile.number }}</span>
          <span v-if="isAnswered(tile.state)" class="marelle__side marelle__side--back" aria-hidden="true">
            <AppIcon :name="tile.state === 'correct' ? 'check' : 'close'" :size="20" :stroke="3" />
          </span>
          <svg v-if="tile.hasBurst" class="marelle__burst" viewBox="0 0 100 100" aria-hidden="true">
            <path :d="BURST_PATH" />
          </svg>
        </span>
      </li>
    </ol>
    <span
      class="marelle__end marelle__end--sky"
      :class="{ 'marelle__end--reached': isFinished }"
      data-spot
      aria-hidden="true"
    >
      Ciel
      <svg v-if="isFinished && (replay || !finishedAtMount)" class="marelle__burst" viewBox="0 0 100 100">
        <path :d="BURST_PATH" />
      </svg>
    </span>
    <span ref="palet" class="marelle__palet" :style="{ transform: paletTransform }" aria-hidden="true">
      <i ref="shadow" class="marelle__shadow"></i>
      <i ref="stone" class="marelle__stone"></i>
    </span>
  </div>
</template>
