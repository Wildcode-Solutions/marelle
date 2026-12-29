<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { Capacitor } from "@capacitor/core";

import AppIcon, { type IconName } from "@/components/AppIcon.vue";
import EmojiPicker from "@/components/EmojiPicker.vue";
import PageHeader from "@/components/PageHeader.vue";
import RevisionReminder from "@/components/RevisionReminder.vue";
import { api, ApiError } from "@/services/api";
import { auth } from "@/services/auth";
import { supportsRevisionReminders } from "@/services/revision-reminder";
import type { ProfileResponse, SchoolLevel } from "@/types/domain";

const router = useRouter();

const colorOptions = [
  { label: "Violet", value: "#6C5CE7" },
  { label: "Bleu", value: "#315F9E" },
  { label: "Rouge", value: "#D95652" },
  { label: "Orange", value: "#F59E0B" },
  { label: "Vert", value: "#10B981" },
  { label: "Rose", value: "#F06292" },
];

const levels = ref<SchoolLevel[]>([]);
const profile = ref<ProfileResponse | null>(null);
const isLoadingProfile = ref(true);
const loadError = ref("");

const identityForm = reactive({
  displayName: "",
  avatarEmoji: "🧑‍🎓",
  profileColor: "#6C5CE7",
  schoolLevelId: "",
});
const isSavingIdentity = ref(false);
const identityMessage = ref("");
const identityError = ref("");
const avatarError = ref("");
const showWebEmojiPicker = ref(false);
const usesWebEmojiPicker = !Capacitor.isNativePlatform()
  && window.matchMedia("(hover: hover) and (pointer: fine)").matches;

const currentPassword = ref("");
const newPassword = ref("");
const newPasswordConfirmation = ref("");
const isSavingPassword = ref(false);
const passwordMessage = ref("");
const passwordError = ref("");

const isLoggingOut = ref(false);
const logoutError = ref("");

const identityHasChanged = computed(() => {
  const user = auth.user.value;
  if (!user) return false;
  return (
    identityForm.displayName.trim() !== user.displayName ||
    identityForm.avatarEmoji !== user.avatarEmoji ||
    identityForm.profileColor !== user.profileColor ||
    identityForm.schoolLevelId !== user.schoolLevel.id
  );
});

const stats = computed<Array<{ icon: IconName; label: string; value: string }>>(() => {
  const values = profile.value?.stats;
  if (!values) return [];
  return [
    { icon: "star", label: `XP, niveau ${values.level}`, value: String(values.xp) },
    { icon: "flame", label: "jours de série", value: String(values.currentStreak) },
    { icon: "trophy", label: "record de série", value: String(values.longestStreak) },
    { icon: "marelle", label: "Marelles terminées", value: String(values.completedChallenges) },
    { icon: "target", label: "meilleur score", value: `${values.bestScorePercentage}\u00a0%` },
  ];
});

const unlockedBadgeCount = computed(
  () => profile.value?.badges.filter((badge) => badge.unlocked).length ?? 0,
);

watch(
  () => auth.user.value,
  (user) => {
    if (!user) return;
    identityForm.displayName = user.displayName;
    identityForm.avatarEmoji = user.avatarEmoji;
    identityForm.profileColor = user.profileColor;
    identityForm.schoolLevelId = user.schoolLevel.id;
  },
  { immediate: true },
);

