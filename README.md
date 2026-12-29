# Marelle

Application Vue 3 dont le front et l’API sont déployables ensemble sur Cloudflare Workers. L’API
utilise directement le binding D1 `env.DB` : aucun serveur Node, PostgreSQL ou processus PM2 n’est
nécessaire.

## Architecture

| Élément | Technologie |
| --- | --- |
| Front | Vue 3, Vite, Vue Router |
| API | Cloudflare Worker TypeScript |
| Base | Cloudflare D1 |
| Authentification | Mot de passe PBKDF2 et session HttpOnly stockée dans D1 |
| Tests | Vitest et runtime local Cloudflare |

Le Worker traite `/api/*`. En production Cloudflare peut aussi servir le contenu statique de
`dist/`, avec le fallback SPA configuré dans `wrangler.jsonc`.

## Lancer le projet en local

Prérequis : Node.js 22 ou 24.

```bash
npm ci
npm run db:migrate:local
npm run dev
```

Le front est disponible sur `http://localhost:5173` et le Worker local sur
`http://127.0.0.1:8787`. Vite transmet automatiquement les requêtes `/api` au Worker.

La base D1 locale est séparée de la base distante Cloudflare. Pour repartir de zéro en local, il
suffit de supprimer les données locales Wrangler dans `.wrangler/`, puis de rejouer les migrations.

## Variables locales

Copier `.env.example` vers `.env` si nécessaire :

```dotenv
VITE_API_URL=
VITE_GOOGLE_CLIENT_ID=
```

`VITE_API_URL` reste vide quand le front et le Worker partagent le même domaine. Pour une
application Capacitor ou un front hébergé séparément, utiliser l’URL HTTPS publique du Worker.

Le binding D1 n’utilise aucun jeton API dans `.env`. Wrangler s’authentifie auprès de Cloudflare
avec `npx wrangler login`, ou avec un secret `CLOUDFLARE_API_TOKEN` fourni par la CI.

## Base D1

La configuration D1 se trouve dans `wrangler.jsonc`. Les migrations sont dans `migrations/`.

```bash
# Base locale
npm run db:migrate:local

# Base Cloudflare distante
npx wrangler login
npm run db:migrate:remote
```

La migration `0003_add_authentication.sql` ajoute les mots de passe et les sessions. La migration
`0008_add_login_analytics.sql` ajoute l’historique des connexions utilisé par l’administration. La
migration `0010_retire_free_answers_and_add_distractors.sql` archive les questions libres et ajoute
les mots pièges des textes à trous. Il faut appliquer les migrations sur la base distante avant de
déployer la version correspondante.

## Espace administrateur

Un compte ayant le rôle `admin` voit le lien **Admin** dans la navigation et peut accéder à
`/admin`. Toutes les routes d’administration vérifient aussi le rôle côté Worker : masquer le lien
dans le front ne constitue pas la protection.

Pour attribuer le rôle au premier administrateur, remplace l’adresse e-mail puis exécute la commande
sur la base voulue :

```bash
# Développement local
npx wrangler d1 execute marelle-db --local \
  --command "UPDATE users SET role = 'admin' WHERE email = 'admin@example.com'"

# Production Cloudflare
npx wrangler d1 execute marelle-db --remote \
  --command "UPDATE users SET role = 'admin' WHERE email = 'admin@example.com'"
```

L’administration est découpée en onglets :

- **Vue d’ensemble** : ce qui reste à faire (brouillons à relire, Marelles à programmer), les
  volumes et les connexions récentes.
- **À valider** : tous les brouillons avec leur correction, regroupés par thème. On coche une
  question, un thème ou toute la page, puis on valide ou on archive d’un coup.
- **Marelles** : l’agenda des Marelles du jour. **Tirer au sort** compose une Marelle de cinq
  questions publiées : il respecte les filtres choisis, varie les matières et les types d’exercice,
  et évite les questions déjà jouées.
- **Questions** : les thèmes et leurs questions. Un thème désactivé ne propose plus ses questions
  pour les Marelles. Le nom des thèmes n’est envoyé qu’aux administrateurs.
