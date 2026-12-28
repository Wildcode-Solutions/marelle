<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";

import AdminSheet from "@/components/admin/AdminSheet.vue";
import AppIcon from "@/components/AppIcon.vue";
import { api, errorText } from "@/services/api";
import { auth } from "@/services/auth";
import { showToast } from "@/services/toast";
import type { AdminUser, SchoolLevel, UserRole } from "@/types/domain";

const students = ref<AdminUser[]>([]);
const admins = ref<AdminUser[]>([]);
const schoolLevels = ref<SchoolLevel[]>([]);
const hasMoreStudents = ref(false);
const hasMoreAdmins = ref(false);
const isLoading = ref(true);
const isSaving = ref(false);
const errorMessage = ref("");
const editingUser = ref<AdminUser | null>(null);
const dateFormatter = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" });

const lists = computed(() => [
  { role: "admin" as const, title: "Admins", users: admins.value, hasMore: hasMoreAdmins.value },
  { role: "student" as const, title: "Élèves", users: students.value, hasMore: hasMoreStudents.value },
]);

const form = reactive({
  displayName: "",
  email: "",
  schoolLevelId: "",
  role: "student" as UserRole,
});

function activityLabel(user: AdminUser): string {
  if (!user.lastLoginAt) return "Jamais connecté";
  const lastSeen = user.lastRequestAt ?? user.lastLoginAt;
  return `Vu le ${dateFormatter.format(new Date(lastSeen))}, ${user.loginCount} connexion${user.loginCount > 1 ? "s" : ""}`;
}

async function loadUsers(): Promise<void> {
  isLoading.value = true;
  errorMessage.value = "";
  try {
    const [studentResponse, adminResponse, catalog] = await Promise.all([
      api.admin.users("student"),
      api.admin.users("admin"),
      api.admin.catalog(),
    ]);
    students.value = studentResponse.users;
    admins.value = adminResponse.users;
    schoolLevels.value = catalog.schoolLevels;
    hasMoreStudents.value = studentResponse.pagination.hasMore;
    hasMoreAdmins.value = adminResponse.pagination.hasMore;
  } catch (error) {
    errorMessage.value = errorText(error);
  } finally {
    isLoading.value = false;
  }
}

async function loadMore(role: UserRole): Promise<void> {
  errorMessage.value = "";
  try {
    const target = role === "admin" ? admins : students;
    const response = await api.admin.users(role, target.value.length);
    target.value.push(...response.users);
    if (role === "admin") hasMoreAdmins.value = response.pagination.hasMore;
    else hasMoreStudents.value = response.pagination.hasMore;
  } catch (error) {
    errorMessage.value = errorText(error);
  }
}

function startEditing(user: AdminUser): void {
  editingUser.value = user;
  form.displayName = user.displayName;
  form.email = user.email;
  form.schoolLevelId = user.schoolLevel.id;
  form.role = user.role;
  errorMessage.value = "";
}

function cancelEditing(): void {
  editingUser.value = null;
}

async function saveUser(): Promise<void> {
  if (!editingUser.value) return;
  isSaving.value = true;
  errorMessage.value = "";
  try {
    const response = await api.admin.updateUser(editingUser.value.id, {
      displayName: form.displayName,
      email: form.email,
      schoolLevelId: form.schoolLevelId,
      role: form.role,
    });
    showToast(`Compte de ${response.user.displayName} enregistré.`);
    editingUser.value = null;
    await loadUsers();
  } catch (error) {
    errorMessage.value = errorText(error);
  } finally {
    isSaving.value = false;
  }
}

async function promote(user: AdminUser): Promise<void> {
  if (!window.confirm(`Donner les droits administrateur à ${user.displayName} ?`)) return;
  isSaving.value = true;
  errorMessage.value = "";
  try {
    await api.admin.updateUser(user.id, { role: "admin" });
    showToast(`${user.displayName} a maintenant les droits d’administration.`);
    await loadUsers();
  } catch (error) {
    errorMessage.value = errorText(error);
  } finally {
    isSaving.value = false;
  }
}

