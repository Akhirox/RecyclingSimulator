# Game Design Document — Simulateur de centre de recyclage

*Titre provisoire. Version du document : 0.1 — décembre 2026.*

---

## 1. Pitch

Tu ouvres ton propre centre de recyclage. Chaque jour, des camions arrivent :

- certains clients **te paient** pour que tu les débarrasses de déchets sans valeur, que tu dois éliminer proprement ;
- des ferrailleurs **te vendent** des lots de ferraille au contenu incertain, que tu tries, valorises et revends.

Tu commences seul, à trier à la main en première personne. Puis tu investis dans des machines (aimants, convoyeurs, broyeurs, presses) et des employés jusqu'à automatiser ton usine. Tout ça sans transformer ton terrain en catastrophe écologique.

**Genre** : simulation / gestion, première personne, ton **arcade mais crédible**. Pas éducatif, mais les ordres de grandeur sont respectés : le cuivre vaut cher, l'acier peu.
**Plateforme** : navigateur (three.js), puis possiblement Steam via un emballage Electron ou Tauri.
**Mode** : solo. La **coop** est prévue plus tard, l'architecture doit la permettre.

## 2. Piliers de design

1. **Le toucher** : attraper, porter et lancer des objets physiques doit être satisfaisant. Le bruit de la ferraille qui tombe dans la benne est une récompense.
2. **Le pari** : un lot acheté est une pochette surprise. On peut tomber sur une bobine de cuivre comme sur un tas de rouille sans valeur.
3. **La contrainte** : l'espace, le temps, la capacité de la décharge et l'environnement sont limités. On ne peut pas tout accepter.
4. **La progression** : du tri à la main à l'usine automatisée. Chaque machine doit supprimer une corvée qu'on a vraiment ressentie.

## 3. Boucle de jeu

*Section refondue deux fois en décembre 2026. Premier test : plus de choix d'offres le matin. Deuxième retour du testeur : plus rien à accepter ni à refuser. Les clients viennent d'eux-mêmes et l'objectif du jour est de tout traiter avant la fermeture. C'est le joueur qui choisit quand faire grossir son centre.*

### 3.1 Les trois boucles imbriquées

| Échelle | Boucle | Ce qui accroche le joueur |
|---|---|---|
| **Minute** | Un véhicule arrive, déverse son chargement, on trie, on lance dans la benne. | Le geste (attraper, lancer loin, le « clang »), le « +6 kg cuivre », la surprise du contenu. |
| **Journée** | **Tout traiter avant 19 h** : garder la zone de déchargement dégagée pour que les véhicules suivants puissent décharger, vider les bennes déposées avant le retour du chauffeur, vendre au bon moment. On peut **commander des livraisons** en plus si on se sent large. | Un objectif clair et visible (« Véhicules 4/7 · À traiter : 120 kg »), la tension de la fin de journée, le pari d'une commande en plus. |
| **Semaine** | Enchaîner les journées réussies (la **série**), et quand c'est trop facile, **développer le centre** : publicité, artisans, bennes de chantier, gravats, câbles. Financer l'équipement, tenir l'impact et le taux de recyclage. | Le joueur règle lui-même sa difficulté : chaque extension rapporte plus, mais remplit davantage la journée. |

### 3.2 Déroulé d'une journée