- **Comptes**, **Matières** et **Ligues** : profils et droits, catalogue, participation.

Types d’exercice : QCM de 2 à 6 réponses, vrai ou faux, calcul, texte à trous, mise en ordre et
association. Une question peut rester en brouillon, être publiée ou être archivée.

Dans un texte à trous, l’élève place des mots-étiquettes. La banque mélange les bonnes réponses et
les **mots pièges** de la question ; s’il n’y en a pas, Marelle en emprunte aux autres textes à trous
publiés de la même matière et du même niveau. Sans assez de mots, l’élève écrit ses réponses.

## Génération de questions par IA (Mistral)

Dans l’onglet **Questions** de l’administration, le bouton **Générer** d’un thème demande à Mistral
10 questions variées sur ce thème. L’administrateur choisit celles à garder ; elles sont ajoutées en
brouillon et passent par la même validation que les questions saisies à la main.

La clé API reste côté Worker et n’est jamais envoyée au navigateur.

```bash
# Développement local : renseigner la clé dans .dev.vars (ignoré par git, contrairement à .env)
MISTRAL_API_KEY=...

# Production
npx wrangler secret put MISTRAL_API_KEY
```

Le modèle utilisé par défaut est `mistral-large-latest`. Il peut être changé avec la variable
facultative `MISTRAL_MODEL` (par exemple `mistral-small-latest`, plus rapide et moins cher).

## Déployer sur Cloudflare

Le chemin le plus simple déploie le front, le Worker et le binding D1 ensemble :

```bash
npx wrangler login
npm run db:migrate:remote
npm run deploy
```

`npm run deploy` vérifie les types, compile le front puis publie le Worker et ses assets. La base D1
n’est jamais supprimée par cette commande.

### Connexion Google et Apple

Les boutons de connexion sociale passent par le Worker et créent une session Marelle normale.
Avant de les utiliser en production :

1. Créer un client OAuth Web Google et déclarer l’URI de redirection
   `https://marelle.wildcode-solutions.com/api/auth/oauth/google/callback`.
2. Créer un identifiant de service Apple et déclarer
   `https://marelle.wildcode-solutions.com/api/auth/oauth/apple/callback`. Configurer Sign in with
   Apple et générer un `client_secret` JWT Apple valide.
3. Enregistrer les secrets dans Cloudflare Workers → Settings → Variables and Secrets :
   `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APPLE_CLIENT_ID`, `APPLE_CLIENT_SECRET`.
   Les deux identifiants client ne sont pas secrets, mais peuvent être ajoutés au même endroit.
4. Appliquer la migration puis déployer le Worker :

```bash
npm run db:migrate:remote
npm run deploy
```

Google et Apple associent automatiquement une identité à un compte existant seulement après
validation de l’adresse e-mail par le fournisseur. Apple peut masquer cette adresse avec son relais
privé. Le `client_secret` Apple expire : il faut le renouveler avant son expiration.

## Garder le front sur un VPS

Le VPS ne sert alors que les fichiers statiques : PM2 n’est pas utile.

1. Déployer le Worker et lui attribuer de préférence un sous-domaine HTTPS, par exemple
   `api.example.com`.
2. Renseigner l’origine du front dans `ALLOWED_ORIGINS` dans `wrangler.jsonc`, par exemple
   `https://marelle.example.com`, puis redéployer le Worker.
3. Créer `.env.production` sur le VPS :

```dotenv
VITE_API_URL=https://api.example.com
```

4. Compiler et servir `dist/` avec Nginx :

```bash
npm ci
npm run build
```

Nginx doit utiliser `try_files $uri $uri/ /index.html;` pour que Vue Router fonctionne au
rafraîchissement. Aucun proxy vers un port Node n’est nécessaire. Pour l’API OAuth, Nginx doit
transmettre `/api/` au Worker Cloudflare tout en gardant le nom d’hôte public dans l’en-tête
`Host`, afin que les URL de retour Google et Apple restent sur `marelle.wildcode-solutions.com`.

