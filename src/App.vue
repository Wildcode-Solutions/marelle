<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";

import AppNavigation from "@/components/AppNavigation.vue";
import { auth } from "@/services/auth";
import { runToastAction, toast } from "@/services/toast";

const route = useRoute();
// Pendant une Marelle, la navigation disparaît pour laisser toute la place à la question.
const showNavigation = computed(() => auth.isAuthenticated.value && !route.meta.focus);
</script>

<template>
  <div class="app" :class="{ 'app--nav': showNavigation }">
    <AppNavigation v-if="showNavigation" />
    <main class="app__main">
      <RouterView v-slot="{ Component, route: current }">
        <Transition name="page" mode="out-in">
          <component :is="Component" :key="current.path" />
        </Transition>
      </RouterView>
    </main>
    <Transition name="toast">
      <div v-if="toast" class="toast" role="status">
        <span>{{ toast.message }}</span>
        <button v-if="toast.action" type="button" @click="runToastAction">{{ toast.action.label }}</button>
      </div>
    </Transition>
  </div>
</template>
