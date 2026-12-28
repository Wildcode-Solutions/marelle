# Notes de la refonte

Demandes à garder avec la branche `refonte/interface-cahier`.

- [x] Admin : pouvoir valider des questions et leurs réponses par groupe.
      Onglet **À valider**, par question, par thème ou toute la page, avec annulation.
- [x] Rendre le thème des questions visible uniquement pour les admins.
      Le serveur n’envoie plus le nom du thème aux élèves (Marelle du jour et progrès).
- [x] À la création d’une Marelle, un bouton pour en générer une au hasard.
      Bouton **Tirer au sort**, qui respecte les filtres et évite les questions déjà jouées.
- [x] Supprimer les questions libres.
      Elles sont archivées, pas effacées : les réponses déjà données par les élèves sont conservées.
- [x] Revoir les textes à trous, avec une interface moderne comme Duolingo.
      Banque de mots à toucher, avec des mots pièges.

## Avant de mettre en production

- [ ] Appliquer la migration `0010` (`npm run db:migrate:remote`), puis déployer. Le nouveau code lit
      la colonne `distractors` : sans la migration, les questions ne se chargent plus.
