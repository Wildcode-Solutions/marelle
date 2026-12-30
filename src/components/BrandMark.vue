<script setup lang="ts">
import { useId } from "vue";

const id = useId();
</script>

<template>
  <span class="brand">
    <svg
      class="brand__mark"
      width="34"
      height="34"
      viewBox="0 0 1024 1024"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient :id="`${id}-yellow`" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FFEA63" />
          <stop offset="100%" stop-color="#FFD832" />
        </linearGradient>
        <radialGradient :id="`${id}-palet`" cx="38%" cy="32%" r="68%">
          <stop offset="0%" stop-color="#E94E5E" />
          <stop offset="65%" stop-color="#D02F40" />
          <stop offset="100%" stop-color="#A62030" />
        </radialGradient>
        <clipPath :id="`${id}-sq`">
          <rect width="1024" height="1024" rx="228" />
        </clipPath>
      </defs>

      <g :clip-path="`url(#${id}-sq)`">
        <!-- Papier Seyès -->
        <rect width="1024" height="1024" fill="#FFFFFF" />
        <g stroke="#EEF0FA" stroke-width="2">
          <line x1="0" y1="60" x2="1024" y2="60" />
          <line x1="0" y1="85" x2="1024" y2="85" />
          <line x1="0" y1="111" x2="1024" y2="111" />
          <line x1="0" y1="162" x2="1024" y2="162" />
          <line x1="0" y1="188" x2="1024" y2="188" />
          <line x1="0" y1="213" x2="1024" y2="213" />
          <line x1="0" y1="264" x2="1024" y2="264" />
          <line x1="0" y1="290" x2="1024" y2="290" />
          <line x1="0" y1="316" x2="1024" y2="316" />
          <line x1="0" y1="367" x2="1024" y2="367" />
          <line x1="0" y1="392" x2="1024" y2="392" />
          <line x1="0" y1="418" x2="1024" y2="418" />
          <line x1="0" y1="469" x2="1024" y2="469" />
          <line x1="0" y1="495" x2="1024" y2="495" />
          <line x1="0" y1="520" x2="1024" y2="520" />
          <line x1="0" y1="572" x2="1024" y2="572" />
          <line x1="0" y1="597" x2="1024" y2="597" />
          <line x1="0" y1="623" x2="1024" y2="623" />
          <line x1="0" y1="674" x2="1024" y2="674" />
          <line x1="0" y1="700" x2="1024" y2="700" />
          <line x1="0" y1="725" x2="1024" y2="725" />
          <line x1="0" y1="776" x2="1024" y2="776" />
          <line x1="0" y1="802" x2="1024" y2="802" />
          <line x1="0" y1="828" x2="1024" y2="828" />
          <line x1="0" y1="879" x2="1024" y2="879" />
          <line x1="0" y1="904" x2="1024" y2="904" />
          <line x1="0" y1="930" x2="1024" y2="930" />
        </g>
        <g stroke="#D7DBF5" stroke-width="3.5">
          <line x1="34" y1="0" x2="34" y2="1024" />
          <line x1="136.4" y1="0" x2="136.4" y2="1024" />
          <line x1="238.8" y1="0" x2="238.8" y2="1024" />
          <line x1="341.2" y1="0" x2="341.2" y2="1024" />
          <line x1="443.6" y1="0" x2="443.6" y2="1024" />
          <line x1="546" y1="0" x2="546" y2="1024" />
          <line x1="648.4" y1="0" x2="648.4" y2="1024" />
          <line x1="750.8" y1="0" x2="750.8" y2="1024" />
          <line x1="853.2" y1="0" x2="853.2" y2="1024" />
          <line x1="955.6" y1="0" x2="955.6" y2="1024" />
          <line x1="0" y1="34" x2="1024" y2="34" />
          <line x1="0" y1="136.4" x2="1024" y2="136.4" />
          <line x1="0" y1="238.8" x2="1024" y2="238.8" />
          <line x1="0" y1="341.2" x2="1024" y2="341.2" />
          <line x1="0" y1="443.6" x2="1024" y2="443.6" />
          <line x1="0" y1="546" x2="1024" y2="546" />
          <line x1="0" y1="648.4" x2="1024" y2="648.4" />
          <line x1="0" y1="750.8" x2="1024" y2="750.8" />
          <line x1="0" y1="853.2" x2="1024" y2="853.2" />
          <line x1="0" y1="955.6" x2="1024" y2="955.6" />
        </g>
        <!-- Marge rose du cahier -->
        <line x1="136" y1="0" x2="136" y2="1024" stroke="#F0A3AD" stroke-width="8" />

        <!-- Marelle en diagonale -->
        <g transform="translate(550 526) rotate(39)">
          <rect x="-77.5" y="257.3" width="155" height="155" rx="6" fill="#FFFFFF" fill-opacity="0.68" />
          <rect x="-155" y="102.3" width="155" height="155" rx="6" fill="#FFFFFF" fill-opacity="0.55" />
          <rect x="0" y="102.3" width="155" height="155" rx="6" fill="#FFFFFF" fill-opacity="0.55" />
          <rect x="-77.5" y="-52.7" width="155" height="155" rx="6" fill="#FFFFFF" fill-opacity="0.55" />
          <rect x="-155" y="-207.7" width="155" height="155" rx="6" fill="#FFFFFF" fill-opacity="0.55" />
          <rect x="0" y="-207.7" width="155" height="155" rx="6" fill="#FFF6BD" fill-opacity="0.94" />

          <!-- Dôme « Ciel » jaune surligneur -->
          <path d="M -155 -207.7 A 155 155 0 0 1 155 -207.7 Z" :fill="`url(#${id}-yellow)`" />
          <path
            d="M -114.7 -240.3 Q 0 -303.8 114.7 -240.3"
            stroke="#FFF8BA"
            stroke-width="18"
            stroke-linecap="round"
            stroke-opacity="0.58"
          />

          <!-- Tracé bleu stylo -->
          <g stroke="#2546D2" stroke-width="28" stroke-linejoin="round" stroke-linecap="round">
            <rect x="-77.5" y="257.3" width="155" height="155" rx="8" />
            <rect x="-155" y="102.3" width="155" height="155" rx="8" />
            <rect x="0" y="102.3" width="155" height="155" rx="8" />
            <rect x="-77.5" y="-52.7" width="155" height="155" rx="8" />
            <rect x="-155" y="-207.7" width="155" height="155" rx="8" />
            <rect x="0" y="-207.7" width="155" height="155" rx="8" />
            <path d="M -155 -207.7 A 155 155 0 0 1 155 -207.7 Z" />
          </g>

          <!-- Coche verte (case 1) -->
          <g transform="rotate(-39 0 334.8)">
            <path
              d="M -27.6 336.5 L -5.9 359.1 L 31.8 311.4"
              stroke="#178050"
              stroke-width="24"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </g>

          <!-- Palet rouge corail -->
          <g transform="rotate(-39 77.5 -130.2)">
            <ellipse cx="81" cy="-120.7" rx="42.2" ry="39.6" fill="#141B38" fill-opacity="0.22" />
            <circle cx="77.5" cy="-130.2" r="43.1" :fill="`url(#${id}-palet)`" />
            <circle cx="77.5" cy="-130.2" r="40.8" stroke="#FFFFFF" stroke-opacity="0.20" stroke-width="3.2" />
            <ellipse
              cx="66.3"
              cy="-142.3"
              rx="12.9"
              ry="7.3"
              transform="rotate(-28 66.3 -142.3)"
              fill="#FFFFFF"
              fill-opacity="0.32"
            />
          </g>
        </g>

        <!-- Cadre bleu cahier -->
        <rect x="18" y="18" width="988" height="988" rx="210" stroke="#2546D2" stroke-width="36" />
      </g>
    </svg>
    <span class="brand__name">marelle</span>
  </span>
</template>
