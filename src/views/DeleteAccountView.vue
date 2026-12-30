<script setup lang="ts">
import { Browser } from "@capacitor/browser";
import { Capacitor } from "@capacitor/core";
import { onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";

import PageHeader from "@/components/PageHeader.vue";
import PasswordInput from "@/components/PasswordInput.vue";
import { api, ApiError, errorText } from "@/services/api";
import { auth } from "@/services/auth";
import { confirmAppleDeletionInApp, usesInAppOAuth } from "@/services/oauth";
import { cancelRevisionReminder, supportsRevisionReminders } from "@/services/revision-reminder";

const route = useRoute();
const router = useRouter();
const method = ref<"apple" | "password" | "session">();
const password = ref("");
const confirmed = ref(false);
const busy = ref(false);
const error = ref("");

onMounted(async () => {
  if (!auth.user.value || route.query.deleted === "success") return;
  try {
    method.value = (await api.auth.deletionSettings()).method;
  } catch (failure) {
    error.value = errorText(failure);
  }
});

async function finish(): Promise<void> {
  auth.clear();
  await router.replace({ name: "delete-account", query: { deleted: "success" } });
  if (supportsRevisionReminders) {
    await cancelRevisionReminder().catch(() => undefined);
  }
}

async function submit(): Promise<void> {
  if (!confirmed.value || busy.value || !method.value) return;
  busy.value = true;
  error.value = "";
  try {
    if (method.value !== "apple") {
      await api.auth.deleteAccount(password.value);
      await finish();
      return;
    }

    const { url } = await api.auth.confirmAppleDeletion();
    if (usesInAppOAuth) {
      if (await confirmAppleDeletionInApp(url)) await finish();
    } else if (Capacitor.isNativePlatform()) {
      const listener = await Browser.addListener("browserFinished", () => {
        void listener.remove();
        void api.auth.me().catch(async (failure: unknown) => {
          if (failure instanceof ApiError && failure.status === 401) await finish();
        });
      });
      try {
        await Browser.open({ url });
      } catch (failure) {
        await listener.remove();
        throw failure;
      }
    } else {
      window.location.assign(url);
    }
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : "La suppression n’a pas abouti. Réessaie.";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="page stack">
    <PageHeader title="Supprimer mon compte" />
    <section class="card section stack" aria-label="Suppression du compte Marelle">
      <p v-if="route.query.deleted === 'success' && !auth.user.value" class="notice notice--success" role="status">
        Ton compte Marelle a été supprimé.
      </p>
      <template v-else>
        <p>La suppression est définitive. Elle efface ton profil, tes réponses, ta progression et tes sessions Marelle.</p>
        <p v-if="route.query.deleted === 'error'" class="notice notice--error" role="alert">
          Apple n’a pas confirmé la suppression. Vérifie que tu utilises le compte Apple associé à Marelle, puis réessaie.
        </p>
        <p v-if="route.query.oauth === 'error'" class="notice notice--error" role="alert">
          La connexion a échoué. Réessaie avec ton mode de connexion habituel.
        </p>
        <RouterLink v-if="!auth.user.value" class="btn btn--primary" :to="{ name: 'login', query: { redirect: '/suppression-compte' } }">
          Me connecter pour supprimer mon compte
        </RouterLink>
        <form v-else-if="method" class="stack" @submit.prevent="submit">
          <label v-if="method === 'password'" class="field">
            <span>Mot de passe actuel</span>
            <PasswordInput v-model="password" autocomplete="current-password" maxlength="128" required />
          </label>
          <p v-if="method === 'apple'">Confirme avec Apple pour retirer aussi l’autorisation donnée à Marelle.</p>
          <label>
            <input v-model="confirmed" type="checkbox" required />
            Je confirme la suppression définitive de mon compte.
          </label>
          <button class="btn" type="submit" :disabled="!confirmed || busy">
            {{ busy ? "Un instant…" : method === "apple" ? "Confirmer la suppression avec Apple" : "Supprimer définitivement mon compte" }}
          </button>
        </form>
        <p v-else-if="!error" role="status">Chargement…</p>
        <p v-if="error" class="notice notice--error" role="alert">{{ error }}</p>
      </template>
      <RouterLink class="link-btn" :to="{ name: 'privacy' }">Politique de confidentialité</RouterLink>
    </section>
  </div>
</template>
