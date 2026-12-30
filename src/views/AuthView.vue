<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";

import BrandMark from "@/components/BrandMark.vue";
import MarelleTrack from "@/components/MarelleTrack.vue";
import PasswordInput from "@/components/PasswordInput.vue";
import { API_BASE_URL, ApiError } from "@/services/api";
import { auth } from "@/services/auth";
import { authorizeInApp, usesInAppOAuth, type OAuthProvider } from "@/services/oauth";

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

async function startOAuth(provider: OAuthProvider): Promise<void> {
  if (!usesInAppOAuth) {
    const destination = destinationAfterLogin() === "/suppression-compte" ? "?return_to=delete-account" : "";
    window.location.assign(`${API_BASE_URL}/api/auth/oauth/${provider}${destination}`);
    return;
  }

  errorMessage.value = "";
  isSubmitting.value = true;
  try {
    const result = await authorizeInApp(provider);
    if (!result) return;
    await auth.loginWithAppCode(result);
    await router.replace(destinationAfterLogin());
  } catch (error) {
    errorMessage.value =
      error instanceof ApiError ? error.message : "La connexion n’a pas abouti. Réessaie.";
  } finally {
    isSubmitting.value = false;
  }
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
          <PasswordInput
            v-model="password"
            name="password"
            :autocomplete="isRegister ? 'new-password' : 'current-password'"
            minlength="8"
            maxlength="128"
            placeholder="8 caractères minimum"
            required
          />
        </label>

        <label v-if="isRegister" class="field">
          <span>Confirme le mot de passe</span>
          <PasswordInput
            v-model="passwordConfirmation"
            name="passwordConfirmation"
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
        <button class="btn auth-provider" type="button" :disabled="isSubmitting" @click="startOAuth('google')">
          <svg class="auth-provider__icon auth-provider__icon--google" aria-hidden="true" viewBox="0 0 48 48">
            <path fill="#FFC107" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.8 6.1-15Z"/>
            <path fill="#FF3D00" d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.6-5.1c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20 20 0 0 0 24 44Z"/>
            <path fill="#4CAF50" d="M12.6 27.7a12 12 0 0 1 0-7.4V15H5.8a20 20 0 0 0 0 18l6.8-5.3Z"/>
            <path fill="#1976D2" d="M24 12c3 0 5.7 1 7.8 3.1l5.8-5.8A19.4 19.4 0 0 0 24 4 20 20 0 0 0 5.8 15l6.8 5.3C14.2 15.6 18.7 12 24 12Z"/>
          </svg>
          Continuer avec Google
        </button>
        <button class="btn auth-provider" type="button" :disabled="isSubmitting" @click="startOAuth('apple')">
          <svg class="auth-provider__icon auth-provider__icon--apple" aria-hidden="true" viewBox="0 0 24 24">
            <path fill="currentColor" d="M17.1 12.8c0-2.2 1.8-3.3 1.9-3.4a4.2 4.2 0 0 0-3.3-1.8c-1.4-.1-2.7.8-3.4.8s-1.8-.8-3-.8a4.5 4.5 0 0 0-3.8 2.3c-1.6 2.8-.4 6.9 1.1 9.1.7 1.1 1.5 2.3 2.6 2.3 1 0 1.4-.7 2.7-.7s1.7.7 2.8.7 1.8-1.1 2.5-2.2c.8-1.2 1.1-2.4 1.1-2.4s-2.2-.8-2.2-3.9ZM14.8 6.2A4 4 0 0 0 15.7 3a4.1 4.1 0 0 0-2.7 1.4 3.8 3.8 0 0 0-.9 3.1 3.4 3.4 0 0 0 2.7-1.3Z"/>
          </svg>
          Continuer avec Apple
        </button>
      </div>

      <RouterLink class="link-btn" :to="{ name: 'privacy' }">Politique de confidentialité</RouterLink>
      <p class="auth__switch">
        {{ isRegister ? "Tu as déjà un compte ?" : "Tu découvres Marelle ?" }}
        <RouterLink class="link-btn" :to="isRegister ? '/connexion' : '/inscription'">
          {{ isRegister ? "Se connecter" : "Créer un compte" }}
        </RouterLink>
      </p>
    </section>
  </div>
</template>
