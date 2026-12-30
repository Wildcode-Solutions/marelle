<script lang="ts">
/** Tracés 24 × 24, au trait, pour toute l’interface. */
const icons = {
  alert: ["M12 4 2.8 19.5h18.4L12 4Z", "M12 10v4.5", "M12 17.2v.1"],
  archive: ["M4 4.5h16v4H4z", "M5.5 8.5v11h13v-11", "M10 12.5h4"],
  "arrow-left": ["M19 12H5", "m11 6-6 6 6 6"],
  "arrow-right": ["M5 12h14", "m13 6 6 6-6 6"],
  book: ["M12 6.5C10 5 7 4.5 3.5 4.7v13.5c3.5-.2 6.5.3 8.5 1.8 2-1.5 5-2 8.5-1.8V4.7C17 4.5 14 5 12 6.5Z", "M12 6.5V20"],
  calendar: ["M4 6h16v14H4z", "M4 10.5h16", "M8.5 3.5V7", "M15.5 3.5V7"],
  chart: ["M5 20v-6", "M12 20V5", "M19 20v-9"],
  check: ["m5 12.5 4.5 4.5L19 7"],
  chevron: ["m9 5 7 7-7 7"],
  close: ["m6 6 12 12", "M18 6 6 18"],
  dice: ["M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4Z", "M8.5 8.5v.1", "M15.5 8.5v.1", "M12 12v.1", "M8.5 15.5v.1", "M15.5 15.5v.1"],
  down: ["M12 5v14", "m6 13 6 6 6-6"],
  eye: ["M2.5 12S5.8 5.5 12 5.5 21.5 12 21.5 12 18.2 18.5 12 18.5 2.5 12 2.5 12Z", "M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z"],
  "eye-off": ["M3.5 3.5l17 17", "M10.6 6.1A8.6 8.6 0 0 1 12 5.5c6.2 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3.2 4", "M6.4 7.4A16 16 0 0 0 2.5 12S5.8 18.5 12 18.5a8.4 8.4 0 0 0 4-1", "M9.9 9.9a2.5 2.5 0 0 0 3.2 3.2"],
  flag: ["M6 21V4", "M6 5h12l-2.5 4L18 13H6"],
  flame: ["M12 3c.5 3.5 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2 1-3.5 2-4.5.3 1.5 1 2.3 2 2.5C10 9 10.5 5.5 12 3Z"],
  home: ["m4 11 8-7 8 7", "M6 9.5V20h12V9.5", "M10 20v-5.5h4V20"],
  lock: ["M6 11h12v9H6z", "M8.5 11V8a3.5 3.5 0 0 1 7 0v3"],
  logout: ["M10 4.5H5v15h5", "M14 8l4 4-4 4", "M18 12H9.5"],
  marelle: ["M9 16h6v5H9z", "M6 10.5h6V16H6z", "M12 10.5h6V16h-6z", "M9 5.5h6v5H9z"],
  pencil: ["m4 20 1-4.5L16 4.5l3.5 3.5L8.5 19 4 20Z", "m13.5 7 3.5 3.5"],
  plus: ["M12 5v14", "M5 12h14"],
  refresh: ["M19.5 12a7.5 7.5 0 1 1-2.2-5.3L20 9.3", "M20 4.5v4.8h-4.8"],
  search: ["M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Z", "m15.5 15.5 4.5 4.5"],
  shield: ["M12 3.5 5 6v5.5c0 4 2.8 7 7 9 4.2-2 7-5 7-9V6l-7-2.5Z", "m9 11.8 2.2 2.2 4-4.2"],
  sparkle: ["M11 4c.7 4.5 2.5 6.3 7 7-4.5.7-6.3 2.5-7 7-.7-4.5-2.5-6.3-7-7 4.5-.7 6.3-2.5 7-7Z", "M18.5 16v4", "M16.5 18h4"],
  star: ["m12 4 2.5 5.2 5.5.8-4 4 1 5.7-5-2.7-5 2.7 1-5.7-4-4 5.5-.8L12 4Z"],
  target: ["M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z", "M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z"],
  trash: ["M4.5 7h15", "M9 7V4.5h6V7", "m6.5 7 .8 13h9.4l.8-13", "M10 11v5.5", "M14 11v5.5"],
  trophy: ["M7 4h10v5a5 5 0 0 1-10 0V4Z", "M7 6H4.5c0 2.5.8 4 2.8 4.5", "M17 6h2.5c0 2.5-.8 4-2.8 4.5", "M12 14v4", "M8.5 20.5h7L14.5 18h-5l-1 2.5Z"],
  up: ["M12 19V5", "m6 11 6-6 6 6"],
  user: ["M12 4.5a3.75 3.75 0 1 0 0 7.5 3.75 3.75 0 0 0 0-7.5Z", "M4.5 20c.8-3.7 3.6-5.5 7.5-5.5s6.7 1.8 7.5 5.5"],
} as const;

export type IconName = keyof typeof icons;
</script>

<script setup lang="ts">
withDefaults(defineProps<{ name: IconName; size?: number; stroke?: number }>(), {
  size: 24,
  stroke: 2,
});
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="stroke"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path v-for="path in icons[name]" :key="path" :d="path" />
  </svg>
</template>
