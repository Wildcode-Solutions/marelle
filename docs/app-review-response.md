# Réponse à App Review — Marelle iOS 1.0

## Parcours vidéo à enregistrer

Utilise un iPhone physique avec la dernière version d’iOS installée. Démarre l’enregistrement avant de toucher l’icône Marelle et garde le parcours naturel, sans montage :

1. Lance Marelle depuis l’écran d’accueil et montre l’ouverture complète de l’app.
2. Connecte-toi avec le compte élève de démonstration déjà renseigné dans **App Store Connect → App Review → Sign-In Information**. Le mot de passe reste masqué à l’écran.
3. Depuis l’accueil, ouvre la Marelle du jour.
4. Réponds à quelques questions, montre le retour après une réponse et avance jusqu’à l’écran de résultat.
5. Ouvre le suivi de progression et, si le compte le permet, une erreur à retravailler.
6. Termine sur l’accueil ou la progression. Évite de montrer des notifications, adresses ou données personnelles réelles.

La vidéo doit commencer au lancement de l’app et montrer le flux habituel sur un appareil physique, pas dans le simulateur. Remplace les crochets ci-dessous par le modèle exact de l’iPhone et sa version iOS, puis joins la vidéo à la réponse App Review.

## Réponse complète à coller dans « Reply to App Review »

```text
Hello App Review Team,

Thank you for your feedback. Marelle is ready for review. The requested screen recording is attached to this reply. It was captured on a physical [iPhone model] running iOS [version]. It starts by launching Marelle and shows the demo student signing in, opening the daily challenge, answering questions, viewing the result, and checking learning progress.

1. Purpose and audience
Marelle is a French-language study and revision app for students aged 13 and older, as well as adult learners. It helps users build a regular study habit through short daily challenges, exercises, feedback, progress tracking, and review of questions they missed. Its subject matter and school levels are based on the French education system.

2. Setup and access
Launch the app and sign in with the demo student credentials entered in App Store Connect under App Review Information → Sign-In Information. This account uses email and password and does not require Google Sign-In, Apple Sign-In, or a verification code. From the home screen, open the daily challenge to access the main student flow. The demo account is a student account; there are no other account roles required for this review.

3. External services
The app API and database use Cloudflare Workers and Cloudflare D1. The public website is hosted by Hostinger. Users may choose Google Sign-In or Sign in with Apple; the demo account does not require either provider. Mistral is used only in the administrator interface to generate draft exercise suggestions. An administrator reviews and publishes those suggestions; students do not use the Mistral feature. Study reminders are scheduled locally on the device. Marelle does not use in-app purchases or third-party advertising.

4. Regional availability
The app currently has a French interface and French educational content. Its core app functionality is the same in each available region; the subjects and school levels reflect the French education system. The app is not currently localized into other languages.

5. Content rights and regulated services
Marelle is an educational revision app and does not operate in a regulated industry. Its exercises are created for Marelle or generated as draft suggestions for administrator review. It does not display or provide access to protected third-party content.

6. Purchases
Marelle is free. It has no in-app purchases, subscriptions, or paid digital goods.

The demo credentials are also available in the App Review Information section. Please let us know if you need any additional information.

Kind regards,
Wildcode Solutions
```

## Version courte pour le champ « Notes »

```text
The requested physical-device screen recording is attached to our App Review reply. It was recorded on a physical [iPhone model] running iOS [version], and shows app launch, demo student sign-in, a daily challenge, question feedback, results, and progress.

Use the demo student credentials in App Review Information → Sign-In Information. This account does not require Google/Apple sign-in or a verification code. The app is a French-language revision app for students aged 13+ and adults, based on French school subjects and levels. Its API/database use Cloudflare Workers and D1; the website is hosted by Hostinger. Google and Apple sign-in are optional. Mistral is used only in the admin interface to create draft exercises, which an administrator reviews before publication. Reminders are local notifications. There are no in-app purchases or paid goods, no third-party ads, and no region-specific functionality beyond French language and curriculum. Marelle is not a regulated service and does not provide protected third-party content.
```

## À vérifier avant envoi

- Joindre effectivement la vidéo et remplacer `[iPhone model]` / `[version]` par les valeurs réelles.
- Vérifier sur l’iPhone que le compte élève de démonstration peut se connecter et que le parcours filmé fonctionne.
- Vérifier que la bibliothèque de questions en production ne contient pas de contenu tiers protégé. Si elle en contient, corriger la section « Content rights » avant d’envoyer.
