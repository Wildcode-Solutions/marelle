<script setup lang="ts">
import { ref } from "vue";

import AppIcon from "@/components/AppIcon.vue";

defineOptions({ inheritAttrs: false });

/** Champ de mot de passe avec un œil pour afficher ou masquer la saisie. */
const model = defineModel<string>({ default: "" });
const visible = ref(false);
</script>

<template>
  <div class="password-field">
    <input v-model="model" v-bind="$attrs" :type="visible ? 'text' : 'password'" />
    <button
      class="icon-btn password-field__toggle"
      type="button"
      :aria-label="visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'"
      :aria-pressed="visible"
      :title="visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'"
      @click="visible = !visible"
    >
      <AppIcon :name="visible ? 'eye-off' : 'eye'" :size="22" />
    </button>
  </div>
</template>

<style scoped>
.password-field {
  position: relative;
}

.password-field input {
  padding-right: 52px;
}

.password-field__toggle {
  position: absolute;
  top: 50%;
  right: 4px;
  transform: translateY(-50%);
}
</style>