onMounted(loadUsers);
</script>

<template>
  <section class="stack" aria-labelledby="users-title">
    <header class="admin-head">
      <div>
        <h2 id="users-title">Comptes</h2>
        <p class="muted">Modifie un profil ou donne les droits d’administration.</p>
      </div>
      <button class="btn btn--small" type="button" :disabled="isLoading" @click="loadUsers">
        <AppIcon name="refresh" :size="18" /> Actualiser
      </button>
    </header>

    <p v-if="errorMessage && !editingUser" class="notice notice--error" role="alert">{{ errorMessage }}</p>
    <template v-if="isLoading">
      <span class="skeleton" style="height: 360px"></span>
      <span class="sr-only" aria-live="polite">Chargement des comptes</span>
    </template>

    <template v-else>
      <section v-for="list in lists" :key="list.role" class="card section" :aria-label="list.title">
        <div class="section__head">
          <h3>{{ list.title }}</h3>
          <span class="pill">{{ list.users.length }}{{ list.hasMore ? "+" : "" }}</span>
        </div>
        <ul class="rows">
          <li v-for="user in list.users" :key="user.id" class="account">
            <span class="avatar" aria-hidden="true">{{ user.avatarEmoji }}</span>
            <span class="rows__copy">
              <strong>
                {{ user.displayName }}
                <span v-if="user.id === auth.user.value?.id" class="pill pill--blue">toi</span>
              </strong>
              <small>{{ user.email }}</small>
              <small>{{ user.schoolLevel.label }}, {{ user.xp }} XP. {{ activityLabel(user) }}</small>
            </span>
            <span class="account__actions">
              <button
                v-if="user.role === 'student'"
                class="btn btn--small"
                type="button"
                :disabled="isSaving"
                @click="promote(user)"
              >Passer admin</button>
              <button
                class="icon-btn"
                type="button"
                :aria-label="`Modifier le compte de ${user.displayName}`"
                @click="startEditing(user)"
              ><AppIcon name="pencil" :size="20" /></button>
            </span>
          </li>
        </ul>
        <button v-if="list.hasMore" class="btn btn--small" type="button" @click="loadMore(list.role)">
          Afficher plus
        </button>
      </section>
    </template>

    <AdminSheet
      v-if="editingUser"
      title="Modifier le compte"
      :subtitle="editingUser.displayName"
      @close="cancelEditing"
      @submit="saveUser"
    >
      <label class="field">
        <span>Prénom ou pseudo</span>
        <input v-model="form.displayName" required minlength="2" maxlength="40" />
      </label>
      <label class="field">
        <span>Adresse e-mail</span>
        <input v-model="form.email" required type="email" maxlength="254" />
      </label>
      <div class="form-grid">
        <label class="field">
          <span>Niveau scolaire</span>
          <select v-model="form.schoolLevelId" required>
            <option v-for="level in schoolLevels" :key="level.id" :value="level.id">{{ level.label }}</option>
          </select>
        </label>
        <label class="field">
          <span>Rôle</span>
          <select v-model="form.role" :disabled="editingUser.id === auth.user.value?.id">
            <option value="student">Élève</option>
            <option value="admin">Admin</option>
          </select>
        </label>
      </div>
      <p v-if="editingUser.id === auth.user.value?.id" class="help">
        Tu ne peux pas retirer tes propres droits d’administration.
      </p>
      <p v-if="errorMessage" class="notice notice--error" role="alert">{{ errorMessage }}</p>
      <template #actions>
        <button class="btn" type="button" @click="cancelEditing">Annuler</button>
        <button class="btn btn--primary" type="submit" :disabled="isSaving">
          {{ isSaving ? "Enregistrement…" : "Enregistrer" }}
        </button>
      </template>
    </AdminSheet>
  </section>
</template>
