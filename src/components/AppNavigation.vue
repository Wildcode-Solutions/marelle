<script setup lang="ts">
import { computed } from "vue";

import AppIcon, { type IconName } from "@/components/AppIcon.vue";
import BrandMark from "@/components/BrandMark.vue";
import { auth } from "@/services/auth";

const items = computed<Array<{ to: string; label: string; icon: IconName }>>(() => [
  { to: "/", label: "Accueil", icon: "home" },
  { to: "/ligue", label: "Ligue", icon: "trophy" },
  { to: "/progression", label: "Progrès", icon: "chart" },
  { to: "/profil", label: "Profil", icon: "user" },
  ...(auth.user.value?.role === "admin"
    ? [{ to: "/admin", label: "Admin", icon: "shield" as const }]
    : []),
]);
</script>

<template>
  <nav class="nav" aria-label="Navigation principale">
    <RouterLink class="nav__brand" to="/" aria-label="Marelle, accueil"><BrandMark /></RouterLink>
    <div class="nav__items">
      <RouterLink v-for="item in items" :key="item.to" :to="item.to" class="nav__item">
        <span class="nav__icon"><AppIcon :name="item.icon" :size="22" /></span>
        {{ item.label }}
      </RouterLink>
    </div>
    <div v-if="auth.user.value" class="nav__user">
      <span class="avatar" :style="{ '--avatar-color': auth.user.value.profileColor }" aria-hidden="true">
        {{ auth.user.value.avatarEmoji }}
      </span>
      <span>
        <strong>{{ auth.user.value.displayName }}</strong>
        <small>{{ auth.user.value.schoolLevel.label }}</small>
      </span>
    </div>
  </nav>
</template>
