<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";

import BrandMark from "@/components/BrandMark.vue";
import MarelleTrack from "@/components/MarelleTrack.vue";
import { API_BASE_URL, ApiError } from "@/services/api";
import { auth } from "@/services/auth";

const route = useRoute();
const router = useRouter();
const isRegister = computed(() => route.name === "register");
const displayName = ref("");
const email = ref("");
const password = ref("");
const passwordConfirmation = ref("");
const errorMessage = ref("");
const isSubmitting = ref(false);
const oauthError = computed(() => route.query.oauth === "error");

function startOAuth(provider: "google" | "apple"): void {
  window.location.assign(`${API_BASE_URL}/api/auth/oauth/${provider}`);
}

watch(isRegister, () => {
  errorMessage.value = "";
  password.value = "";
  passwordConfirmation.value = "";
});

function destinationAfterLogin(): string {
  const redirect = route.query.redirect;
  return typeof redirect === "string" && redirect.startsWith("/") && !redirect.startsWith("//")
    ? redirect
    : "/";
}

async function submit(): Promise<void> {
  errorMessage.value = "";

  if (isRegister.value && password.value !== passwordConfirmation.value) {
    errorMessage.value = "Les deux mots de passe ne correspondent pas.";
    return;
  }

  isSubmitting.value = true;
  try {
    if (isRegister.value) {
      await auth.register({
        displayName: displayName.value,
        email: email.value,
        password: password.value,
      });
    } else {
      await auth.login({ email: email.value, password: password.value });
    }

    await router.replace(destinationAfterLogin());
  } catch (error) {
    errorMessage.value =
      error instanceof ApiError
        ? error.message
        : "Impossible de contacter Marelle pour le moment.";
  } finally {
    isSubmitting.value = false;
  }
}
</script>

<template>
  <div class="auth">
    <section class="auth__cover seyes" aria-hidden="true">
      <p class="auth__motto hand">Un petit saut chaque jour.</p>
      <MarelleTrack :tiles="['correct', 'correct', 'active', 'future', 'future']" size="large" />
      <p>Cinq questions, trois minutes, et tu avances d’une case à la fois jusqu’au ciel.</p>
    </section>

    <section class="auth__panel" aria-labelledby="auth-title">
      <BrandMark />
      <div>
        <h1 id="auth-title">{{ isRegister ? "Crée ton compte" : "Content de te revoir" }}</h1>
        <p class="muted">
          {{ isRegister ? "Un pseudo, une adresse e-mail, et c’est parti." : "Connecte-toi pour retrouver ta série." }}
        </p>
      </div>

      <form class="auth-form" @submit.prevent="submit">
        <label v-if="isRegister" class="field">
          <span>Prénom ou pseudo</span>
          <input
            v-model="displayName"
            name="displayName"
            autocomplete="nickname"
            minlength="2"
            maxlength="40"
            placeholder="Camille"
            required
          />
        </label>

        <label class="field">
          <span>Adresse e-mail</span>
          <input
            v-model="email"
            name="email"
            type="email"
            autocomplete="email"
            maxlength="254"
            placeholder="toi@exemple.fr"
            required
          />
        </label>

        <label class="field">
          <span>Mot de passe</span>
          <input
            v-model="password"
            name="password"
            type="password"
            :autocomplete="isRegister ? 'new-password' : 'current-password'"
            minlength="8"
            maxlength="128"
            placeholder="8 caractères minimum"
            required
          />
        </label>

        <label v-if="isRegister" class="field">
          <span>Confirme le mot de passe</span>
          <input
            v-model="passwordConfirmation"
            name="passwordConfirmation"
            type="password"
            autocomplete="new-password"
            minlength="8"
            maxlength="128"
            placeholder="Saisis-le une seconde fois"
            required
          />
        </label>

        <p v-if="errorMessage" class="notice notice--error" role="alert">{{ errorMessage }}</p>

        <button class="btn btn--primary btn--block" type="submit" :disabled="isSubmitting">
          {{ isSubmitting ? "Un instant…" : isRegister ? "Créer mon compte" : "Me connecter" }}
        </button>
      </form>

      <div class="auth-providers" aria-label="Autres moyens de connexion">
        <p>ou continuer avec</p>
        <p v-if="oauthError" class="notice notice--error" role="alert">
          La connexion a échoué. Réessaie ou connecte-toi avec ton adresse e-mail.
        </p>
        <button class="btn auth-provider" type="button" @click="startOAuth('google')">
          <span class="auth-provider__google" aria-hidden="true">G</span>
          Continuer avec Google
        </button>
        <button class="btn auth-provider" type="button" @click="startOAuth('apple')">
          <span class="auth-provider__apple" aria-hidden="true">A</span>
          Continuer avec Apple
        </button>
      </div>

      <p class="auth__switch">
        {{ isRegister ? "Tu as déjà un compte ?" : "Tu découvres Marelle ?" }}
        <RouterLink class="link-btn" :to="isRegister ? '/connexion' : '/inscription'">
          {{ isRegister ? "Se connecter" : "Créer un compte" }}
        </RouterLink>
      </p>
    </section>
  </div>
</template>
