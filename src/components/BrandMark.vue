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
        <linearGradient :id="`${id}-bg`" x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0%" stop-color="#254C86" />
          <stop offset="100%" stop-color="#142B50" />
        </linearGradient>
        <radialGradient :id="`${id}-glow`" cx="50%" cy="35%" r="50%">
          <stop offset="0%" stop-color="#D95652" stop-opacity="0.18" />
          <stop offset="100%" stop-color="#142B50" stop-opacity="0" />
        </radialGradient>
        <linearGradient :id="`${id}-dome`" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#EE726D" />
          <stop offset="100%" stop-color="#CE4844" />
        </linearGradient>
        <linearGradient :id="`${id}-gold`" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FCE48B" />
          <stop offset="100%" stop-color="#E6BC42" />
        </linearGradient>
        <clipPath :id="`${id}-sq`">
          <rect width="1024" height="1024" rx="228" />
        </clipPath>
        <clipPath :id="`${id}-cl`">
          <path
            d="M 218.17 368.00 A 52 52 0 0 1 322.17 368.00 L 322.17 514.00 Q 322.17 534.00 302.17 534.00 L 238.17 534.00 Q 218.17 534.00 218.17 514.00 Z"
          />
        </clipPath>
        <clipPath :id="`${id}-cr`">
          <path
            d="M 701.83 368.00 A 52 52 0 0 1 805.83 368.00 L 805.83 514.00 Q 805.83 534.00 785.83 534.00 L 721.83 534.00 Q 701.83 534.00 701.83 514.00 Z"
          />
        </clipPath>
      </defs>

      <g :clip-path="`url(#${id}-sq)`">
        <rect width="1024" height="1024" :fill="`url(#${id}-bg)`" />
        <rect width="1024" height="1024" :fill="`url(#${id}-glow)`" />

        <g transform="translate(512 512) scale(1.04) translate(-512 -512)">
          <!-- Colonnes verticales -->
          <path
            d="M 218.17 368.00 A 52 52 0 0 1 322.17 368.00 L 322.17 514.00 Q 322.17 534.00 302.17 534.00 L 238.17 534.00 Q 218.17 534.00 218.17 514.00 Z"
            fill="#EFEAD6"
          />
          <path
            d="M 701.83 368.00 A 52 52 0 0 1 805.83 368.00 L 805.83 514.00 Q 805.83 534.00 785.83 534.00 L 721.83 534.00 Q 701.83 534.00 701.83 514.00 Z"
            fill="#EFEAD6"
          />
          <rect x="218.17" y="544" width="104" height="104" rx="20" fill="#EFEAD6" />
          <rect x="218.17" y="658" width="104" height="104" rx="20" fill="#EFEAD6" />
          <rect x="701.83" y="544" width="104" height="104" rx="20" fill="#EFEAD6" />
          <rect x="701.83" y="658" width="104" height="104" rx="20" fill="#EFEAD6" />

          <!-- Ombres de pliage sous les bras diagonaux -->
          <g :clip-path="`url(#${id}-cl)`">
            <g transform="translate(270.17 378) rotate(45)">
              <path
                d="M 0 -64 L 76 -64 L 76 64 L 0 64 A 64 64 0 0 1 0 -64 Z"
                fill="#0A172E"
                opacity="0.24"
              />
            </g>
          </g>
          <g :clip-path="`url(#${id}-cr)`">
            <g transform="translate(753.83 378) rotate(135)">
              <path
                d="M 0 -64 L 76 -64 L 76 64 L 0 64 A 64 64 0 0 1 0 -64 Z"
                fill="#0A172E"
                opacity="0.24"
              />
            </g>
          </g>

          <!-- Bras diagonaux en cases -->
          <g transform="translate(270.17 368) rotate(45)">
            <path
              d="M 0 -52 L 32 -52 Q 52 -52 52 -32 L 52 32 Q 52 52 32 52 L 0 52 A 52 52 0 0 1 0 -52 Z"
              fill="#FFFDF1"
            />
            <rect x="62" y="-52" width="104" height="104" rx="20" fill="#FFFDF1" />
            <rect x="176" y="-52" width="104" height="104" rx="20" fill="#FFFDF1" />
          </g>
          <g transform="translate(753.83 368) rotate(135)">
            <path
              d="M 0 -52 L 32 -52 Q 52 -52 52 -32 L 52 32 Q 52 52 32 52 L 0 52 A 52 52 0 0 1 0 -52 Z"
              fill="#FFFDF1"
            />
            <rect x="62" y="-52" width="104" height="104" rx="20" fill="#FFFDF1" />
            <rect x="176" y="-52" width="104" height="104" rx="20" fill="#FFFDF1" />
          </g>

          <!-- Case centrale dorée -->
          <g transform="translate(512 609.83) rotate(45)">
            <rect x="-52" y="-52" width="104" height="104" rx="20" :fill="`url(#${id}-gold)`" />
          </g>

          <!-- Arche « Ciel » corail et étoile -->
          <path
            d="M 390 380 A 122 122 0 0 1 634 380 Q 634 396 618 396 L 406 396 Q 390 396 390 380 Z"
            :fill="`url(#${id}-dome)`"
          />
          <path
            d="M 512 302 Q 522 326 546 336 Q 522 346 512 370 Q 502 346 478 336 Q 502 326 512 302 Z"
            fill="#FAE48E"
          />
        </g>
      </g>
    </svg>
    <span class="brand__name">marelle</span>
  </span>
</template>
