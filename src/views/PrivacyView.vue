<template>
  <div class="page stack">
    <PageHeader title="Politique de confidentialité" />
    <article class="card section stack">
      <p>Marelle est une application de révision éditée par Wildcode Solutions.</p>
      <h2>Données utilisées</h2>
      <p>Marelle utilise ton adresse e-mail, ton pseudo, ton niveau scolaire et tes préférences de profil pour créer et personnaliser ton compte. Tes réponses, tes résultats et ton activité servent à afficher ta progression, tes badges et ton classement. Ton pseudo, ton avatar et tes points peuvent être visibles par les autres élèves de ta ligue.</p>
      <p>Pour te connecter par e-mail, Marelle conserve une empreinte de ton mot de passe. Si tu choisis Google ou Apple, Marelle reçoit un identifiant de connexion et, lorsque le fournisseur la transmet, une adresse e-mail. Apple peut fournir une adresse relais.</p>
      <h2>Fonctionnement du service</h2>
      <p>Marelle utilise des cookies de session pour te garder connecté. Les événements de connexion et les journaux techniques aident à faire fonctionner le service et à diagnostiquer les incidents. Cloudflare héberge l’API et la base de données. Le site web est hébergé chez Hostinger. Google ou Apple traite la connexion lorsque tu choisis son service.</p>
      <p>Si tu actives les rappels, l’heure choisie est enregistrée sur ton appareil. Tu peux les désactiver dans ton profil ou dans les réglages de ton appareil.</p>
      <h2>Gérer tes données</h2>
      <p>Tu peux modifier ton profil dans l’app. Tu peux supprimer ton compte et les données de révision associées depuis l’app ou sur le web. Des copies de sauvegarde et des journaux techniques peuvent subsister jusqu’à leur expiration.</p>
      <p><RouterLink class="link-btn" :to="{ name: 'delete-account' }">Supprimer mon compte et mes données</RouterLink></p>
      <p>Pour demander l’accès à tes données, leur rectification ou poser une question, contacte Wildcode Solutions à <a href="mailto:wildcode.contact@gmail.com">wildcode.contact@gmail.com</a>.</p>
    </article>
  </div>
</template>

<script setup lang="ts">
import PageHeader from "@/components/PageHeader.vue";
</script>