1. **8 h : ouverture.** Pas de menu : la journée démarre directement. Le **planning du jour** est déjà tiré : la liste des clients et leur heure d'arrivée, visible sur l'ordinateur du bureau. Le HUD affiche l'heure, l'argent, les véhicules arrivés sur le total prévu, la masse à traiter et l'objectif du jour.
2. **8 h → 16 h 30 : les arrivées.** Les véhicules arrivent par la route, **sans rien à accepter**. Chaque client attend son tour au portail, s'arrête sur la balance où le joueur l'accueille (§ 4.6), et paie son droit d'entrée quand il décharge : un client qui n'a pas pu décharger avant la fermeture (zone pleine) repart sans payer. Le premier arrive dès l'ouverture, et il y en a moins vers midi.
3. **Le tri, en continu.** Un véhicule à la fois entre, déverse dans la zone de déchargement, puis repart. Les porte-bennes, eux, déposent leur benne et reviendront la chercher (§ 4.3). Le joueur trie vers les bennes et la décharge.
4. **Les commandes, si on veut.** Sur l'ordinateur, 3 livraisons de ferraille sont proposées chaque matin (§ 4.2). On les paie à la commande, et elles arrivent 15 à 35 minutes plus tard. Elles sont rentables pour qui trie bien, mais elles s'ajoutent à ce qu'il faut traiter avant la fermeture.
5. **La vente, quand on veut.** Depuis l'ordinateur, le joueur vend le contenu d'une benne au cours du moment (§ 5.4).
6. **L'objectif du jour : tout traiter.** Quand tous les véhicules prévus sont venus et qu'il ne reste plus rien sur le site (ni au sol, ni dans une benne déposée), un message l'annonce et on peut fermer le centre au bureau. À 19 h, la journée se termine de toute façon. Un **compte à rebours** sous la barre du haut (« Fermeture dans m:ss ») passe à l'orange à 2 minutes réelles de la fin, puis au rouge clignotant à 1 minute, avec un message à chaque palier.
7. **Le bilan du soir.**
   - Journée réussie : une prime de 60 €, plus 15 € par jour de série (jusqu'à +150 €).
   - Journée ratée : des frais de stockage de 0,10 €/kg laissé sur le site (le même tas est facturé chaque soir), et la série retombe à zéro.
   - Ensuite : les recettes (droits d'entrée, ventes, bennes déposées), les dépenses (livraisons commandées, décharge, charges fixes, amende), le solde, l'impact et le taux de recyclage. Si la journée est réussie, le bilan suggère de développer le centre.
   - Enfin, la boutique et la sauvegarde automatique.

Les bennes ne sont **pas** vidées automatiquement le soir : ce qui n'est pas vendu reste dedans. Les objets non triés restent au sol et comptent dans la journée suivante.
La journée va de 8 h à 19 h et dure environ **13 minutes réelles** (valeur réglable). Après la dernière arrivée (16 h 30), il reste au moins 2 minutes réelles pour finir de trier. La décharge permet toujours de « tout traiter » vite, mais elle coûte de l'argent et de l'impact, et le métal jeté y est perdu : c'est l'arbitrage du soir.

### 3.3 Coûts fixes

Le centre a des **charges quotidiennes** (électricité, assurance, location du terrain) : 40 € par jour au départ, débitées au bilan. Elles créent une pression douce : une journée sans rien faire fait perdre de l'argent.

### 3.4 Aménager sa cour

Le joueur organise son espace comme il veut : il regarde une benne de tri, appuie sur **F**, puis la benne suit son regard sur une grille de 0,5 m. La molette la tourne d'un quart de tour, et un clic la pose si son empreinte au sol est verte. Le clic droit ou F annule.
- Les bennes sont **semi-enterrées**, comme dans une vraie déchetterie : la benne est dans une fosse bordée de béton, et son rebord arrive à 0,8 m du sol. Le matériau est peint sur ses deux grands côtés, sans panneau. Une barrière invisible empêche le joueur de sauter dedans (il ne pourrait pas en ressortir), mais les objets la traversent. La fosse suit la benne quand on la déplace.
- On ne peut rien poser sur les zones réservées : chemin des véhicules, zone de déchargement, emplacements des bennes déposées, abords de la décharge et du bureau. La **décharge ne bouge pas**.
- Le **garage des robots** (§ 8.7) occupe le coin nord-ouest, déjà réservé au décor : il ne gêne rien et ne se déplace pas. Les robots s'adaptent à la cour, le joueur n'a rien à poser pour eux.
- Le **bureau** est une cabane où l'on entre. L'écran du PC affiche en direct l'heure, la caisse et les clients qui attendent ; cliquer dessus (ou E) ouvre l'interface en grand.

- Pendant la pose, on voit le **vrai modèle en fantôme** (machine ou benne, du bon côté, avec sa vitesse) : vert si la place convient, rouge sinon. Des flèches montrent le sens de la ligne.

### 3.5 Premiers pas

Une nouvelle partie guide le joueur en 8 étapes, dans l'ordre : attraper, trier un métal, jeter un déchet, réussir un lancer de 4 m, enchaîner 3 bons tris, installer un module, vendre une benne, vider le site. Une carte à gauche de l'écran donne l'étape et la touche ; une flèche montre l'endroit quand c'est utile. Chaque étape donne de l'expérience, et la dernière 100 €. Une ancienne sauvegarde saute ces étapes.

**Astuces.** Ensuite, 21 cartes « Astuce » s'affichent une seule fois, au moment où leur sujet se présente : première erreur de tri, quai presque plein, benne bien remplie, pesée suspecte, première machine en stock… Jamais deux à la fois, avec une pause entre elles. Tout se relit à tout moment dans le **carnet de bord** (touche H). Les seuils sont dans `data/tips.ts`.

### 3.6 Des journées différentes

- **Événement du jour** : 55 % des journées ont un événement, jamais deux fois le même de suite. Cours d'un métal qui flambe, grand nettoyage (plus de clients), lendemain de brocante (plus de trouvailles), taxe sur l'enfouissement, visite de l'inspecteur (prime si 2 erreurs au plus), journée calme.
- **Annonce la veille** : le bilan et la boutique annoncent l'événement du lendemain. On peut donc garder son cuivre pour demain.
- **Météo** : soleil, nuages, pluie ou brume. Elle change l'ambiance, et aide à juger une excuse à l'accueil (§ 4.6).
- **Note du jour** (S, A, B, C ou D) : site vidé (55 points), peu d'erreurs de tri (30 points, à 0 pour 12 % d'erreurs), site vidé en avance (15 points, au complet avec 90 min d'avance). Une bonne note donne de l'expérience.

## 4. Les clients et le planning

### 4.1 La route et les véhicules

Une route départementale longe le site au sud. Les clients attendent sur le bas-côté, devant le portail **ENTRÉE** (à l'est). Le site est un **circuit à sens unique**, comme une vraie déchetterie : on entre, on s'arrête sur le **pont-bascule** devant la barrière, on demande à décharger, puis on longe la cour par la voie interne, on recule à quai (zone de déchargement ou emplacement de dépose), puis on repart dans le même sens et on ressort par le portail **SORTIE** (à l'ouest). Personne ne fait demi-tour sur place. Au sud de la voie : le bureau, une pelouse avec table de pique-nique et le parking du personnel. La taille du véhicule annonce la taille du chargement :

| Véhicule | Charge typique | Disponible |
|---|---|---|
| Voiture (coffre) | 30 – 90 kg | dès le départ |
| Voiture avec remorque | 100 – 300 kg | dès le départ |
| Pick-up | 90 – 220 kg | dès le départ |
| Triporteur (rare, à vélo) | 20 – 50 kg | dès le départ |
| Fourgonnette | 200 – 500 kg | extension « Accueil des artisans » |
| Camion plateau | 200 – 500 kg | extension « Accueil des artisans » |
| Camion-benne | 500 – 1 200 kg | extension « Gravats de démolition » |
| Camion porte-benne (benne déposée, § 4.3) | 150 – 400 kg | extension « Location de bennes de chantier » |

**Chargement visible** : sur le pick-up, le camion plateau, le triporteur et la remorque, on voit de vrais objets du chargement, ceux du thème d'abord (§ 4.2). Ils sortent vraiment au déchargement. Une voiture porte parfois un de ses objets sur le toit.

**Petites touches** : peluche, plante ou danseuse sur le tableau de bord, dés ou sapin au rétroviseur, chien sur le siège passager, autocollants à l'arrière, coffre de toit, canoë ou échelle, mascotte sur la calandre d'un camion. Réglages dans `data/vehicles.ts` (`charms`).

**Conduite** : les véhicules accélèrent, ralentissent avant les virages et freinent jusqu'à l'arrêt. Leur cap suit la courbe de la route. Les roues tournent et les roues avant braquent. La caisse plonge au freinage et penche dans les virages. La remorque est articulée sur sa boule d'attelage : en marche avant, elle suit la voiture ; en marche arrière, le conducteur la garde dans l'axe.

Jusqu'à **4 véhicules** attendent en file au portail. Si la file est pleine, le suivant arrive 10 minutes plus tard. Un véhicule n'avance sur la balance que s'il aura où aller : un quai sous son seuil, ou un emplacement de dépose libre. Les camions qui viennent reprendre une benne passent la barrière sans s'arrêter.

### 4.2 Le planning et les commandes (sur l'ordinateur)

Chaque matin, le **planning du jour** est tiré : 6 clients au départ, plus ceux qu'apportent les extensions (§ 8.1). Leurs heures sont réparties sur la journée. Le contenu de chaque chargement est décrit de façon **vague**, par une catégorie et une masse approximative :

| Catégorie | Contenu réel (tirage) | Droit d'entrée | Disponible |
|---|---|---|---|
| **Tout-venant** | Surtout des déchets ultimes, un peu de métal | 0,30 €/kg | dès le départ |
| **Encombrants** | Pneus, planches, bidons, jantes | 0,32 €/kg | dès le départ |
| **Ferraille** | Acier surtout, un peu d'alu, parfois du cuivre | 0,06 €/kg (la valeur est dans la revente) | dès le départ |
| **Démolition** | Poutrelles, profilés, bois, tuyaux | 0,18 €/kg | extension « Gravats » |
| **Câbles et électrique** | Cuivre, alu, déchets | 0,06 €/kg | extension « Câbles » |

- Le droit d'entrée est multiplié par un facteur aléatoire (0,85 à 1,25), puis encaissé **à l'arrivée** du client.
- Le contenu réel reste une **pochette surprise** (pilier 2) : masse ±15 % et une « chance » par lot.
- **Chargements à thème** : un peu plus de la moitié des chargements racontent une histoire (Cuisine rénovée, Fin de vide-grenier, Atelier vélo, Fin de chantier… 14 thèmes dans `data/themes.ts`), apportés par un véhicule qui va avec. Le nom s'affiche au planning, à l'arrivée et à l'accueil. Un thème change **quels** objets viennent, jamais la masse de chaque matériau : un kilo vaut autant qu'un kilo ordinaire. Les commandes n'ont pas de thème.
- **Zone de déchargement saturée** : un véhicule ne déverse que si la zone contient moins de 400 kg d'objets. Sinon il attend au portail. Il faut trier pour faire de la place, sinon la journée prend du retard.
- **Commandes facultatives** : chaque matin, 3 livraisons de ferraille (et de câbles une fois l'extension achetée) sont proposées, de 150 à 1 000 kg. Prix = valeur attendue pour un bon trieur × 0,6 à 0,9. Le lot est payé à la commande, puis livré 15 à 35 minutes plus tard. On ne peut plus commander après 16 h.

### 4.3 Les bennes déposées (porte-benne) : le traitement chronométré

*Idée du testeur : elle justifie physiquement l'urgence.*

Certains clients viennent en **camion porte-benne**. Ils **déposent leur benne pleine** sur un emplacement marqué de la cour, puis repartent. Le chauffeur reviendra chercher sa benne **vide**.
- Le joueur doit **vider la benne à la main** : sortir les objets un par un et les trier, soit directement vers les bennes de tri, soit au sol pour plus tard.
- Le client paie un **droit d'entrée majoré** (0,30 €/kg, tarif à part), mais seulement au moment où le chauffeur récupère sa benne.
- **Délai annoncé** à la dépose, par exemple « à vider avant 11 h 30 ». Il dépend du poids : 60 min + 0,35 min/kg (≈ 2 h pour 200 kg, ≈ 3 h 20 pour 400 kg). Le minuteur est visible sur la benne (un écran comme les balances) et dans le HUD.
- **Pénalité progressive** : à l'heure dite, si la benne n'est pas vide, le chauffeur attend et le paiement fond **linéairement** avec le retard. Il atteint **0 €** quand le retard égale le délai initial (avec 1 h 30 de délai, plus rien à 3 h de retard). Le chauffeur reprend alors sa benne telle quelle : le joueur perd aussi les objets encore dedans (pas de bénéfice).
- Benne vidée **avant** l'heure : le chauffeur vient la chercher tout de suite et paie plein tarif.
- L'emplacement de dépose est limité (2 bennes au départ) : une benne non vidée bloque la prochaine dépose, et le porte-benne suivant attend au portail.

Pourquoi ça marche : c'est un rush court et lisible. Il récompense la vitesse et la qualité du geste (pilier 1), et il crée des arbitrages (« je vide la benne du client ou je trie d'abord le tas de ferraille que j'ai payé ? »).

### 4.4 Contrats sur plusieurs jours

Chaque matin à partir du jour 2, l'onglet **Contrats** de l'ordinateur propose 3 contrats, valables ce jour-là. On peut en mener 2 à la fois.

- **Livraison** : vendre X kg d'un métal à une pureté minimale (80 à 95 %) en 2 à 4 jours. Les ventes comptent toutes seules, et restent payées au cours du jour. La quantité demandée suit ce que le centre vend d'habitude (0,75 à 1,25 fois).
- **Site propre** : vider le site plusieurs jours de suite.
- **Tri à la main** : trier un nombre d'objets à la main en 1 à 3 jours.

La récompense (argent et expérience) tombe dès que la cible est atteinte. Un contrat manqué ne coûte rien.

### 4.5 Le rythme de la journée

- Les heures d'arrivée sont tirées le matin. La journée est découpée en autant de créneaux qu'il y a de clients, et chacun arrive au hasard dans son créneau. Les créneaux sont plus larges entre 12 h et 13 h 30 (creux de midi).
- Le premier client arrive dès l'ouverture, le dernier au plus tard à 16 h 30. Pas de porte-benne après 16 h.
- La dernière heure et demie sert à finir le tri et à vendre.

### 4.6 L'accueil et la pesée

Tous les clients s'arrêtent sur le **pont-bascule**, entre le portail et une **barrière fermée**, et demandent à décharger. Le joueur va à la portière du conducteur et appuie sur **E**. Une carte s'ouvre en bas de l'écran. Elle ne met pas le jeu en pause et ne demande pas la souris. On y voit qui c'est, ce qu'il apporte, le poids, le prix et l'état des quais.

| Touche | Réponse |
|---|---|
| **1** (ou **E** si le poids est normal) | Laisser décharger : la barrière se lève |
| **2** | Refuser : le client traverse le site et repart |
| **3** | Facturer l'écart (poids suspect seulement) |
| **4** | Poser une question (poids suspect seulement, une fois) |

**Des gens différents.** Chaque client a un nom, une voix et un caractère : bavard, pressé, grognon, habitué, timide, artisan. Le caractère décide de ses phrases et de sa patience (26 à 46 s, le double le premier jour). Le conducteur tourne la tête vers le joueur, salue de la main, et sa dernière phrase s'affiche dans une bulle.

**La route ne se bloque jamais.** Un visage et une barre au-dessus du véhicule montrent la patience. Elle baisse plus vite si d'autres attendent derrière, deux fois moins vite une fois le client salué. À zéro, le client entre tout seul (−0,5 de réputation, et ce qu'il cache entre avec lui). Accueilli de bonne humeur, il donne +0,3 de réputation et, une fois sur trois, 5 € de pourboire.

**Refuser** coûte 2 de réputation. C'est gratuit si tous les quais sont pleins, ou si le client mentait. Un client refusé ne compte pas comme « jamais servi ». Le bonus de site vidé baisse avec la part de clients refusés sans raison.

**Une livraison commandée** passe après un arrêt très court, sans dialogue.

**Les poids suspects.** À partir du jour 2, un client sur cinq environ (2 par jour au plus) pèse **plus que ce qu'il a déclaré** et donne une raison. Tout ce qu'il faut pour juger est visible :

| Excuse | Tient debout si… |
|---|---|
| La bâche a pris l'eau | il pleut |
| On est venus à plusieurs | on voit un passager dans la cabine, écart de 180 kg au plus |
| C'est mon outillage | le véhicule est une camionnette ou un camion benne, écart de 150 kg au plus |
| Votre balance est déréglée | jamais |

- **Menteur facturé** : supplément (l'écart au tarif d'entrée × 1,3), expérience, +1 de réputation. Un menteur apporte vraiment les déchets qu'il cache.
- **Honnête cru** : pourboire de 10 €, expérience, +3 de réputation.
- **Honnête facturé** : le supplément est encaissé, mais −6 de réputation.
- **Menteur cru** : rien, sauf ses déchets en plus à trier.
- **Menteur refusé** : expérience, ses déchets restent dehors.
- **Question posée** : la réponse trahit le menteur, mais le jugement ne donne plus que la moitié de l'expérience.

**À acheter** (§ 8.4) : l'**interphone** (350 €) pour répondre de n'importe où avec **I**, puis le **robot d'accueil** (900 €) dans sa guérite. Il fait entrer les clients et facture les menteurs, sans pourboire ni expérience. Si le joueur salue un client avant lui, il lui laisse la main.

Les règles sont dans `systems/reception.ts`, les réglages dans `data/reception.ts` et `data/weighing.ts`, les phrases dans `i18n/frClients.ts`.

### 4.7 La réputation

De 0 à 100, affichée en étoiles. Elle commence à 50.

- **Monte** : site vidé le soir (+2), note S (+1), pesées bien jugées, clients bien accueillis.
- **Baisse** : client jamais servi (−3 chacun, −9 au plus), plus de 300 kg laissés le soir (−2), client honnête facturé, client refusé sans raison (−2), client entré seul (−0,5).
- **Effets** : droits d'entrée de −10 % à +10 % ; un client de plus par jour dès 75, un de moins sous 20.
- Chaque nuit, elle revient d'un demi-point vers 50.

## 5. Matériaux et objets

### 5.1 Matériaux (v0.1)

| Matériau | Benne | Prix de revente de base | Couleur |
|---|---|---|---|
| Acier / fer | Benne ferreux | 0,25 €/kg | gris bleuté |
| Aluminium | Benne alu | 1,00 €/kg | argent clair |
| Cuivre | Benne cuivre | 6,00 €/kg | orange cuivré |
| Déchet ultime | Décharge | **coût** de 0,06 €/kg | brun / noir |

*Hors v0.1* : laiton, inox, plomb, plastiques, bois, toxiques (jaune), électronique.

**Marché** : voir § 5.4 (cours qui fluctue et qui baisse quand on vend beaucoup).

### 5.2 Objets (54, plus 8 objets mixtes et 16 trouvailles)

Chaque objet est défini par : un identifiant, un nom affiché, un matériau, une masse (kg), une forme (assemblage de primitives) et une taille.

| Objet | Matériau | Masse |
|---|---|---|
| Poutrelle courte | acier | 25 kg |
| Tôle froissée | acier | 8 kg |
| Bidon métallique vide | acier | 4 kg |
| Roue de vélo | acier | 2 kg |
| Jante | alu | 9 kg |
| Sac de canettes | alu | 5 kg |
| Profilé de fenêtre | alu | 3 kg |
| Bobine de câble | cuivre | 6 kg |
| Tuyau de cuivre | cuivre | 3 kg |
| Sac poubelle | ultime | 6 kg |
| Pneu | ultime | 10 kg |
| Planche cassée | ultime | 4 kg |
| Radiateur | acier | 18 kg |
| Casserole | acier | 1,5 kg |
| Caisse à outils | acier | 7 kg |
| Tube d'échafaudage | acier | 12 kg |
| Échelle | alu | 7 kg |
| Chaise de jardin | alu | 3 kg |
| Ballon en cuivre | cuivre | 22 kg |
| Couronne de fil | cuivre | 4 kg |
| Matelas | ultime | 15 kg |
| Chaise en plastique | ultime | 2,5 kg |
| Carton | ultime | 1,2 kg |
| Seau | ultime | 1 kg |
| Rouleau de moquette | ultime | 9 kg |
| Caddie | acier | 14 kg |
| Bouteille de gaz vide | acier | 10 kg |
| Brouette | acier | 13 kg |
| Baignoire (creuse) | acier | 32 kg |
| Boîte de conserve | acier | 0,5 kg |
| Antenne parabolique | alu | 4 kg |
| Panneau de signalisation | alu | 5 kg |
| Fût de bière | alu | 8 kg |
| Cafetière | alu | 0,9 kg |
| Gaine de ventilation | alu | 2 kg |
| Bassine à confiture | cuivre | 5 kg |
| Robinetterie | cuivre | 1,5 kg |
| Serpentin | cuivre | 5 kg |
| Valise | ultime | 4 kg |
| Nain de jardin | ultime | 3,5 kg |
| Planche à roulettes | ultime | 2,5 kg |
| Ours en peluche | ultime | 1,2 kg |
| Cuvette de WC | ultime | 17 kg |
| Parasol | ultime | 4 kg |
| Guitare | ultime | 2 kg |

La liste complète est dans `data/items.ts`.

Les **objets mixtes**, faits de plusieurs matières, sont décrits au § 5.6.

### 5.3 Pureté des bennes

Une benne contenant des objets du mauvais matériau est **déclassée** :

```
part_incorrecte = masse des objets incorrects / masse totale de la benne
multiplicateur  = max(0, 1 - 2 × part_incorrecte)
vente           = masse des objets corrects × prix du jour × multiplicateur
```

Exemple : 10 % d'erreurs entraînent −20 % sur la vente. Bien trier compte donc vraiment.

**Capacité des bennes** : chaque benne a une capacité (acier 1 200 kg, alu 500 kg, cuivre 250 kg au départ). Une benne pleine n'accepte plus rien : l'objet reste posé sur le tas. Il faut vendre pour vider, ce qui donne au joueur une raison d'aller au bureau, et c'est une future amélioration à acheter (bennes plus grandes, benne supplémentaire).

### 5.4 Le marché et la vente

- **Cours de base** : celui du tableau § 5.1.
- **Dérive quotidienne** : chaque nuit, le cours dérive de ±6 % au maximum, borné à ±15 % autour de la base (marche aléatoire).
- **Saturation (anti « one trick »)** : chaque matériau a une **pression de vente** *S*, égale aux kilos vendus récemment. Le cours réel vaut `cours = base × dérive × exp(−S / sensibilité)`.
  - Sensibilités de départ : acier 4 000 kg, alu 1 200 kg, cuivre 300 kg. Vendre une benne pleine de cuivre (250 kg) d'un coup fait tomber son cours à environ 43 % (−57 %). La pression étant divisée par 2 chaque nuit, il remonte à environ 66 % le lendemain, puis à 81 % le surlendemain.
  - Une grosse vente est payée au cours moyen sur le lot (l'intégrale, calculée exactement). L'écran affiche donc « Vous recevrez ≈ Y € » avant de confirmer.
  - La pression **se résorbe** : elle est divisée par 2 chaque nuit.
- **Vente** : depuis l'ordinateur du bureau, à tout moment de la journée, en un clic par benne. Le prix final tient compte de la pureté (§ 5.3). La benne est vidée *(hors première itération : un camion de collecte vient la chercher)*.
- L'écran de vente montre, pour chaque matériau, le cours actuel, sa tendance (flèche) et une jauge de saturation.

Effet recherché : il vaut mieux vendre un peu de tout régulièrement que tout miser sur le cuivre. Les lots « Câbles » restent rentables, mais il faut étaler les ventes.

### 5.5 Trouvailles

Des objets rares se cachent parfois dans le chargement d'un client : 16 pièces, communes à légendaires. Un reflet doré les trahit.

- **E** garde la trouvaille. La première de chaque sorte va dans la **vitrine**, contre le mur ouest du bureau, dans son petit coin d'exposition (sol dallé, auvent éclairé, plantes) ; les doubles sont vendus (40 à 600 €).
- Chaque pièce exposée attire des visiteurs : droits d'entrée +1 %.
- La première arrive au 5e chargement. Ensuite, la chance est de 5 % par chargement et monte de 1,5 point à chaque chargement sans trouvaille. Une pièce manquante a deux fois plus de chances de sortir.
- Une trouvaille oubliée au sol ne fait pas rater la journée ; oubliée dans une benne de client, elle est posée à côté. Une trouvaille qui finit dans une benne ou à la décharge (par la ligne, ou jetée par erreur) est abîmée : vendue 30 % de sa valeur, pas exposée. Les robots n'y touchent pas.

### 5.6 Objets mixtes

Certains objets mélangent plusieurs matières : il faut les casser avant de trier les morceaux.

| Objet | Masse | Morceaux |
|---|---|---|
| Machine à laver | 26 kg | tôle froissée, moteur électrique, fût (acier et cuivre) |
| Vieux téléviseur | 14 kg | tôle froissée, sac poubelle (acier et déchet) |
| Fenêtre vitrée | 10 kg | 2 profilés, planche (alu et déchet) |
| Chaise de bureau | 8 kg | chaise en plastique, profilé, roue de vélo (déchet, alu, acier) |
| Ventilateur | 6 kg | roue de vélo, profilé, seau (acier, alu, déchet) |
| Micro-ondes | 12 kg | tôle froissée, couronne de fil (acier et cuivre) |
| Petit frigo | 19 kg | tôle froissée, serpentin, sac poubelle (acier, cuivre, déchet) |
| Vélo | 6,5 kg | cadre, 2 roues (acier et alu) |

- **Jeté entier, c'est une erreur** (une seule) : dans une benne, sa masse va à ses matières et la pureté chute ; à la décharge, tout est perdu.
- **Casser à la masse** (touche T, dès le début) : chaque coup abîme l'objet, ce qui se voit (fissuré, presque cassé), puis il éclate et ses morceaux tombent autour. Compter 1 ou 2 coups pour les objets courants, 4 pour la machine à laver.
  - **Clic gauche** : un coup. Maintenu, les coups s'enchaînent (un toutes les 0,6 s).
  - **Clic droit maintenu** : grand coup par-dessus la tête. Une jauge monte en 0,75 s, jusqu'à 1,9 fois un coup simple. Relâché juste après la charge complète (0,2 s, jauge verte), c'est un **coup parfait**, 20 % plus fort.
- **Casse nette** : cassé du premier coup, ou par un coup parfait.
- **Lancer fort** ne fait que fissurer (70 % des dégâts au plus). Une chute de véhicule, de tapis ou des mains ne fait rien, ni le balai.
- **Récompense** : une **prime de démontage** de 0,40 € par kg, 3 XP, plus 3 pour une casse nette. La série attend pendant un coup, et repart pour un temps complet après un coup utile. Défis : 5, 40 et 200 objets cassés.
- **Sur le reste** : un objet ordinaire est poussé (6,5 m/s au plus, et de moins en moins s'il est lourd) ; envoyé dans la bonne benne, il compte comme un lancer. Le sol, les murs et les machines font un « clang » et des étincelles, sans dégât. La masse porte à 2,4 m et ne traverse pas les murs.

| Masse | Prix | Dégâts | En plus |
|---|---|---|---|
| Masse | départ | 1 | |
| Masse lourde | 280 € | 1,5 | un peu plus lente ; 3 coups pour la machine à laver |
| Masse hydraulique (après la lourde) | 1 100 € | 2,5 | onde de choc : la moitié des dégâts aux objets mixtes à moins de 1,4 m, les autres sont secoués |

- **Machines et robots** : le **broyeur** (§ 8.5) les met en morceaux tout seul. Sans lui, aimants et trieuses les laissent passer, ils finissent au bout de la ligne, donc en erreur si le joueur ne les a pas repris. Les robots les portent au broyeur s'il y en a un ; sinon, ils n'y touchent pas.
- **Fréquence** : 5 à 8 % des objets, jamais dans les deux premiers chargements d'une partie. La machine à laver contient 14 kg de cuivre : elle reste rare.

Réglages dans `data/composites.ts` (résistance en « coups » de la première masse) et `data/hammer.ts`.

## 6. Élimination des déchets

### 6.1 Décharge (enfouissement) — v0.1

- C'est une fosse à côté du centre. On y jette les déchets ultimes.
- Elle est entourée d'une rambarde, sauf une **ouverture de 6 m côté cour** : on peut y pousser les déchets au balai, au ras du sol. Un mur invisible empêche le joueur de tomber dans la fosse, mais les objets passent.
- **Coût** : 0,06 €/kg, facturé au bilan.
- La fosse a des parois solides et un fond. Un objet qui passe quand même sous la carte revient au-dessus de la zone de déchargement, et le joueur revient à son point de départ.
- **Capacité finie** (par ex. 20 tonnes au départ). Elle se remplit pour de bon. Une jauge est visible.
- Chaque kg enfoui fait monter l'**impact environnemental** (§ 7).
- Les métaux jetés à la décharge sont perdus et comptent aussi dans l'impact.

### 6.2 Incinérateur — hors v0.1

- Il réduit fortement le volume et peut produire un peu d'énergie (réduction des coûts).
- Il émet des **particules** : une jauge de qualité de l'air. En cas de dépassement du seuil, il y a amende puis inspection.
- Les **filtres** réduisent les émissions mais s'usent. Il faut les remplacer (consommable payant).

### 6.3 Déchets toxiques — hors v0.1

- Batteries, bidons de solvant… Ils doivent aller dans un conteneur spécial, avec un coût de traitement élevé.
- Les jeter à la décharge ou à l'incinérateur entraîne une forte amende et une grosse hausse de l'impact.
- Une batterie lithium écrasée ou brûlée peut provoquer un départ de feu (événement).
- *(Idée du testeur)* **Bennes spéciales à acheter** pour les déchets liquides et toxiques. Exemple : des clients apportent des **bidons d'huile usagée**, qu'il faut **vider à la main dans une cuve**. Le contenu coule avec une **mini-physique de liquide** (filet qui tombe, niveau qui monte dans la cuve). Un bidon renversé à côté fait une flaque qui pollue.

## 7. Impact environnemental

- Une jauge **« Impact »** de 0 à 100 est visible dans le HUD et au bilan.
- Elle monte avec l'enfouissement, les erreurs de tri vers la décharge et, plus tard, les particules et les toxiques mal traités.
- Chaque kg de déchet enfoui ajoute 0,003 point, chaque kg de métal 0,025 point.
- Elle redescend chaque soir de 1 point plus 10 % de sa valeur. Un enfouissement régulier la stabilise donc au lieu de la faire monter sans fin : vers 14 pour 800 kg de déchets par jour, 35 pour 1 500 kg, 65 (amendes) pour 2 500 kg. C'est une limite pour les très gros centres, pas un compte à rebours. *(hors v0.1)* Des améliorations la réduisent (filtres, compost, végétalisation).
- **Seuils** :
  - au-delà de 50 : amende quotidienne croissante ;
  - *(hors v0.1)* au-delà de 75 : inspection, avec risque de fermeture temporaire ;
  - 100 : fermeture administrative, c'est la **fin de partie**.

## 8. Progression

La progression est **choisie par le joueur**. L'objectif quotidien (tout traiter) mesure s'il est à l'aise. Quand il l'est, il achète des **extensions** qui apportent plus de clients et de nouveaux déchets : plus de recettes, mais des journées plus chargées. L'**équipement**, lui, supprime une corvée vraiment ressentie (pilier 4).

*La réputation à paliers et les 3 objectifs tirés au hasard (v0.1.1) ont été retirés : la progression était subie, alors que le testeur voulait la choisir.*

### 8.1 Extensions (boutique, section « Développer le centre »)

| Extension | Prix | Effet |
|---|---|---|
| Publicité (3 niveaux) | 300 / 650 / 1 100 € | +2 clients par jour à chaque niveau. Un panneau apparaît au bord de la route. |
| Accueil des artisans | 500 € | Fourgonnettes (200 à 500 kg), +1 client par jour |
| Location de bennes de chantier | 600 € | Porte-bennes (§ 4.3), +1 client par jour. Débloque l'emplacement P3. |
| Gravats de démolition | 900 €, après les artisans | Camions-bennes et catégorie Démolition, +1 client par jour |
| Câbles et électrique | 1 000 €, après les artisans | Catégorie Câbles et commandes de câbles, +1 client par jour |

### 8.2 L'objectif du jour et la série

- Un seul objectif, toujours le même : **tout traiter avant la fermeture** (§ 3.2). Il est affiché en haut à droite et au bureau : véhicules arrivés, masse sur le site, prochain véhicule.
- **Série** : le nombre de journées réussies d'affilée. La prime grandit avec elle, ce qui donne envie de faire « encore une journée » et rend chaque extension risquée.

### 8.3 Taux de recyclage

**Taux de recyclage = masse arrivée dans la bonne benne de recyclage / masse totale traitée** (bennes et décharge confondues), à la fois pour la journée et en cumul. Il est affiché au bilan et servira aux contrats de fond.

### 8.4 Premières améliorations (boutique, livrée en v0.2)

La boutique (section « Équipement ») s'ouvre le soir après le bilan, et aussi **à tout moment de la journée** depuis l'ordinateur du bureau ou la tablette (bouton « Boutique »).

| Amélioration | Effet | Corvée supprimée |
|---|---|---|
| Tablette | Gérer le planning, les commandes et les ventes de n'importe où (touche Tab) | Les allers-retours au bureau |
| Interphone | Répondre au client de l'entrée de n'importe où (touche I) | Les allers-retours à la barrière |
| Robot d'accueil | Fait entrer les clients et facture les menteurs (§ 4.6) | Ouvrir la barrière à chaque client |
| Bennes agrandies (par niveaux) | +50 % de capacité | Vendre trop souvent |
| Benne supplémentaire (à placer) | Une deuxième benne pour un matériau, ou une benne « tri plus tard » | Le manque de place |
| Zone de déchargement agrandie | Seuil de saturation à 700 kg | Les clients qui attendent |
| Diable / chariot | Porter les objets lourds plus vite | La lenteur avec la poutrelle |
| Masse lourde, puis masse hydraulique | Casser en moins de coups, puis plusieurs objets à la fois (§ 5.6) | Taper trois fois sur la même machine |
| Emplacement de dépose supplémentaire (après la location de bennes) | 3e porte-benne en même temps | Les porte-bennes qui attendent un emplacement |

### 8.5 Ligne de tri automatique (livrée)

Achat à la boutique (onglet « Ligne de tri »). **Les pièces achetées vont dans l'inventaire** (barre du bas de l'écran, une case par type de pièce, touches 1 à 9 puis 0 ; les cases vides se resserrent). Une touche sort une pièce de l'inventaire et montre son fantôme : clic gauche pour la poser, molette pour tourner, G pour l'inverser, clic droit (ou la même touche) pour annuler. Tant qu'il en reste en stock, la pose continue (une rangée de tapis se pose d'affilée). **X sur une pièce posée la range dans l'inventaire** ; F la déplace. Seules les pièces posées coûtent de l'électricité et de l'entretien chaque jour, débités au bilan. Une pièce en stock se revend à 50 % depuis la boutique.

**Plateau de réception** (1 200 €, 10 €/jour) : un fond mouvant de 8,6 × 7,6 m qui couvre la zone de déchargement. Les véhicules vident leur chargement directement dessus. Il avance doucement (0,35 m/s), resserre les objets dans un entonnoir puis les monte sur un seul tapis à 1,1 m. Un **détecteur de niveau** arrête le fond quand l'entonnoir contient 4 objets ou plus, et le relance à 2 : la ligne reçoit un filet régulier au lieu d'une vague (voyant vert : marche, orange : attente). Une seule place possible, la zone de déchargement ; le joueur qui se trouve dessus à la pose est remonté au-dessus. La trémie reste une deuxième entrée, pour les tas poussés au balai.

| Pièce | Prix | €/jour | Rôle |
|---|---|---|---|
| Plateau de réception | 1 200 € | 10 | Sur la zone de déchargement ; envoie tout sur un seul tapis (voir plus haut). |
| Trémie d'alimentation | 350 € | 4 | Bouche au sol (2,4 m de large) où l'on pousse les déchets au balai ; une rampe les monte sur le tapis à 1,1 m. Une barre de nivelage ne laisse passer qu'une couche. |
| Tapis droit | 60 € | 1 | 3 m. |
| Tapis long | 110 € | 2 | 6 m. |
| Virage | 90 € | 1 | Quart de tour de 1,6 m de rayon, à gauche ou à droite (G). |
| Aiguillage | 280 € | 2 | Une entrée, deux sorties : tout droit, sur le côté, ou un objet sur deux (E). Si une sortie est bloquée, tout passe par l'autre. |
| Aimant suspendu | 600 € | 5 | Éjecte l'acier sur le côté, dans une goulotte. |
| Trieuse optique | 1 200 € | 8 | Éjecte un matériau au choix (alu, cuivre, acier ou tout-venant ; E pour changer) par jets d'air. |
| Broyeur | 2 400 €, après une trieuse | 15 | Broie les objets mixtes et rend leurs morceaux sur le tapis (voir plus bas). |

**Règles** :
- Les pièces s'emboîtent : posée à moins de 1,2 m de la sortie d'une autre, dans le même sens, une pièce s'aligne exactement (flèches cyan). La sortie d'une pièce non reliée fait tomber les objets au sol.
- Les séparateurs ont une goulotte d'un côté, qui dépasse au-dessus d'une benne placée contre elle. On met une benne sous chaque goulotte, et le bout de la ligne au-dessus de l'ouverture de la décharge (une pièce peut dépasser de 1,5 m au-dessus du fossé) ou d'une benne.
- Sur les rampes (trémie, plateau), les objets se resserrent vers le milieu en montant, pour entrer sur le tapis suivant entre ses rebords.
- Les objets sont portés par le tapis (vitesse 0,9 m/s) et recentrés. Les objets longs s'alignent dans le sens du tapis. Un objet coincé reçoit une petite secousse, de plus en plus forte ; s'il reste coincé, il traverse un instant les autres objets pour sortir du tas.
- Un séparateur dont la goulotte ne se vide plus (benne pleine) retient les objets au lieu de les envoyer au mauvais endroit, et sa balise passe à l'orange.
- Le debug (F3) a un bouton « ligne de tri » qui pose une ligne complète de démonstration avec ses bennes.

**Arrêt et marche.** Chaque pièce a un boîtier et une balise : verte en marche, rouge à l'arrêt, orange quand ça bourre. En visant une pièce, **N** l'arrête ou la relance ; **N maintenu** (0,55 s) fait pareil pour toute la ligne reliée : c'est l'arrêt d'urgence. Une pièce arrêtée fait attendre celles d'avant, une par une jusqu'au plateau : rien ne s'empile. Les objets d'un tapis arrêté se reprennent à la main. L'état est sauvegardé.

**Trois vitesses.** Chaque pièce s'accélère : en la visant (**U**) ou ligne entière à la boutique. Le modèle change (châssis, couleur, chevrons, moteurs, plaque), le tapis tourne plus vite et sonne plus aigu.

| Niveau | Vitesse | Prix (part du prix de la pièce) | Coût par jour | Objets par minute (mesuré) |
|---|---|---|---|---|
| Mk I, jaune | 0,9 m/s | compris | ×1 | 22 |
| Mk II, bleu | ×1,5 | 60 % | ×1,1 | 33 |
| Mk III, violet | ×2,1 | 100 % de plus | ×1,25 | 50 |

Une ligne avance au rythme de sa pièce la plus lente : la boutique la nomme, et l'invite d'une pièce dit quand elle fait attendre les autres (« goulot »). Une pièce rangée garde sa vitesse.

**Broyeur.** Les objets mixtes (§ 5.6) sont poussés du tapis dans sa trémie, descendent entre deux rouleaux dentés (2 à 5 s selon leur masse), puis leurs morceaux reviennent un par un sur le tapis. Il contient 3 objets ; au-delà, le tapis attend. Le joueur peut y jeter des objets à la main ; un objet ordinaire ressort intact. Ce qu'il contient compte dans les déchets du site et se sauvegarde. Rangé, il rend son contenu au sol. Il touche la prime de démontage, mais pas l'expérience : elle reste au joueur.

**Mesuré en simulation** (ligne de démonstration avec broyeur, mêmes chargements vidés d'un coup, 92 à 124 objets) : 20 à 24 objets par minute en Mk I, 30 à 35 en Mk II, 46 à 54 en Mk III, pour environ 1 % au mauvais endroit à toutes les vitesses.

**Plus tard** : presse à balles.

## 9. Contrôles

| Action | Touche |
|---|---|
| Se déplacer | ZQSD (AZERTY) / WASD (QWERTY), via `KeyboardEvent.code` |
| Regarder | Souris (pointer lock) |
| Sprint | Maj |
| Sauter | Espace |
| Attraper / porter | Clic gauche maintenu |
| Lancer | Clic droit pendant qu'on porte un objet |
| Faire tourner l'objet porté | Molette |
| Sortir / ranger le grand balai (clic gauche maintenu : au sol) | R |
| Sortir / ranger la masse (clic gauche : frapper ; clic droit maintenu : grand coup) | T |
| Interagir (bureau, boutons), régler une trieuse optique, parler à un client | E |
| Robot trieur visé : changer sa mission / lui dire de suivre | E / G |
| Déplacer une benne, une machine ou une décoration | F |
| Sortir une machine de l'inventaire pour la poser | 1 à 9, puis 0 |
| Arrêter / relancer la machine visée (maintenir : toute la ligne) | N |
| Accélérer la machine visée d'un niveau | U |
| En posant une machine : l'inverser | G |
| Ranger la machine ou la décoration visée | X |
| Sortir une décoration du stock (encore B : la suivante) | B |
| Mon robot (modules, défis, trouvailles) | C |
| Scanner, une fois installé | V |
| Garder une trouvaille | E |
| Carnet de bord (règles et astuces) | H |
| Parler au client à l'entrée, puis répondre | E, puis 1 à 4 |
| Interphone (une fois acheté) | I |
| Outils du mode dev | F2 |
| Debug | F3 |
| Pause, ou fermer le menu ouvert (ordinateur, boutique) | Échap |

**La journée continue pendant que les menus sont ouverts** (ordinateur, tablette, boutique de jour, robot, carnet, outils) : les clients arrivent, les machines tournent, et la fenêtre se met à jour. Seul Échap, sans menu ouvert, met en pause. La touche qui ouvre un menu le ferme aussi.

**Le ressenti du port d'objet est crucial.** L'objet suit un point devant la caméra au moyen d'un ressort amorti (joint ou force), pas d'une téléportation. Plus un objet est lourd, plus il est lent à suivre et plus le joueur ralentit. Les objets de plus de 40 kg ne peuvent pas être portés (*hors v0.1* : il faudra un chariot ou une machine).

**Le grand balai (R)** : une large tête (1,7 m) devant le joueur. Elle est levée par défaut ; tant qu'on maintient le clic gauche, elle est plaquée au sol et pousse plusieurs objets à la fois. C'est un vrai corps physique, à force limitée : il pousse un tas, mais s'arrête contre un mur ou une charge trop lourde, sans forcer les objets à travers. Avec le balai en main, on ne peut ni attraper d'objet ni déplacer de benne, et on avance un peu moins vite. Il sert surtout à pousser un tas vers l'ouverture de la décharge. Les bennes de tri, dont le rebord est à 0,8 m, demandent toujours de lancer les objets.

**La masse (T)** : pour casser les objets mixtes (§ 5.6). Elle a du poids : armé, frappe rapide, arrêt net de quelques images sur l'impact, rebond. La caméra accuse le coup, des éclats aux couleurs de l'objet volent. Le viseur devient un losange violet quand un objet mixte est à portée, avec le nombre de coups restants. Un seul outil à la fois : la masse range le balai et fait lâcher l'objet porté.

**Le joueur est un robot de tri.** Ses mains : deux bras mécaniques jaunes à pinces, au bas de l'écran. Au repos, elles bougent avec la marche. Elles se tendent vers l'objet porté et tiennent le manche du balai ou de la masse. Elles sont purement visuelles.

**Stabilité** : l'objet porté perd de la force dès qu'il touche d'autres objets (il pousse un tas sans le faire exploser), et la vitesse des objets libres est plafonnée juste au-dessus du lancer le plus fort.

Un réticule au centre de l'écran affiche le nom de l'objet visé, sa masse et son matériau (une couleur de contour selon le matériau).

### 9.1 Mon robot : expérience, modules, défis (touche C)

- **Expérience** : chaque bon tri à la main rapporte (1,5 + 0,08 par kg), multiplié par la série (+5 % par tri, jusqu'à ×2), avec un bonus pour les lancers de plus de 5 m. Le reste du travail compte aussi un peu (clients servis, ventes, journée réussie), pour qu'un centre automatisé fasse encore progresser le joueur.
- **Série** : deux bons tris à moins de 8 s d'écart s'enchaînent. Tous les 10, une prime en argent (2 à 10 €). Une erreur remet la série à zéro.
- **Un niveau = un module à installer**, au choix parmi 9, sur 3 niveaux chacun :

| Module | Effet par niveau |
|---|---|
| Bras renforcés | force et lancer +15 %, charges lourdes moins lentes |
| Jambes à ressorts | vitesse +8 % |
| Pince grappe | porte un objet de plus du même matériau, 40 kg au total |
| Paume magnétique | attrape 1,3 m plus loin |
| Processeur de cadence | 2 s de plus pour enchaîner |
| Scanner (V) | marque les objets autour de la couleur de leur matériau (9 m, puis +5 m) |
| Module accueil | droits d'entrée +5 % |
| Module négociant | ventes +3 % |
| Flair | chance de trouvaille +30 % |

- **Pince grappe** : en gardant le clic gauche, passer le viseur sur un autre objet du même matériau l'ajoute à la prise. Tout part ensemble au lancer.
- **Défis** : des cibles sur toute la partie (objets triés, plus longue série, plus long lancer, ventes, trouvailles…), payées une fois en expérience et en argent.

### 9.2 Mode dev

Bouton « Mode dev » de l'écran titre : une partie de test à part, avec sa propre sauvegarde. L'argent est infini et le centre ne ferme jamais. **F2** ouvre les outils : horloge (normale, ×4, arrêtée), météo, événement, fin de journée, client, client au poids suspect, file de 4 clients, tas, trouvaille, objets à casser, bennes pleines, site vidé, tout débloquer, machines, robots, ligne montée, niveau, modules, premiers pas, astuces, remise à zéro. Le panneau de debug (F3) reste disponible partout.

## 10. Direction artistique

- **Style « cartoon réaliste », chaud et saturé** (depuis la refonte graphique) : formes simples mais détaillées, ombrage doux, textures peintes. *(En v0.1 : low-poly, couleurs unies, `flatShading`.)*
- **Textures procédurales** : dessinées par le code au lancement (herbe, béton, brique, planches, tuiles, métal peint usé, terre, tôle ondulée…), avec relief. Toujours **aucun fichier externe**.
- Rendu : ciel en dégradé, reflets du ciel sur les métaux, tons « filmiques », ombres nettes qui suivent le joueur, occlusion ambiante (coupée automatiquement si le PC est trop lent), étalonnage léger (saturation, vignette).
- Véhicules : carrosseries aux profils arrondis avec passages de roue, feux, rétroviseurs ; vraies vitres transparentes sur une cabine creuse (tableau de bord, volant, sièges), avec un conducteur en volume tiré au hasard (visage, coiffure, tenue) et parfois un passager ; camions avec calandre chromée, gyrophares, réservoirs, pot d'échappement ; bras de levage et vérins du porte-benne.
- Objets : détails sans coût physique (lattes d'un radiateur, cercles d'un fût, rayons, flasques en bois d'une bobine) ; surfaces dédiées (tissu, plastique, bois, caoutchouc, carton).
- Décor : clôture en planches, gazon, haies et arbres autour, collines au loin, lampadaires, coins encombrés (conteneur maritime, palettes, fûts, cuve), traces de pneus au sol.
- La cour a l'air utilisée : treillis fleuris, panneaux d'affichage, extincteurs, coffrets et outils sur la palissade ; chariot élévateur, pneus, tourets, sacs et cage à gaz dans les coins. Le bureau est meublé.
- L'horizon donne une direction à chaque côté : viaduc et train au nord, grue et immeubles à l'est, château au sud, pylône radio et éoliennes à l'ouest. Des voitures passent sur la route, des pigeons picorent et s'envolent quand on approche.
- Code couleur strict par matériau, partagé par les objets et les bennes (§ 5.1). Chaque benne est peinte de sa couleur, avec le nom du matériau sur ses flancs.
- Une lumière directionnelle chaude, une lumière d'ambiance et des ombres simples.
- Le terrain : une cour bétonnée, des bennes que l'on place où l'on veut, des emplacements pour les bennes déposées, une zone de déchargement marquée au sol, la fosse de décharge, le bureau (cabane de chantier avec écran).
- **Sons** : tous générés par le code (WebAudio), aucun fichier. Ils sont spatialisés : on entend d'où vient le bruit.
  - Chocs : chaque objet a une famille de son (métal plein, tôle, tube, canettes, câble, bois, plastique, caoutchouc, sac, carton, gravats…). Le volume suit la force du choc et le poids de l'objet. Un choc est repéré par un brusque changement de vitesse de l'objet.
  - Joueur : pas (plus lourds en portant), réception d'un saut, prise, lâcher, lancer, charge du lancer qui monte, balai qui racle, masse (sifflement, coup sourd, puis la matière touchée).
  - Tri : quand un objet que le joueur vient de manipuler tombe dans la bonne benne, un « ding » dont la note monte à chaque bon tri enchaîné en moins de 5 s ; un buzz en cas d'erreur. Les objets arrivés par la ligne ou poussés au hasard font seulement un bruit de chute dans la benne.
  - Machines : ronronnement des tapis (venant de la machine la plus proche), roulement du plateau quand il avance, jet d'air des trieuses, claquement de l'aimant.
  - Véhicules : moteur dont le régime suit la vitesse, bip de recul des fourgons et camions, vérins du porte-benne.
  - Journée : 2 bips à 2 min de la fermeture, 3 bips à 1 min, tic-tac les 10 dernières secondes, klaxon à la fermeture, petite fanfare quand l'objectif est atteint.
  - Ambiance : vent léger et oiseaux. Interface : clic, ouverture et fermeture des fenêtres, caisse à la vente, achat, refus, notification.
  - Volume réglable dans l'écran de pause (gardé d'une partie à l'autre), touche **M** pour couper le son.
- **Retours visuels** :
  - un « pop » de texte quand un objet entre dans une benne (« +6 kg cuivre »). Pour un objet trié par le joueur, il est plus gros et donne la valeur au cours du jour et la série (« +3 kg cuivre · 18 € ×2 ») ;
  - une marque autour du viseur : verte pour un bon tri (avec la série), rouge pour une erreur ;
  - la benne s'écrase un peu quand un objet tombe dedans ;
  - un nuage de poussière quand un objet lourd tape le sol ;
  - le compteur d'argent défile jusqu'à sa nouvelle valeur, et chaque gain ou dépense s'affiche en dessous (« +120 € ») ;
  - un grand tampon « Site propre ! » quand l'objectif du jour est atteint.

**Interface** (refonte de la quatrième série) : un habillage de jeu de simulation industriel, pas de site web. Police condensée du système (Bahnschrift, sinon Arial Narrow), majuscules espacées, jaune de sécurité sur fond anthracite, angles coupés, bandes de signalisation jaunes et noires. En jeu : jour et heure en haut à gauche avec le compte à rebours, argent et objectif en haut à droite, jauges segmentées en bas à gauche (véhicules, zone, impact, décharge), inventaire au centre en bas, touches dessinées comme des touches de clavier. L'ordinateur et la boutique sont des fenêtres à onglets (Site / Ventes / Commandes ; Ligne de tri / Équipement / Développer le centre). Le bilan est un livre de comptes avec un verdict. Toujours sans fichier externe : icônes en SVG dans le code.

## 11. Architecture technique (rappel)

- L'état de jeu (`GameState`) est **pur et sérialisable**. Le monde physique en est une **projection**.
- Les **systèmes** (économie, offres, journée, environnement) sont des fonctions pures, testées avec Vitest.
- Pour la **coop future**, prévoir un modèle « l'hôte fait autorité » : les actions du joueur sont envoyées comme des **commandes** (`grab`, `throw`, `acceptOffer`…) qui passent par un point d'entrée unique. Pas de réseau en v0.1, mais tout passe déjà par ce point d'entrée.
- **Performance** : budget de 400 corps actifs, mise en veille des objets immobiles. Un objet déposé dans une benne est **retiré de la physique** et comptabilisé (la benne affiche un tas visuel qui grandit).
- **Sauvegarde** : localStorage, à la fin de chaque journée.
- **Déploiement** : build statique (`dist/`), testable sur itch.io ou GitHub Pages.

### 8.6 Rythme de la progression (mesuré)

La progression suit quatre phases : **tri à la main** avec quelques équipements, puis **machines** (la ligne de tri), puis **robots** (§ 8.7), qui prennent le relais quand la ligne déborde, puis *(à venir)* **agrandissement et gestion des équipes**. Chaque phase fait disparaître une corvée de la précédente.

Un modèle économique (`tests/sim/economyModel.ts`) joue 30 jours avec les vraies règles (clients, lots, marché, bilan, boutique). Il remplace le tri physique par un temps par objet (lent : 9 s par métal, 4 s par déchet ; moyen : 7 s et 3 s ; bon : 5 s et 2 s) et la ligne par le débit mesuré dans le navigateur (16 objets par minute). Le joueur simulé achète le chariot et la tablette, ne prend plus de clients qu'après deux journées confortables de suite, et économise pour la ligne quand il est débordé.

| Jour médian (8 parties) | Lent | Moyen | Bon |
|---|---|---|---|
| Chariot, tablette | 1–2 | 1–2 | 1–3 |
| Première ligne (plateau + aimant + tapis, 2 790 €) | 15 | 10 | 9 |
| Ligne complète (+ 2 trieuses, 5 070 € en tout) | 27 | 20 | 16 |

Avec la ligne complète, un joueur qui grandit est de nouveau débordé vers 13 clients par jour (la ligne traite environ 200 objets par jour). Des tests gardent ce rythme (première ligne entre les jours 7 et 15 pour le joueur moyen, ni faillite ni amende en 30 jours). Pour afficher les tableaux : `ECON_SIM=1 npx vitest run tests/balance.test.ts`.

**Robots au lieu de la ligne.** Le modèle joue aussi le chemin des robots (4 objets par minute chacun, mesuré dans le navigateur, sans erreur) : il en achète un dès qu'il ne suit plus, jusqu'à 4.

| Jour médian (8 parties) | Lent | Moyen | Bon |
|---|---|---|---|
| 1er robot (1 500 €) | 7 | 6 | 5 |
| 2e robot | 12 | 11 | 11 |
| 4e robot | après 30 | 26 | 19 |
| Caisse au jour 30 : ligne / robots | 1 350 € / 1 943 € | 1 288 € / 2 115 € | 2 702 € / 9 393 € |

Au jour 30, le chemin des robots laisse plus d'argent en caisse, surtout au bon joueur : la ligne, le broyeur et les vitesses coûtent cher à cette date (à surveiller). Un test garde le chemin des robots viable (1er robot entre les jours 5 et 15 pour le joueur moyen, ni faillite ni amende).

**Robots après la ligne.** Sur le chemin de la ligne, le modèle achète des robots une fois la ligne complète, quand le joueur ne suit plus. Ils prennent alors les métaux que les trappes de débord du plateau font sortir (§ 8.7), à 3,6 objets par minute chacun (mesuré : deux robots à côté de la trappe). Joueur moyen, graine 1 : ligne complète au jour 25, à 13 clients et débordé (charge 2,4 à 3,9) ; robots aux jours 26 et 28 ; centre de nouveau vidé au jour 30, avec 27 % de temps libre.

### 8.7 Robots trieurs

**On achète un robot, il est là et il travaille.** Rien à poser : ni borne, ni rayon d'action.

- **Achat** : boutique ou ordinateur, 1 500 € et 12 €/jour, 8 robots au plus. Le rideau de son box se lève au **garage** (coin nord-ouest), il sort, dit bonjour et se met au travail dans toute la cour. Il se revend 50 % de son prix, améliorations comprises, après confirmation.
- **Travail** : aux heures d'ouverture, il prend l'objet posé au sol le plus intéressant (distance, priorité, mission), le porte à la **bonne benne** (le tout-venant à la décharge) et le lâche dedans. Il ne se trompe jamais. Deux robots ne visent pas le même objet.
- **Mission**, une par robot : tout, métaux, tout-venant, quai 1 ou quai 2 d'abord, bennes des clients d'abord (bras télescopique), ou **suivre le joueur** et porter ce qu'il lance ou montre.
- **Préférences** : des matériaux et des objets à cocher. Le robot ne ramasse alors que ceux-là.
- **Ordres sur le terrain** : E sur un robot change sa mission, G lui dit de suivre ou de reprendre son travail. Il répond par un bip et une bulle. Avec un robot qui suit, E sur un objet le lui fait chercher.
- **Broyeur** (§ 8.5) : s'il y en a un en marche, les robots y portent les objets mixtes, sans dépasser ce qu'il peut contenir, puis trient les morceaux.
- **Sans travail** : il attend 25 s près de son dernier objet, à l'écart des bennes, puis rentre au garage. À la fermeture, il lâche ce qu'il porte et rentre.
- **Déplacement** : grille de la cour au pas de 0,25 m (bennes, machines, décorations, décharge, véhicules). Il passe entre deux bennes et se baisse pour passer sous un tapis droit. Les robots se croisent par la droite et font la queue aux bennes. Ils ne poussent pas le joueur : ils le contournent ou lui demandent « Pardon ! ». S'il bouche le seul passage et ne bouge pas, ils finissent par se glisser à côté.
- **Secours** : un robot immobile 12 s sans raison abandonne ce qu'il faisait et repart ailleurs.
- **Trappes de débord** : E sur le plateau de réception les ouvre. Quand la ligne est pleine, les **métaux** tombent au sol, où les robots les prennent. La trappe s'ouvre du côté des bennes à métaux, ou de l'autre si ce côté est bouché. Mesuré avec l'ancienne règle (3 tirages, 4 minutes, deux robots) : 180 à 231 objets traités trappes ouvertes, contre 95 à 107 fermées.
- **Limites** : rien sur une machine (sauf sur le fond d'un plateau arrêté), rien de plus de 30 kg sans bras renforcé, et les objets mixtes seulement s'il y a un broyeur. Benne pleine ou inaccessible : son état le dit.
- **À ne pas confondre** avec le robot d'accueil (§ 4.6), une amélioration de la guérite qui ne trie pas.

**Débit mesuré** (objets triés en 180 s, départ près du tas, 3 tirages) :

| Robots | Avec les bornes | Sans bornes |
|---|---|---|
| 1 | 12 à 13 | 11 à 13 |
| 3 | 30 à 33 | 35 à 36 |
| 6 | 28 à 39 | 65 à 68 |

### 8.8 Agrandir le centre et gérer son équipe

Quand les machines font tourner le centre, le joueur l'agrandit et dirige son équipe.

- **Quai n° 2** (3 500 €, après « pros ») : une deuxième zone de déchargement à l'est de la cour, +3 clients par jour. Deux véhicules déchargent en même temps ; chacun va au quai le moins encombré. Les véhicules réservent leur trajet et ne se croisent jamais au même endroit. Les bennes gênantes sont déplacées ; une machine doit être déplacé avant l'achat. Le plateau de réception s'y pose aussi.
- **Benne tout-venant** : livrée avec le quai 2 (1 000 kg). Son évacuation coûte 0,12 €/kg, mais ne remplit pas la décharge et n'ajoute pas d'impact.
- **Équipe** (onglet de l'ordinateur et de la boutique) : une fiche par robot, avec son nom modifiable, son état en direct, sa mission, ses préférences et ce qu'il a trié. Un bouton donne le même réglage à tous. Pour toute l'équipe : la cadence (normale, turbo, éco) et le matériau à ramasser en premier.
- **Expérience** : 8 niveaux, gagnés en triant. Chacun donne droit à une amélioration payante : moteurs, panier, bras renforcé, vision (gestes plus rapides) ou télescope. Il y en a plus que de niveaux : il faut choisir. Un fanion affiche le nom et le niveau.
- **Contrat de collecte** (1 200 €, après « pros ») : un camion vient quand une benne atteint 85 % et vend celles remplies à au moins 50 %, contre 10 % du prix. Il peut être suspendu.

### 8.9 Décorer son centre

Onglet « Décoration » de la boutique : de quoi rendre le centre beau et vivant, à tous les prix (35 à 14 000 €).

- **31 décorations** en 5 familles : jardin, vie du centre, fantaisie, lumières, sculptures et statues. Certaines se débloquent par le niveau, la réputation, les jours réussis, les tonnes triées ou les trouvailles.
- **Elles vivent** : on s'assoit sur un banc, on se sert un café, on caresse le chat, on joue à la borne d'arcade, on allume la radio, le néon ou le danseur gonflable. La fontaine coule, les lampes s'allument le soir.
- **Pose** : touche B, fantôme du vrai modèle, molette par huitièmes de tour. Partout dans la cour, sur la pelouse et le long de la palissade, sauf sur la route, dans l'allée d'entrée et devant la porte du bureau. 80 au plus. Reprise à 60 % du prix.
- **Couleurs du centre** : palissade, bureau, marquages au sol, bras du robot, finition des bennes. Payées une fois, on en change librement. Le joueur peut mettre le **nom de son centre** sur le portail (350 €).
- **6 grands travaux**, chacun à sa place : fresque, toit végétal, mare aux canards, ombrière solaire, totem lumineux, montgolfière.
- **Charme** : chaque décoration en rapporte ; la deuxième du même genre compte pour 55 % de la première, et ainsi de suite. Six rangs, de « Terrain vague » à « Merveille de la région ».
- **Effet** : la réputation se stabilise plus haut, de 20 points au plus (10 points à 70 de charme). Un visiteur sur trois fait une remarque aimable à partir du deuxième rang. Rien d'autre : décorer n'est jamais obligatoire.

## 12. Feuille de route

### v0.1 — « Est-ce que trier est fun ? » (livrée, boucle remplacée par la v0.1.1)

**Monde et joueur**
- [x] Projet Vite + TypeScript + three.js + Rapier, `npm run dev` fonctionnel
- [x] Scène : sol, hangar, zone de déchargement, 3 bennes (acier, alu, cuivre), fosse de décharge, bureau
- [x] Contrôleur FPS (pointer lock, déplacement, sprint, saut, collisions)
- [x] Attraper / porter / lancer / tourner un objet, avec ressort amorti et effet de la masse
- [x] Réticule avec nom, masse et matériau de l'objet visé

**Contenu**
- [x] `data/` : 4 matériaux, 12 objets, 3 types de lots, 1 type de cargaison payante
- [x] Objets générés à partir de primitives, avec le code couleur

**Boucle**
- [x] ~~Écran du matin : 3 offres, prix du marché du jour, accepter 2 offres maximum~~ (remplacé par les demandes en continu, v0.1.1)
- [x] Arrivée du camion (animation simple) qui déverse son contenu dans la zone de déchargement
- [x] Bennes et décharge : volumes de détection, comptage par matériau, texte « +X kg »
- [x] Balance sur chaque benne : écran avec poids, valeur estimée au prix du jour et pureté ; écran de la décharge (enfoui aujourd'hui, coût, capacité restante)
- [x] Horloge de la journée (8 h → 18 h, environ 8 min) et bouton « Terminer la journée » au bureau
- [x] Bilan du soir : ventes par benne avec pureté, coût de la décharge, achats, paiements reçus, amende environnementale, solde
- [x] Jauge d'impact environnemental et capacité de la décharge dans le HUD
- [x] Objets non triés conservés au jour suivant
- [x] Faillite si le solde est inférieur à −500 € en fin de journée, fermeture si l'impact atteint 100, avec écran de fin et bouton « Recommencer »

**Technique**
- [x] Sauvegarde et chargement localStorage (écran titre : « Continuer » / « Nouvelle partie »)
- [x] Panneau de debug F3
- [x] Tests Vitest : pureté, bilan, génération des offres, tirage des lots, marché
- [ ] 60 FPS sur un portable milieu de gamme avec 300 objets au sol
- [x] Build statique déployable

**Valeurs de départ** : 1 000 € en caisse, décharge de 20 t, impact à 0.

**Définition de « terminé »** : un testeur peut jouer 5 journées d'affilée sans bug bloquant, comprend seul quoi faire, et voit son solde évoluer selon la qualité de son tri et de ses choix d'offres.

### v0.1.1 — Refonte de la boucle (livrée, accepter / refuser et réputation remplacés par la v0.1.2)

Chaque étape doit rester jouable et testable.

**R1 — Marché et vente libre**
- [x] La journée démarre directement, sans écran d'offres (livraisons provisoires à heures fixes en attendant R2)
- [x] Marché avec dérive quotidienne et saturation par les ventes (§ 5.4), avec tests
- [x] Écran « Vente » au bureau : cours, tendance, saturation, « Vous recevrez ≈ Y € », vente par benne
- [x] Capacité des bennes (« PLEINE » sur la balance), bennes non vidées le soir
- [x] Charges fixes quotidiennes, bilan mis à jour

**R2 — La route et les demandes en continu**
- [x] Route devant le portail (voie d'entrée + voie de sortie), véhicules low-poly (voiture, voiture + remorque, fourgonnette, camion-benne)
- [x] File au portail (3 au maximum), arrivées aléatoires avec un creux à midi, plus d'arrivées après 17 h
- [x] Demandes sur l'ordinateur : catégorie vague, masse approximative, prix ou droit d'entrée, patience
- [x] Accepter → le véhicule entre, attend si la zone est saturée (> 400 kg), déverse, repart ; refuser → il repart
- [x] Notification et compteur de demandes en attente dans le HUD (+ jauge de la zone de déchargement)

**R3 — Bennes déposées (porte-benne)**
- [x] Camion porte-benne qui dépose et reprend une benne physique sur un emplacement marqué (2 au maximum)
- [x] Minuteur sur la benne et dans le HUD, paiement à la récupération, pénalité linéaire jusqu'à 0 €
- [x] Réputation selon le retard (avec R4)

**Aménagement (retour testeur, livré avec R3)**
- [x] Bureau modélisé (cabane, bureau, PC dont l'écran s'ouvre en grand au clic)
- [x] Préau retiré (deviendra un achat)
- [x] Bennes déplaçables et orientables (F), décharge fixe

**R4 — Progression**
- [x] Réputation à paliers qui débloquent véhicules, catégories et fréquence d'arrivée
- [x] 3 objectifs du jour
- [x] Taux de recyclage (jour et cumul)
- [x] Bilan du soir avec les barres de progression
- [x] ~~Rond-point à l'entrée de la cour~~ remplacé par un circuit à sens unique : entrée, pont-bascule, quais, sortie (retour testeur)

### v0.1.2 — « Tout traiter avant la fermeture » (retour testeur, objectif actuel)
- [x] Plus d'acceptation ni de refus : planning du jour tiré le matin, clients qui paient à l'arrivée, file de 4 au portail
- [x] Objectif du jour : tous les véhicules venus et plus rien sur le site ; prime et série, ou frais de stockage
- [x] Commandes facultatives de livraisons de ferraille (et de câbles) sur l'ordinateur
- [x] Extensions choisies à la boutique (publicité, artisans, bennes de chantier, gravats, câbles) à la place de la réputation et des objectifs tirés au hasard
- [x] HUD, ordinateur du bureau et bilan refaits autour de l'objectif

**Retours après le premier test de la v0.1.2**
- [x] Ouverture côté cour de la décharge, avec un mur invisible pour le joueur
- [x] Grand balai (R) pour pousser plusieurs objets à la fois
- [x] Conduite des véhicules : courbe de vitesse, cap lissé, roues qui tournent et braquent, suspension, remorque articulée

**Deuxième série de retours**
- [x] Plus de chute sous la carte en déplaçant une benne, et filet de sécurité (joueur et objets)
- [x] Mains du joueur
- [x] Balai levé par défaut, plaqué au sol au clic gauche, à force limitée
- [x] Économie : une journée réussie rapporte environ 200 €
- [x] Attelage visible : boule, tête d'attelage, timon en V, roue jockey
- [x] 9 nouveaux déchets
- [x] Physique plus stable (objet porté, coups du joueur, vitesses plafonnées)

**Troisième série : robot et automatisation**
- [x] Le joueur est un robot : bras mécaniques à pinces
- [x] Journée jusqu'à 19 h (13 min réelles) et compte à rebours visible
- [x] Échap ferme l'ordinateur et la boutique
- [x] Ligne de tri : trémie, tapis, virages, aimant, trieuse optique (§ 8.5)

**Quatrième série : plateau, inventaire, interface**
- [x] Plateau de réception sur la zone de déchargement, avec détecteur de niveau (§ 8.5)
- [x] Inventaire des machines (touches 1 à 6, X pour ranger)
- [x] Refonte de l'interface façon jeu de simulation (§ 10)

**Équilibrage mesuré**
- [x] Modèle économique sur 30 jours et rythme des phases (§ 8.6)

**Robots**
- [x] Robot trieur : ramassage, portage, dépôt dans la bonne benne (§ 8.7)
- [x] Robots sans borne : garage, missions, préférences, ordres sur le terrain, bulles et bips (§ 8.7)
- [x] Chemins sur une grille de la cour, attente du joueur, contournement entre robots
- [x] Chemin « robots » dans le modèle économique, prix réglé pour valoir la ligne sur 30 jours (§ 8.6)
- [x] Trappes de débord du plateau de réception : les robots prennent le relais d'une ligne pleine (§ 8.7)

**Son et retours**
- [x] Sons procéduraux spatialisés : chocs, joueur, machines, véhicules, journée, ambiance, interface (§ 10)
- [x] Retours visuels : valeur et série du tri, marque du viseur, benne qui rebondit, poussière, compteur d'argent, tampon d'objectif (§ 10)
- [x] Volume dans l'écran de pause, touche M

### v0.2 — Progression et élimination
- ~~Boutique du soir et premières machines : chariot, benne supplémentaire, aimant + convoyeur~~ (aimant et convoyeur livrés avec la ligne de tri)
- ~~Bennes déplaçables~~ (livré en v0.1.1)
- ~~Boutique du soir avec les premières améliorations (§ 8.4)~~ (livrée : tablette, bennes agrandies, benne supplémentaire, zone agrandie, diable, préau (retiré depuis), emplacement P3 ; la publicité est devenue une extension)
- [x] Contrats sur plusieurs jours (§ 4.4)
- [x] Progression du robot joueur : expérience, modules, défis, note du jour, premiers pas (§ 3.5, 3.6, 9.1)
- [x] Astuces au bon moment et carnet de bord (§ 3.5), mode dev (§ 9.2)
- [x] Accueil à l'entrée : barrière, dialogue avec les clients, interphone, robot d'accueil (§ 4.6)
- [x] Pesée à juger au pont-bascule (§ 4.6) et réputation du centre (§ 4.7)
- [x] Trouvailles et vitrine (§ 5.5), événements du jour et météo (§ 3.6)
- [x] Camion de collecte (§ 8.8)
- [x] Décorations, couleurs, enseigne et grands travaux (§ 8.9)
- Incinérateur, particules et filtres
- Déchets toxiques et conteneur spécial ; bennes spéciales à acheter, dont une cuve à huile avec mini-physique de liquide (bidons à vider, § 6.3)
- [x] Objets mixtes à casser à la masse (§ 5.6)
- [x] Sons et retours visuels plus riches

### v0.3 — Gestion
- [x] ~~Employés (trieur, cariste) avec salaires~~ remplacés par l'équipe de robots (§ 8.8)
- ~~Séparateur à courants de Foucault~~ (remplacé par la trieuse optique réglable), broyeur, presse à balles
- ~~Réputation des vendeurs, outils d'inspection~~ (livrés sous une autre forme : pesée et réputation du centre), négociation
- Événements (inspection, incendie de batterie, client pressé)

### v0.4+ — Automatisation et coop
- ~~Tri optique~~ (livré), usine entièrement automatisée
- [x] Second quai de déchargement (§ 8.8)
- [x] Ligne de tri : arrêt par pièce et d'urgence, trois vitesses, broyeur, aiguillage, vrais fantômes (§ 8.5)
- [x] Agrandissement du terrain : la raffinerie (§ 14)
- [x] Transport du métal : sorties de benne, tapis jusqu'à l'usine, chariot, drone à seuil (§ 14)
- [x] Écrans allégés, explications au survol
- **Coop en ligne** (hôte qui fait autorité, WebRTC ou WebSocket)
- Emballage pour Steam (Electron / Tauri)

## 13. Hors périmètre de la v0.1

Machines, employés, incinérateur, toxiques, négociation, réputation des vendeurs, coop, sons élaborés, assets 3D externes, menus d'options avancés.

## 14. La raffinerie (fin de partie, livrée)

Une fois le tri bien rodé, le joueur ne vend plus ses métaux bruts : il les transforme. Valeurs dans `data/factory.ts`, règles pures dans `systems/factory.ts`.

**La chaîne** : métal trié → **poudre** (broyage) → **lingot brut** (fonderie) → **lingot pressé** (presse) → **bobine** (laminoir). Rien ne se perd en route. Le tri reste la seule source de métal.

| Produit (× le cours du métal) | Acier | Aluminium | Cuivre |
|---|---|---|---|
| Poudre | 2,0 | 1,5 | 1,25 |
| Lingot brut | 3,0 | 2,1 | 1,5 |
| Lingot pressé | 4,2 | 2,8 | 1,8 |
| Bobine | 6,2 | 3,9 | 2,35 |

**S'agrandir** (boutique, onglet « Usine ») : d'abord le terrain à l'est (6 000 €, niveau 8), derrière la palissade « Terrain à vendre ». Puis les ateliers, dans l'ordre de la chaîne : broyage 4 000 €, fonderie 8 000 € (niveau 9), presse 7 000 € (niveau 10), laminoir 16 000 € (niveau 12). Trois niveaux chacun. Acheté en journée, un atelier sort de terre en 40 s derrière ses échafaudages ; acheté le soir, il est prêt le matin. Autour : entrepôt (500 kg au départ, jusqu'à 12 t), drone plus fort, toits solaires (−60 % d'électricité), équipe de nuit.

**Amener le métal** : le broyage est livré avec une **entrée** à l'est de la cour, à la place fixe, et un **chariot**. Trois moyens, du plus manuel au plus paresseux (règles dans `systems/metalFlow.ts` et `systems/factory.ts`) :

| Moyen | Prix | Débit |
|---|---|---|
| Chariot à pousser | offert | 100 kg par voyage |
| Sortie de benne et tapis | 450 € la sortie, plus les tapis | 300 kg/min d'acier, 144 d'aluminium, 96 de cuivre (Mk I) |
| Drone cargo | 2 500, 4 000 puis 6 000 € | 32, 55 puis 78 kg/min |

La **sortie de benne** se colle contre une benne de métal et pose des balles sur le tapis qui passe devant. Une ligne de tri peut aussi finir directement à l'entrée. Le **drone** part quand une benne atteint le seuil choisi pour ce métal. Règle d'équilibrage : le drone au dernier niveau apporte toujours moins qu'une seule sortie de benne (vérifié par un test). La collecte automatique laisse à l'usine les bennes qui l'alimentent.

**La coulée** : au pupitre de la fonderie, dans les 9 dernières secondes de chauffe, E quand l'aiguille est dans le vert donne 12 % de la valeur du lot et de l'expérience. Sinon, la coulée se fait seule, sans prime. N arrête ou relance un atelier.

**L'ordinateur, onglet « Usine »** : les métaux acceptés et le seuil du drone, ce qui se transforme ou se garde, le stock et le prix de chaque produit, les ventes, l'expédition automatique. Un camion vient charger ; l'argent arrive quand il repart.

**Commandes industrielles** : jusqu'à trois à la fois, payées 1,4 fois le prix, en 2 à 5 jours. Une commande manquée ne coûte rien.

**Rythme mesuré** (modèle économique, joueur moyen) : terrain vers le jour 45, laminoir vers le jour 65. Ensuite, environ 6 800 € par jour contre 2 100 € sans raffinerie.
