<script setup lang="ts">
import { onMounted, ref } from "vue";

import {
  cancelRevisionReminder,
  getRevisionReminder,
  isAndroid,
  scheduleRevisionReminder,
} from "@/services/revision-reminder";

const time = ref("18:00");
const scheduled = ref(false);
const blocked = ref(false);
const busy = ref(true);
const error = ref("");
const status = ref("");

onMounted(async () => {
  try {
    const reminder = await getRevisionReminder();
    time.value = reminder.time;
    scheduled.value = reminder.scheduled;
    blocked.value = reminder.blocked;
  } catch {
    error.value = "Impossible de lire le rappel de révision.";
  } finally {
    busy.value = false;
  }
});

async function saveReminder(): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  status.value = "";
  try {
    blocked.value = !(await scheduleRevisionReminder(time.value));
    if (blocked.value) return;
    scheduled.value = true;
    status.value = `Rappel programmé chaque jour à ${time.value}.`;
  } catch {
    error.value = "Impossible de programmer le rappel. Réessaie dans un instant.";
  } finally {
    busy.value = false;
  }
}

async function disableReminder(): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  status.value = "";
  try {
    await cancelRevisionReminder();
    scheduled.value = false;
    status.value = "Rappel désactivé.";
  } catch {
    error.value = "Impossible de désactiver le rappel. Réessaie dans un instant.";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="card section" aria-labelledby="revision-reminder-title">
    <form class="stack" @submit.prevent="saveReminder">
      <h2 id="revision-reminder-title">Rappel de révision</h2>
      <p class="muted">Reçois un rappel quotidien pour faire ta Marelle sur cet appareil.</p>
      <label class="field">
        <span>Heure du rappel</span>
        <input v-model="time" type="time" :disabled="busy" required />
      </label>
      <p v-if="isAndroid" class="muted">Android peut décaler l’heure de réception.</p>
      <p v-if="blocked" class="notice notice--error" role="alert">
        Autorise les notifications de Marelle dans les réglages de ton appareil, puis réessaie.
      </p>
      <p v-if="error" class="notice notice--error" role="alert">{{ error }}</p>
      <p v-if="status" class="notice notice--success" role="status">{{ status }}</p>
      <button class="btn btn--primary" type="submit" :disabled="busy">
        {{ scheduled ? "Enregistrer l’heure" : "Activer le rappel" }}
      </button>
      <button v-if="scheduled" class="btn" type="button" :disabled="busy" @click="disableReminder">
        Désactiver le rappel
      </button>
    </form>
  </section>
</template>
