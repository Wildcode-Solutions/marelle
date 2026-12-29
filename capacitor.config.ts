import type { CapacitorConfig } from "@capacitor/cli";

const config = {
  appId: "fr.marelle.app",
  appName: "Marelle",
  webDir: "dist",
  plugins: {
    // Sur mobile, les appels à l’API passent par le réseau natif : la WebView bloque
    // le cookie de session d’un autre domaine que celui de l’application.
    CapacitorHttp: { enabled: true },
  },
} satisfies CapacitorConfig;

export default config;
