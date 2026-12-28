import { ref } from "vue";

interface ToastAction {
  label: string;
  run: () => void | Promise<void>;
}

interface Toast {
  message: string;
  action?: ToastAction;
}

export const toast = ref<Toast | null>(null);

let timer: ReturnType<typeof setTimeout> | undefined;

/** Confirme une action en bas de l’écran. Le message reste plus longtemps s’il propose d’annuler. */
export function showToast(message: string, action?: ToastAction): void {
  clearTimeout(timer);
  toast.value = { message, action };
  timer = setTimeout(() => {
    toast.value = null;
  }, action ? 8_000 : 4_000);
}

export function runToastAction(): void {
  const action = toast.value?.action;
  clearTimeout(timer);
  toast.value = null;
  void action?.run();
}
