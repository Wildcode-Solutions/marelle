<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";

import AdminContentPanel from "@/components/admin/AdminContentPanel.vue";
import AdminDailyChallengesPanel from "@/components/admin/AdminDailyChallengesPanel.vue";
import AdminLeaguesPanel from "@/components/admin/AdminLeaguesPanel.vue";
import AdminReviewPanel from "@/components/admin/AdminReviewPanel.vue";
import AdminSubjectsPanel from "@/components/admin/AdminSubjectsPanel.vue";
import AdminUsersPanel from "@/components/admin/AdminUsersPanel.vue";
import AppIcon, { type IconName } from "@/components/AppIcon.vue";
import PageHeader from "@/components/PageHeader.vue";
import { api } from "@/services/api";
import type { AdminOverview } from "@/types/domain";

type AdminTab =
  | "overview"
  | "review"
  | "dailyChallenges"
  | "content"
  | "users"
  | "subjects"
  | "leagues";

const tabs: Array<{ id: AdminTab; icon: IconName; label: string }> = [
  { id: "overview", icon: "home", label: "Vue d’ensemble" },
  { id: "review", icon: "check", label: "À valider" },
  { id: "dailyChallenges", icon: "marelle", label: "Marelles" },
  { id: "content", icon: "book", label: "Questions" },
  { id: "users", icon: "user", label: "Comptes" },
  { id: "subjects", icon: "star", label: "Matières" },
  { id: "leagues", icon: "trophy", label: "Ligues" },
];

function isAdminTab(value: unknown): value is AdminTab {
  return tabs.some((tab) => tab.id === value);
}

const route = useRoute();
const router = useRouter();
const tabBar = ref<HTMLElement | null>(null);
const activeTab = computed<AdminTab>(() =>
  isAdminTab(route.query.tab) ? route.query.tab : "overview",
);
const overview = ref<AdminOverview | null>(null);
const isLoading = ref(true);
const errorMessage = ref("");

async function loadOverview(): Promise<void> {
  errorMessage.value = "";

  try {
    overview.value = await api.admin.overview();
  } catch {
    errorMessage.value = "Impossible de charger les données d’administration.";
  } finally {
    isLoading.value = false;
    // Le compteur de brouillons élargit la barre d’onglets : on recentre l’onglet actif.
    scrollActiveTabIntoView("auto");
  }
}

onMounted(() => {
  void loadOverview();
  scrollActiveTabIntoView("auto");
});

function scrollActiveTabIntoView(behavior: ScrollBehavior): void {
  void nextTick(() => {
    tabBar.value
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ behavior, block: "nearest", inline: "center" });
  });
}

watch(activeTab, () => scrollActiveTabIntoView("smooth"));

async function openTab(tab: AdminTab): Promise<void> {
  if (tab === "overview") void loadOverview();
  if (tab === activeTab.value) return;
  await router.replace({ query: { tab: tab === "overview" ? undefined : tab } });

  // La barre d’onglets reste collée en haut : on ramène la nouvelle section juste sous elle.
  const offset = (tabBar.value?.offsetTop ?? 0) - window.scrollY;
  if (offset < 0) window.scrollTo({ top: tabBar.value?.offsetTop });
}

