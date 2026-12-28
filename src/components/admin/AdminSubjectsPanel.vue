<script setup lang="ts">
import { onMounted, reactive, ref } from "vue";

import AdminSheet from "@/components/admin/AdminSheet.vue";
import AppIcon from "@/components/AppIcon.vue";
import { api, errorText } from "@/services/api";
import { showToast } from "@/services/toast";
import type { AdminSubject, AdminSubjectInput } from "@/types/domain";

const subjects = ref<AdminSubject[]>([]);
const editingSubject = ref<AdminSubject | null>(null);
const showForm = ref(false);
const isLoading = ref(true);
const isSaving = ref(false);
const errorMessage = ref("");

const form = reactive<AdminSubjectInput>({
  name: "",
  shortName: "",
  icon: "📘",
  color: "#6C5CE7",
  isActive: true,
});

async function loadSubjects(): Promise<void> {
  isLoading.value = true;
  errorMessage.value = "";
  try {
    subjects.value = (await api.admin.subjects()).subjects;
  } catch (error) {
    errorMessage.value = errorText(error);
  } finally {
    isLoading.value = false;
  }
}

function newSubject(): void {
  editingSubject.value = null;
  form.name = "";
  form.shortName = "";
  form.icon = "📘";
  form.color = "#6C5CE7";
  form.isActive = true;
  errorMessage.value = "";
  showForm.value = true;
}

function editSubject(subject: AdminSubject): void {
  editingSubject.value = subject;
  form.name = subject.name;
  form.shortName = subject.shortName;
  form.icon = subject.icon;
  form.color = subject.color;
  form.isActive = subject.isActive;
  errorMessage.value = "";
  showForm.value = true;
}

function closeForm(): void {
  showForm.value = false;
  editingSubject.value = null;
}

async function saveSubject(): Promise<void> {
  isSaving.value = true;
  errorMessage.value = "";
  try {
    const input: AdminSubjectInput = { ...form };
    const response = editingSubject.value
      ? await api.admin.updateSubject(editingSubject.value.id, input)
      : await api.admin.createSubject(input);
    closeForm();
    await loadSubjects();
    showToast(`Matière « ${response.subject.name} » enregistrée.`);
  } catch (error) {
    errorMessage.value = errorText(error);
  } finally {
    isSaving.value = false;
  }
}

onMounted(loadSubjects);
</script>

<template>
  <section class="stack" aria-labelledby="subjects-title">
    <header class="admin-head">
      <div>
        <h2 id="subjects-title">Matières</h2>
        <p class="muted">Chaque thème appartient à une matière, visible des élèves pendant la Marelle.</p>
      </div>
      <button class="btn btn--small btn--primary" type="button" @click="newSubject">
        <AppIcon name="plus" :size="18" :stroke="2.5" /> Nouvelle matière
      </button>
    </header>

    <p v-if="errorMessage && !showForm" class="notice notice--error" role="alert">{{ errorMessage }}</p>
    <template v-if="isLoading">
      <span class="skeleton" style="height: 320px"></span>
      <span class="sr-only" aria-live="polite">Chargement des matières</span>
    </template>
    <p v-else-if="subjects.length === 0 && !errorMessage" class="notice">Aucune matière n’a encore été créée.</p>
    <ul v-else-if="subjects.length" class="card section rows">
      <li v-for="subject in subjects" :key="subject.id">
        <span class="avatar" :style="{ '--avatar-color': subject.color }" aria-hidden="true">{{ subject.icon }}</span>
        <span class="rows__copy">
          <strong>{{ subject.name }}</strong>
          <small>{{ subject.shortName }}, {{ subject.themeCount }} thème{{ subject.themeCount > 1 ? "s" : "" }}</small>
        </span>
        <span v-if="!subject.isActive" class="pill">Masquée</span>
        <button
          class="icon-btn"
          type="button"
          :aria-label="`Modifier la matière ${subject.name}`"
          @click="editSubject(subject)"
        ><AppIcon name="pencil" :size="20" /></button>
      </li>
    </ul>

    <AdminSheet
      v-if="showForm"
      :title="editingSubject ? 'Modifier la matière' : 'Nouvelle matière'"
      @close="closeForm"
      @submit="saveSubject"
    >
      <div class="form-grid">
        <label class="field">
          <span>Nom complet</span>
          <input v-model="form.name" required minlength="2" maxlength="80" placeholder="Mathématiques" />
        </label>
        <label class="field">
          <span>Nom court</span>
          <input v-model="form.shortName" required maxlength="30" placeholder="Maths" />
        </label>
        <label class="field">
          <span>Icône (un emoji)</span>
          <input v-model="form.icon" required maxlength="32" />
        </label>
        <label class="field">
          <span>Couleur</span>
          <input v-model="form.color" type="color" />
        </label>
      </div>
      <label class="check-field">
        <input v-model="form.isActive" type="checkbox" />
        <span>Matière visible par les élèves</span>
      </label>
      <p v-if="errorMessage" class="notice notice--error" role="alert">{{ errorMessage }}</p>
      <template #actions>
        <button class="btn" type="button" @click="closeForm">Annuler</button>
        <button class="btn btn--primary" type="submit" :disabled="isSaving">
          {{ isSaving ? "Enregistrement…" : "Enregistrer" }}
        </button>
      </template>
    </AdminSheet>
  </section>
</template>