function messageFor(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

const emojiSegmenter = new Intl.Segmenter("fr", { granularity: "grapheme" });
const emojiPattern = /(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[0-9#*]\uFE0F?\u20E3)/u;

function selectAvatarInput(event: FocusEvent): void {
  (event.currentTarget as HTMLInputElement).select();
}

function chooseAvatar(event: Event): void {
  const input = event.currentTarget as HTMLInputElement;
  const emojis = Array.from(
    emojiSegmenter.segment(input.value),
    ({ segment }) => segment,
  ).filter((segment) => emojiPattern.test(segment));
  const avatar = emojis.at(-1);

  if (!avatar) {
    input.value = identityForm.avatarEmoji;
    avatarError.value = "Choisis un emoji depuis le clavier de ton appareil.";
    return;
  }

  identityForm.avatarEmoji = avatar;
  input.value = avatar;
  avatarError.value = "";
}

function chooseWebAvatar(emoji: string): void {
  identityForm.avatarEmoji = emoji;
  avatarError.value = "";
  showWebEmojiPicker.value = false;
}

async function loadProfile(): Promise<void> {
  loadError.value = "";
  isLoadingProfile.value = true;
  try {
    const [levelsResponse, profileResponse] = await Promise.all([
      api.schoolLevels(),
      api.profile(),
    ]);
    levels.value = levelsResponse.schoolLevels;
    profile.value = profileResponse;
  } catch (error) {
    loadError.value = messageFor(
      error,
      "Impossible de charger les informations du profil pour le moment.",
    );
  } finally {
    isLoadingProfile.value = false;
  }
}

async function saveIdentity(): Promise<void> {
  if (!identityHasChanged.value) return;
  identityMessage.value = "";
  identityError.value = "";
  isSavingIdentity.value = true;
  try {
    await auth.updateProfile({
      displayName: identityForm.displayName,
      avatarEmoji: identityForm.avatarEmoji,
      profileColor: identityForm.profileColor,
      schoolLevelId: identityForm.schoolLevelId,
    });
    identityMessage.value = "Ton profil a bien été personnalisé.";
  } catch (error) {
    identityError.value = messageFor(error, "La mise à jour du profil a échoué.");
  } finally {
    isSavingIdentity.value = false;
  }
}

async function savePassword(): Promise<void> {
  passwordMessage.value = "";
  passwordError.value = "";
  if (newPassword.value !== newPasswordConfirmation.value) {
    passwordError.value = "Les deux nouveaux mots de passe ne correspondent pas.";
    return;
  }

  isSavingPassword.value = true;
  try {
    await auth.updatePassword({
      currentPassword: currentPassword.value,
      newPassword: newPassword.value,
    });
    currentPassword.value = "";
    newPassword.value = "";
    newPasswordConfirmation.value = "";
    passwordMessage.value = "Ton mot de passe a bien été modifié.";
  } catch (error) {
    passwordError.value = messageFor(error, "La modification du mot de passe a échoué.");
  } finally {
    isSavingPassword.value = false;
  }
}

async function logout(): Promise<void> {
  logoutError.value = "";
  isLoggingOut.value = true;
  try {
    await auth.logout();
    await router.replace({ name: "login" });
  } catch (error) {
    logoutError.value = messageFor(error, "La déconnexion a échoué.");
  } finally {
    isLoggingOut.value = false;
  }
}

onMounted(loadProfile);
</script>

<template>
  <div class="page">
    <PageHeader title="Mon profil" />

    <section
      v-if="auth.user.value"
      class="card profile-card"
      :style="{ '--avatar-color': auth.user.value.profileColor }"
      aria-label="Ma fiche"
    >
      <span class="avatar avatar--large" aria-hidden="true">{{ auth.user.value.avatarEmoji }}</span>
      <div class="profile-card__copy">
        <h2>{{ auth.user.value.displayName }}</h2>
        <p class="muted">{{ auth.user.value.email }}</p>
      </div>
      <span class="pill pill--blue">{{ auth.user.value.schoolLevel.label }}</span>
      <span v-if="auth.user.value.role === 'admin'" class="pill">Admin</span>
      <ul v-if="stats.length" class="profile-stats" aria-label="Mes chiffres">
        <li v-for="stat in stats" :key="stat.label">
          <AppIcon :name="stat.icon" :size="20" />
          <strong>{{ stat.value }}</strong>
          <span>{{ stat.label }}</span>
        </li>
      </ul>
    </section>

    <p v-if="loadError" class="notice notice--error" role="alert">{{ loadError }}</p>

    <div class="split split--even">
      <div class="stack">
        <section class="card section" aria-labelledby="personalization-title">
          <div class="section__head"><h2 id="personalization-title">Personnaliser</h2></div>
          <form class="stack" @submit.prevent="saveIdentity">
            <label class="field">
              <span>Prénom ou pseudo</span>
              <input
                v-model="identityForm.displayName"
                name="displayName"
                autocomplete="nickname"
                minlength="2"
                maxlength="40"
                required
              />
            </label>

            <fieldset class="field">
              <legend class="field-legend">Avatar</legend>
              <div class="avatar-picker">
                <span class="avatar avatar--large" :style="{ '--avatar-color': identityForm.profileColor }" aria-hidden="true">
                  {{ identityForm.avatarEmoji }}
                </span>
                <button
                  v-if="usesWebEmojiPicker"
                  class="btn btn--small"
                  type="button"
                  aria-controls="web-emoji-picker"
                  :aria-expanded="showWebEmojiPicker"
                  @click="showWebEmojiPicker = !showWebEmojiPicker"
                >
                  {{ showWebEmojiPicker ? "Fermer" : "Changer d’emoji" }}
                </button>
                <label v-else class="field" for="avatarEmoji">
                  <span>Touche le champ, puis choisis un emoji sur ton clavier</span>
                  <input
                    id="avatarEmoji"
                    name="avatarEmoji"
                    type="text"
                    inputmode="text"
                    enterkeyhint="done"
                    autocomplete="off"
                    autocapitalize="off"
                    :spellcheck="false"
                    :value="identityForm.avatarEmoji"
                    @focus="selectAvatarInput"
                    @input="chooseAvatar"
                  />
                </label>
              </div>
              <div v-if="showWebEmojiPicker" id="web-emoji-picker" class="emoji-picker-panel">
                <EmojiPicker @select="chooseWebAvatar" />
              </div>
              <p v-if="avatarError" class="notice notice--error" role="alert">
                {{ avatarError }}
              </p>
            </fieldset>

            <fieldset class="field">
              <legend class="field-legend">Couleur</legend>
              <div class="color-picker">
                <button
                  v-for="color in colorOptions"
                  :key="color.value"
                  type="button"
                  :style="{ '--swatch-color': color.value }"
                  :class="{ 'is-selected': identityForm.profileColor === color.value }"
                  :aria-label="`Choisir la couleur ${color.label}`"
                  :aria-pressed="identityForm.profileColor === color.value"
                  @click="identityForm.profileColor = color.value"
                ><span class="sr-only">{{ color.label }}</span></button>
              </div>
            </fieldset>

            <label class="field">
              <span>Niveau scolaire</span>
              <select
                v-model="identityForm.schoolLevelId"
                name="schoolLevelId"
                :disabled="levels.length === 0"
                required
              >
                <option v-for="level in levels" :key="level.id" :value="level.id">
                  {{ level.label }}
                </option>
              </select>
            </label>

            <p v-if="identityMessage" class="notice notice--success" role="status">{{ identityMessage }}</p>
            <p v-if="identityError" class="notice notice--error" role="alert">{{ identityError }}</p>

            <button
              class="btn btn--primary"
              type="submit"
              :disabled="!identityHasChanged || isSavingIdentity"
            >
              {{ isSavingIdentity ? "Enregistrement…" : "Enregistrer mon profil" }}
            </button>
          </form>
        </section>

        <section class="card section">
          <form class="stack" @submit.prevent="savePassword">
            <h2>Mot de passe</h2>
            <p class="muted">Tes autres appareils seront déconnectés.</p>
            <label class="field">
              <span>Mot de passe actuel</span>
              <input
                v-model="currentPassword"
                name="currentPassword"
                type="password"
                autocomplete="current-password"
                minlength="8"
                maxlength="128"
                required
              />
            </label>
            <label class="field">
              <span>Nouveau mot de passe</span>
              <input
                v-model="newPassword"
                name="newPassword"
                type="password"
                autocomplete="new-password"
                minlength="8"
                maxlength="128"
                required
              />
            </label>
            <label class="field">
              <span>Confirme le nouveau mot de passe</span>
              <input
                v-model="newPasswordConfirmation"
                name="newPasswordConfirmation"
                type="password"
                autocomplete="new-password"
                minlength="8"
                maxlength="128"
                required
              />
            </label>
            <p v-if="passwordMessage" class="notice notice--success" role="status">{{ passwordMessage }}</p>
            <p v-if="passwordError" class="notice notice--error" role="alert">{{ passwordError }}</p>
            <button class="btn" type="submit" :disabled="isSavingPassword">
              {{ isSavingPassword ? "Enregistrement…" : "Modifier mon mot de passe" }}
            </button>
          </form>
        </section>
      </div>

      <div class="stack">
        <section class="card section" aria-labelledby="badges-title">
          <div class="section__head">
            <h2 id="badges-title">Mes badges</h2>
            <span v-if="profile" class="muted">{{ unlockedBadgeCount }} sur {{ profile.badges.length }}</span>
          </div>
          <span v-if="isLoadingProfile" class="skeleton" style="height: 200px"></span>
          <ul v-else-if="profile" class="rows">
            <li v-for="badge in profile.badges" :key="badge.id" :class="{ 'rows--off': !badge.unlocked }">
              <span class="rows__icon" aria-hidden="true">
                <template v-if="badge.unlocked">{{ badge.icon }}</template>
                <AppIcon v-else name="lock" :size="20" />
              </span>
              <span class="rows__copy">
                <strong>{{ badge.name }}</strong>
                <small>{{ badge.description }}</small>
              </span>
              <AppIcon v-if="badge.unlocked" class="rows__done" name="check" :size="20" :stroke="3" />
              <span class="sr-only">{{ badge.unlocked ? "Débloqué" : "À débloquer" }}</span>
            </li>
          </ul>
        </section>

        <RevisionReminder v-if="supportsRevisionReminders" />

        <section class="card section profile-session" aria-labelledby="session-title">
          <div>
            <h2 id="session-title">Session</h2>
            <p class="muted">Tu devras te reconnecter pour retrouver ton cahier.</p>
          </div>
          <button class="btn" type="button" :disabled="isLoggingOut" @click="logout">
            <AppIcon name="logout" :size="20" />
            {{ isLoggingOut ? "Déconnexion…" : "Se déconnecter" }}
          </button>
          <p v-if="logoutError" class="notice notice--error" role="alert">{{ logoutError }}</p>
          <RouterLink class="link-btn" :to="{ name: 'privacy' }">Politique de confidentialité</RouterLink>
          <RouterLink class="link-btn" :to="{ name: 'delete-account' }">Supprimer mon compte</RouterLink>
        </section>
      </div>
    </div>
  </div>
</template>
