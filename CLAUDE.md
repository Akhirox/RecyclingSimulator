# CLAUDE.md — Simulateur de centre de recyclage (titre provisoire)

Jeu de simulation en première personne, dans le navigateur. Le joueur gère son propre centre de recyclage : il reçoit des cargaisons, trie à la main, revend les matériaux et débloque progressivement des machines.

**Le document de game design complet est dans `docs/GDD.md`. Lis-le avant toute nouvelle fonctionnalité.**
La feuille de route et la définition de la v0.1 sont à la fin du GDD.

## Objectif actuel

Livrer une **v0.1 jouable et testable** (voir `docs/GDD.md` § 12), puis itérer par petites mises à jour.
Priorité absolue : **le geste de tri à la main doit être agréable**. Si ce n'est pas fun, rien d'autre ne compte.

## Stack

- **TypeScript** (strict) + **Vite**
- **three.js** pour le rendu
- **@dimforge/rapier3d-compat** pour la physique (WASM)
- **Vitest** pour les tests de logique
- Interface : HTML/CSS en surcouche du canvas (pas de framework UI pour la v0.1)
- Pas de React, pas de moteur supplémentaire.

## Commandes

```bash
npm install
npm run dev      # serveur de dev
npm run build    # build de production (dossier dist/, statique)
npm run test     # tests Vitest
```

## Architecture (à respecter)

```
src/
  main.ts            # point d'entrée, bootstrap
  core/              # boucle de jeu (pas fixe 60 Hz pour la physique), bus d'événements, input
  state/             # GameState : données pures, sérialisables en JSON
  systems/           # logique pure : économie, cycle des journées, offres, environnement
  physics/           # monde Rapier, fabrique de corps, mise en veille, pooling
  render/            # scène, lumières, matériaux, caméra
  player/            # contrôleur FPS, attraper/porter/lancer
  entities/          # objets, bennes, camion, décharge
  ui/                # écrans HTML : offres, HUD, bilan, debug
  data/              # TOUTES les valeurs d'équilibrage (matériaux, objets, prix, offres)
  i18n/fr.ts         # tous les textes affichés au joueur
tests/
docs/
  GDD.md
CHANGELOG.md
```

### Règles d'architecture

1. **Séparer l'état de jeu de l'affichage.** `state/` et `systems/` n'importent **jamais** three.js ni Rapier. Ils manipulent des données pures. C'est indispensable pour la sauvegarde et pour la future **coop** (l'hôte fait autorité).
2. **Toutes les valeurs d'équilibrage vivent dans `src/data/`** : prix, masses, capacités, durées, probabilités. Aucun nombre magique dans la logique.
3. **Le GameState doit pouvoir s'écrire et se relire en JSON.** La sauvegarde se fait dans localStorage à la fin de chaque journée.
4. **Pas d'assets externes en v0.1.** Les objets sont faits de primitives three.js assemblées, en low-poly et `flatShading`. Les couleurs suivent le code couleur des matériaux (GDD § 10).
5. **Physique : pas fixe à 60 Hz**, découplé du rendu (accumulateur). Les objets immobiles se mettent en veille. Budget : 400 corps dynamiques actifs au maximum.
6. **Entrées clavier : utiliser `KeyboardEvent.code`** (`KeyW`, `KeyA`…) pour que ZQSD sur AZERTY et WASD sur QWERTY fonctionnent sans configuration.
7. **Code et identifiants en anglais, textes du joueur en français** (dans `i18n/fr.ts`).

## Méthode de travail

- Avancer par **petits incréments**. Le jeu doit rester **lançable et jouable après chaque étape**.
- Après chaque fonctionnalité : `npm run build` et `npm run test` doivent passer.
- Écrire des tests Vitest pour la logique pure (économie, pureté des bennes, tirage des lots, bilan).
- Cocher les cases de la feuille de route dans `docs/GDD.md` § 12 et ajouter une entrée dans `CHANGELOG.md`.
- En cas de doute sur une règle de jeu, choisir l'option la plus simple et la noter dans le CHANGELOG (section « Décisions »), plutôt que de bloquer.
- Ne pas implémenter les fonctionnalités marquées « hors v0.1 » sans qu'on le demande.
- Garder un **panneau de debug** (touche F3) à jour : FPS, nombre de corps physiques actifs, argent, boutons de triche (ajouter de l'argent, faire apparaître un lot, finir la journée).
