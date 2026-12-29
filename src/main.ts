import { Capacitor } from "@capacitor/core";
import { createApp } from "vue";

import App from "./App.vue";
import router from "./router";
import { listenForRevisionReminder, supportsRevisionReminders } from "./services/revision-reminder";
import "./styles/main.css";

// Dans l’application mobile, on bloque le zoom, y compris celui d’iOS à la saisie dans un champ.
// Le site web reste zoomable.
if (Capacitor.isNativePlatform()) {
  document
    .querySelector('meta[name="viewport"]')
    ?.setAttribute(
      "content",
      "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover",
    );
}

createApp(App).use(router).mount("#app");

if (supportsRevisionReminders) {
  void listenForRevisionReminder(() => {
    void router.isReady().then(() => router.push({ name: "daily-challenge" }))
      .catch((error: unknown) => console.error("Impossible d’ouvrir la Marelle du jour.", error));
  }).catch((error: unknown) => console.error("Impossible d’écouter les rappels.", error));
}