### Déploiement automatique du front

Le workflow GitHub Actions `CI` peut publier automatiquement `dist/` sur le VPS après chaque push
sur `main` et seulement si les tests et la compilation réussissent. Il synchronise les fichiers
vers `/var/www/projects/marelle/dist/`. La configuration de proxy API est dans
[`deploy/nginx-marelle-api.conf`](deploy/nginx-marelle-api.conf).

Configurer ces secrets dans **Settings → Secrets and variables → Actions** du dépôt GitHub :

| Secret | Valeur |
| --- | --- |
| `VPS_HOST` | Adresse publique ou nom DNS du VPS |
| `VPS_USER` | Utilisateur SSH de déploiement, avec écriture dans `dist/` |
| `VPS_SSH_PRIVATE_KEY` | Clé privée dédiée au déploiement |
| `VPS_KNOWN_HOSTS` | Clé d’hôte SSH vérifiée du VPS, au format `known_hosts` |
| `VPS_PORT` | Port SSH si différent de `22` (facultatif) |

La clé SSH doit être installée côté VPS dans le compte de déploiement. Limiter ce compte à
l’écriture du dossier `dist/` ; ne pas utiliser `root` pour la clé GitHub Actions.

## API

| Méthode | Route | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Vérifie l’accès à D1 |
| `POST` | `/api/auth/register` | Crée un compte et une session |
| `POST` | `/api/auth/login` | Ouvre une session |
| `POST` | `/api/auth/logout` | Révoque la session |
| `GET` | `/api/auth/me` | Retourne l’utilisateur connecté |
| `GET` | `/api/dashboard` | Retourne le tableau de bord authentifié |
| `GET` | `/api/admin/overview` | Retourne les indicateurs réservés aux administrateurs |
| `GET` | `/api/admin/leagues` | Retourne les statistiques générales des ligues |
| `GET` | `/api/admin/users` | Liste paginée des comptes (`role=student`, `admin` ou `all`) |
| `PATCH` | `/api/admin/users/:id` | Modifie un profil ou son rôle |
| `GET` | `/api/admin/catalog` | Liste les matières et niveaux disponibles |
| `GET`, `POST` | `/api/admin/themes` | Liste ou crée les thèmes pédagogiques |
| `PATCH` | `/api/admin/themes/:id` | Modifie un thème |
| `POST` | `/api/admin/themes/:id/generate-questions` | Propose 10 questions générées par Mistral (non enregistrées) |
| `GET`, `POST` | `/api/admin/questions` | Liste ou crée les questions d’un thème (`status=draft` : brouillons de tous les thèmes) |
| `PATCH` | `/api/admin/questions` | Change le statut de 1 à 100 questions à la fois |
| `PATCH` | `/api/admin/questions/:id` | Modifie une question et ses réponses |
| `GET` | `/api/subjects?level=6e` | Liste les matières d’un niveau |

Les sessions utilisent un cookie `HttpOnly`, `Secure` en HTTPS et expirent après 30 jours.

## Vérifications

```bash
npm test
npm run typecheck
npm run build
npx wrangler deploy --dry-run
```

Les tests appliquent les migrations dans une base D1 locale isolée et ne modifient jamais la base
distante.

## Interface

Les styles sont dans `src/styles/`, un fichier par rôle : `tokens.css` (couleurs, papier, polices),
`base.css`, `ui.css` (boutons, champs, fenêtres), `shell.css` (navigation), puis `student.css`,
`play.css` et `admin.css`. Les couleurs suivent le stylo quatre couleurs : bleu pour agir, vert pour
juste, rouge pour corriger, noir pour lire. Les polices Lexend et Playwrite FR Moderne sont servies
par l’application.

## Arborescence

```text
├── migrations/                 # Schéma et évolutions D1
├── src/                        # Application Vue
├── tests/                      # Tests du Worker avec D1 local
├── worker/                     # API Cloudflare Worker
├── worker-configuration.d.ts   # Types générés par Wrangler
├── vite.config.ts
└── wrangler.jsonc
```