function formatDateTime(value: string | null): string {
  if (!value) return "aucune";
  return new Date(value).toLocaleString("fr-FR", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}
</script>

<template>
  <div class="page page--wide">
    <PageHeader title="Administration" />

    <nav ref="tabBar" class="admin-tabs" aria-label="Sections d’administration">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        :aria-current="activeTab === tab.id ? 'page' : undefined"
        @click="openTab(tab.id)"
      >
        <AppIcon :name="tab.icon" :size="18" />
        {{ tab.label }}
        <span v-if="tab.id === 'review' && overview?.content.drafts" class="admin-tabs__count">
          {{ overview.content.drafts }}<span class="sr-only"> brouillons</span>
        </span>
      </button>
    </nav>

    <section v-if="activeTab === 'overview'" class="stack">
      <template v-if="isLoading">
        <span class="skeleton" style="height: 120px"></span>
        <span class="skeleton" style="height: 260px"></span>
        <span class="sr-only" aria-live="polite">Chargement des indicateurs</span>
      </template>

      <div v-else-if="errorMessage" class="notice notice--error" role="alert">
        <span>{{ errorMessage }}</span>
        <button class="link-btn notice__action" type="button" @click="loadOverview">Réessayer</button>
      </div>

      <template v-else-if="overview">
        <div class="split split--even">
          <button class="card todo" type="button" @click="openTab('review')">
            <strong>{{ overview.content.drafts }}</strong>
            <span>
              <b>{{ overview.content.drafts > 1 ? "questions à valider" : "question à valider" }}</b>
              Relis les brouillons et publie-les par lots.
            </span>
            <AppIcon name="chevron" :size="20" />
          </button>
          <button
            class="card todo"
            :class="{ 'todo--warning': overview.scheduledDailyChallenges === 0 }"
            type="button"
            @click="openTab('dailyChallenges')"
          >
            <strong>{{ overview.scheduledDailyChallenges }}</strong>
            <span>
              <b>{{ overview.scheduledDailyChallenges > 1 ? "Marelles programmées" : "Marelle programmée" }}</b>
              {{ overview.scheduledDailyChallenges === 0
                ? "Prépare la prochaine pour ne pas laisser un jour vide."
                : "Ajoute les suivantes en quelques secondes avec le tirage au sort." }}
            </span>
            <AppIcon name="chevron" :size="20" />
          </button>
        </div>

        <section class="card" aria-label="Contenu et comptes">
          <dl class="figures">
            <div><dt>Élèves</dt><dd>{{ overview.users.students }}</dd></div>
            <div><dt>Admins</dt><dd>{{ overview.users.admins }}</dd></div>
            <div><dt>Matières actives</dt><dd>{{ overview.activeSubjects }}</dd></div>
            <div><dt>Thèmes</dt><dd>{{ overview.content.themes }}</dd></div>
            <div><dt>Questions</dt><dd>{{ overview.content.questions }}</dd></div>
          </dl>
        </section>

        <section class="card section" aria-labelledby="connections-title">
          <div class="section__head">
            <h2 id="connections-title">Connexions</h2>
            <span class="muted">Dernière : {{ formatDateTime(overview.connections.lastAt) }}</span>
          </div>
          <dl class="figures figures--inside">
            <div><dt>Sur 24 heures</dt><dd>{{ overview.connections.last24Hours }}</dd></div>
            <div><dt>Sur 7 jours</dt><dd>{{ overview.connections.last7Days }}</dd></div>
            <div><dt>Personnes sur 7 jours</dt><dd>{{ overview.connections.activeUsersLast7Days }}</dd></div>
            <div><dt>Sessions ouvertes</dt><dd>{{ overview.activeSessions }}</dd></div>
            <div><dt>Depuis le début</dt><dd>{{ overview.connections.total }}</dd></div>
          </dl>
          <ul class="rows">
            <li v-for="login in overview.connections.recent" :key="login.id">
              <span class="avatar" aria-hidden="true">{{ login.avatarEmoji }}</span>
              <span class="rows__copy">
                <strong>{{ login.displayName }}</strong>
                <small>{{ login.email }}</small>
              </span>
              <time class="muted" :datetime="login.occurredAt">{{ formatDateTime(login.occurredAt) }}</time>
            </li>
          </ul>
        </section>
      </template>
    </section>

    <AdminReviewPanel v-else-if="activeTab === 'review'" @changed="loadOverview" />
    <AdminDailyChallengesPanel v-else-if="activeTab === 'dailyChallenges'" @changed="loadOverview" />
    <AdminContentPanel v-else-if="activeTab === 'content'" @changed="loadOverview" />
    <AdminUsersPanel v-else-if="activeTab === 'users'" />
    <AdminSubjectsPanel v-else-if="activeTab === 'subjects'" />
    <AdminLeaguesPanel v-else />
  </div>
</template>
