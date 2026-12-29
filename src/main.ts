import { createApp } from "vue";

import App from "./App.vue";
import router from "./router";
import { listenForRevisionReminder, supportsRevisionReminders } from "./services/revision-reminder";
import "./styles/main.css";

createApp(App).use(router).mount("#app");

if (supportsRevisionReminders) {
  void listenForRevisionReminder(() => {
    void router.isReady().then(() => router.push({ name: "daily-challenge" }))
      .catch((error: unknown) => console.error("Impossible d’ouvrir la Marelle du jour.", error));
  }).catch((error: unknown) => console.error("Impossible d’écouter les rappels.", error));
}
