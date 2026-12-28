<script setup lang="ts">
const colors = ["var(--blue)", "var(--red)", "var(--green)", "var(--highlight)"];

const pieces = Array.from({ length: 28 }, (_, index) => ({
  id: index,
  style: {
    left: `${2 + ((index * 37) % 96)}%`,
    animationDelay: `${(index % 8) * 65}ms`,
    animationDuration: `${1_400 + (index % 5) * 170}ms`,
    background: colors[index % colors.length],
    "--turn": `${80 + ((index * 53) % 280)}deg`,
  },
}));
</script>

<template>
  <div class="confetti" aria-hidden="true">
    <i v-for="piece in pieces" :key="piece.id" :style="piece.style"></i>
  </div>
</template>
