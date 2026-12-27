# Changelog

## [Non publié] — v0.1 en cours

### Amener le métal à l'usine, et des écrans plus clairs
- **Entrée de l'usine** à l'est de la cour, livrée avec le broyage : un tapis y arrive, ou on y vide le chariot.
- **Sortie de benne** (450 €, touche 0) : elle se colle contre une benne de métal, presse le métal en balles et les pose sur le tapis qui passe devant. Sa hotte s'allonge jusqu'au tapis. Mk I : 300 kg/min d'acier, 144 d'aluminium, 96 de cuivre.
- **Chariot à métal**, offert avec le broyage : E pour le pousser, charger 100 kg à une benne, vider à l'usine ; clic droit pour le lâcher.
- **Drone en option** (2 500 €, trois niveaux) : il vient dès qu'une benne atteint le seuil choisi, métal par métal (0, 25, 50 ou 75 %). Il apporte 32 à 78 kg/min, toujours moins qu'une seule sortie de benne.
- **Une ligne de tri peut finir à l'usine** : le métal trié y entre directement. Le tout-venant est rejeté sur le côté.
- **Corrigé** : grand rectangle noir sur les bulles des robots.
- **Écrans allégés** : quelques mots par carte, le reste dans une bulle au survol (« i »).
- **Onglet Robots** : la liste de l'équipe à gauche, le robot choisi à droite.
- **Onglet Usine de la boutique** : les trois façons d'amener le métal, côte à côte, avec leur débit.

### Décisions (transport du métal)
- Le drone n'est plus offert : il rendait les tapis inutiles. Une ancienne sauvegarde avec un broyage garde le sien.
- Le métal voyage en balles, une par une, pour ne pas saturer la physique ni les tapis.
- L'entrée de l'usine a une place fixe et ne se déplace pas. Ce qui la gênait est rangé ou déplacé.
- Une balle ne compte pas une deuxième fois dans le recyclage, et ne rapporte pas d'expérience.
- La nuit, les sorties de benne reliées continuent d'alimenter l'usine, sans simuler les tapis.
- Le métal brut n'occupe pas plus de 30 % du stock par matériau, pour que l'acier ne prenne pas toute la place.

### La raffinerie : une fin de partie
- **Terrain à vendre** à l'est de la cour (boutique, nouvel onglet « Usine »). Une fois acheté, la palissade s'ouvre sur 1 200 m², avec un quai et une voie pour les camions.
- **Quatre ateliers** à la suite : broyage (poudre), fonderie (lingots bruts), presse (lingots pressés), laminoir (bobines). Chaque étape vaut plus cher, l'acier surtout : une bobine vaut 6 fois le métal brut. Trois niveaux par atelier.
- **Chantiers visibles** : l'atelier monte derrière ses échafaudages, puis ses machines tournent vraiment.
- **Drone cargo** : il vide les bennes de métal et ravitaille l'usine tout seul.
- **Coulée à la main** : au pupitre de la fonderie, E quand l'aiguille est dans le vert, pour une prime.
- **Entrepôt**, toits solaires, équipe de nuit.
- **Onglet « Usine » sur l'ordinateur** : stock, prix, ateliers, ventes, expédition automatique, commandes industrielles.
- Trois astuces, trois séries de défis, lignes dans le bilan du soir. F2 : « Usine complète ». F3 : ligne « Usine ».

### Décisions (raffinerie)
- Aucune perte de métal en route : la transformation est toujours un gain, le choix porte sur le temps et la place.
- Le tri reste la seule source de métal : l'usine n'achète rien.
- Un drone plutôt qu'un chariot : rien ne gêne le joueur, les robots ni les véhicules dans la cour.
- Les produits raffinés ont leur propre marché : en vendre ne fait pas baisser le cours du métal brut.
- Les emplacements des bâtiments sont fixes, pour que la chaîne se lise d'un coup d'œil.
- Le camion de la raffinerie a sa propre route et ne croise pas les clients. Il n'arrête pas le joueur et ne s'arrête pas pour lui.
- Le château d'eau, un lampadaire et des peupliers ont changé de place pour libérer le terrain.

### Corrigé : objets ronds bloqués au sol
- Des objets ronds (boîtes, tapis roulés, pots…) devenaient impossibles à attraper et à pousser au balai une fois arrêtés. Le jeu les endormait de force, et le moteur physique les perdait. Ils sont maintenant freinés, et s'endorment d'eux-mêmes.

### Robots trieurs : plus de bornes, un garage
- **Bornes supprimées.** Un robot acheté sort du garage, au coin nord-ouest, et travaille dans toute la cour.
- **Missions** : tout, métaux, tout-venant, quai 1, quai 2, bennes des clients, suivre le joueur. **Préférences** : matériaux et objets à cocher.
- **Onglet « Équipe »** (ordinateur et boutique) : état en direct, mission, préférences, nom, améliorations, revente, « appliquer à tous ».
- **Ordres sur le terrain** : E change la mission du robot visé, G lui dit de suivre. Avec un robot qui suit, E sur un objet le lui fait chercher.
- **Plus vivants** : bulles, bips selon l'humeur, regards, gestes d'attente, arrivée derrière un rideau qui se lève.
- **Broyeur** : les robots y portent les objets mixtes, puis trient les morceaux.
- **Plus fiables** : passage entre deux bennes et sous les tapis, file d'attente aux bennes, contournement du joueur, secours s'ils sont bloqués.
- **Mesuré** (objets triés en 180 s, 3 tirages) : 1 robot 11 à 13 au lieu de 12 à 13, 3 robots 35 à 36 au lieu de 30 à 33, 6 robots 65 à 68 au lieu de 28 à 39.
- **Bulles** : elles rapetissent quand on est tout près, au lieu de remplir l'écran.
- **Anciennes sauvegardes converties** : chaque borne devient un robot, avec son nom, son niveau et ses améliorations.

### Décisions (robots)
- 8 robots au plus, un par box. Une ancienne sauvegarde qui en a plus les garde tous ; les autres dorment devant le garage.
- Les bornes restées en stock deviennent des robots au travail, donc payés chaque jour.
- L'antenne, qui agrandissait le rayon d'action, devient « Vision » : des gestes plus rapides.
- Une préférence veut dire « seulement ça », pas « d'abord ça ».
- Les trappes de débord s'ouvrent du côté des bennes à métaux.
- Grille de déplacement au pas de 0,25 m au lieu de 0,5 m : la ligne de démonstration coupait la cour en deux. Portée du télescope : 5,6 m au lieu de 5,4 m.
- Le broyeur est servi d'office, sans mission à choisir. Pour garder les objets mixtes à la masse, donner des préférences aux robots ou arrêter le broyeur.
- Les robots ne poussent pas le joueur ; s'il bouche le seul passage, ils demandent trois fois, puis se glissent à côté.
- Le modèle économique suit le nouveau débit (4 objets par minute et par robot).
- Chariot élévateur et sacs du coin nord-ouest déplacés au nord-est, pour dégager le garage.

### Décorer son centre, et un décor plus riche
- **Onglet « Décoration »** : 31 décorations à placer où l'on veut (touche B), dont plusieurs s'utilisent : bancs, café, chat, radio, borne d'arcade, néon, danseur gonflable.
- **Couleurs du centre** : palissade, bureau, marquages, bras du robot, bennes. **Enseigne** au nom choisi par le joueur.
- **6 grands travaux** : fresque, toit végétal, mare aux canards, ombrière solaire, totem lumineux, montgolfière.
- **Charme** : six rangs. Il fait monter doucement la réputation, et les visiteurs font des remarques.
- **Vitrine des trouvailles déplacée** contre le bureau, sous un auvent éclairé, avec sol dallé et plantes.
- **Cour** : treillis fleuris, panneaux d'affichage, extincteurs, outils, coins de stockage, bureau meublé.
- **Alentours** : viaduc avec un train, voitures de passage, pigeons, grue, immeubles, château, pylône radio, haies fleuries.
- **Corrigé** : les haies traversaient les planches de la palissade.
- **Corrigé** : après quelques secondes dans une fenêtre, un clic pouvait compter plusieurs fois (achats en double).
- **Mode dev (F2)** : « Toutes les décorations » et « Centre tout décoré ».
- **Mesuré** (6 vues, cour sans décoration, avant l'arrivée des nouveaux objets) : +5 à +11 % d'appels de dessin et +13 à +14 % de triangles par rapport à la version précédente. Cour entièrement décorée : 580 à 880 appels, 1,37 à 1,59 million de triangles.

### Décisions (décorations)
- Le charme n'agit que sur la réputation : +20 points au plus, répartis nuit après nuit. Les bornes des tests d'économie n'ont pas bougé.
- La répétition rapporte de moins en moins (55 % à chaque copie) : varier vaut mieux qu'aligner des nains.
- Reprise à 60 % : on peut changer d'avis sans que ce soit gratuit.
- 80 décorations posées au plus, pour garder le jeu fluide.
- S'asseoir ne déplace que le regard. La partie d'arcade se joue toute seule, avec un score et un record.
- Rien ne se pose sur le trajet des véhicules, dans l'allée d'accueil ni devant la porte du bureau. Un test vérifie le trajet de tous les véhicules.
- Les voitures de passage restent sur la voie du fond et attendent si un client y roule.
- Les pigeons ne se posent qu'aux endroits où le joueur ne construit rien, et s'abritent sous la pluie et la nuit.

### Plus de variété : déchets, chargements, véhicules
- **20 nouveaux déchets**, en 1 à 3 variantes : caddie, bouteille de gaz, brouette, baignoire, boîte de conserve, parabole, panneau routier, fût de bière, cafetière, gaine, bassine à confiture, robinetterie, serpentin, valise, nain de jardin, skateboard, ours en peluche, WC, parasol, guitare.
- **3 nouveaux objets mixtes** : micro-ondes, petit frigo, vélo.
- **Chargements à thème** : 14 histoires (Cuisine rénovée, Fin de vide-grenier, Atelier vélo…), affichées au planning, à l'arrivée et à l'accueil.
- **3 nouveaux véhicules** : pick-up et triporteur dès le départ, camion plateau avec l'accueil des artisans. Leur chargement se voit, et ce sont les vrais objets.
- **Véhicules plus personnels** : peluches, plantes et dés dans la cabine, chien passager, autocollants, objets, canoë ou coffre sur le toit, nouvelles couleurs et nouveaux emblèmes.
- **Corrigé** : les objets ronds (tuyau, moquette, fût, ballon d'eau chaude) rampaient sans fin à 5 cm/s et restaient actifs. Ils s'arrêtent après 1,5 s.
- **Mesuré** : la valeur d'un kilo change de moins de 5 % par catégorie, et de moins de 1 % d'un thème à l'autre. Les bornes de `balance.test.ts` n'ont pas bougé.

### Décisions (variété)
- Un thème change les objets, jamais la masse de chaque matériau. Le cuivre d'un frigo est donc retiré du cuivre en vrac.
- Les nouveaux véhicules prennent leur part sur la voiture, la remorque et la fourgonnette : une journée pèse autant qu'avant.
- Les commandes n'ont pas de thème.
- Le nain en plâtre ressemble exprès à la trouvaille « nain doré ».
- Le triporteur n'a jamais de poids suspect.
- Test « masse annoncée d'un lot » : la marge devient l'objet le plus lourd (le canapé, 38 kg) au lieu de 30 kg, car un lot s'arrête sur l'objet qui atteint sa masse.

### Ligne de tri : arrêt, vitesses, broyeur, vrais fantômes
- **Arrêter une machine** : N sur la machine visée ; N maintenu arrête ou relance toute la ligne. Balise verte, rouge ou orange, boîtier à boutons sur chaque pièce, coup de poing rouge sur le plateau, sons d'arrêt et de reprise.
- **Fini les empilements** : une pièce arrêtée, pleine ou en bourrage fait attendre celles d'avant. Un séparateur dont la benne est pleine retient ses objets au lieu de les envoyer à la décharge.
- **Trois vitesses** (Mk I, II, III) par pièce (U) ou pour toute la ligne (boutique, onglet « Ligne de tri »), avec modèles, animation et son différents. Le goulot est indiqué.
- **Broyeur** (2 400 €, après une trieuse) : il broie les objets mixtes arrivés par le tapis ou jetés à la main, et rend leurs morceaux un par un.
- **Aiguillage** (280 €) et **tapis long de 6 m** (110 €).
- **Fantôme** : le vrai modèle remplace la boîte, pour les machines et les bennes.
- **Inventaire** : touches 1 à 9 puis 0, cases vides resserrées.
- **Corrigé** : des objets tombaient à côté de la ligne en haut du tapis montant, au bout des goulottes et à la jonction des pièces.
- **Mode dev (F2)** : la ligne montée a un broyeur ; bouton « Ligne : vitesse suivante ». **Astuce** « Piloter la ligne ».
- **Mesuré** (mêmes chargements, 92 à 124 objets) : 22, 33 et 50 objets par minute en Mk I, II et III.
- **Mesuré** (journée accélérée, deux quais, broyeur) : 1 330 kg entrés, 1 330 kg triés, aucun objet tombé de la ligne (Mk II). Journées surchargées (17 véhicules, 3,6 à 3,9 t, jusqu'à 240 objets sur le site) : aucun bourrage définitif ni plantage, un objet sur 1 500 tombé à côté, et 5 à 90 objets restants à 19 h. Un premier essai avait bloqué sur le caddie de supermarché, plus haut que la barre de nivelage : la barre est relevée à 1,2 m et un objet coincé finit par basculer. Les 78 sortes d'objets sont ensuite passées quatre fois chacune, posées au hasard.

### Décisions (ligne de tri)
- N et U : touches libres, au même endroit sur AZERTY et QWERTY. E garde le réglage de la trieuse, des trappes et de l'aiguillage.
- La vitesse ne dégrade pas le tri (environ 1 % d'erreurs partout). Son prix est l'achat et l'entretien.
- Une ancienne sauvegarde charge ses machines en Mk I, en marche.
- Le broyeur touche la prime de démontage, mais pas l'expérience. Il coûte 8 € par jour, et les vitesses Mk II et III augmentent l'entretien de 10 et 25 % : dans le modèle, ces achats ne changent les gains que d'environ 4 %, mais doublent le temps libre du joueur.
- Dans le modèle économique, broyeur et vitesses sont des achats de fin de partie (jours 24, 45 et 53 en moyenne). Ils n'y rapportent pas plus d'argent : 1 827 €/jour contre 1 958 € sans eux, aux jours 41 à 60 (20 parties). Ils font gagner du temps au joueur et dépensent une caisse qui dormait. Les bornes du test n'ont pas changé.
- Le débit de la ligne du modèle passe de 16 à 22 objets par minute en Mk I, d'après la nouvelle mesure.

### La masse remplace le bloc de casse
- **Bloc de casse supprimé**, avec sa zone interdite.
- **Masse (touche T)**, possédée dès le début, tenue par les deux bras du robot. Clic gauche : frapper, maintenu pour enchaîner. Clic droit maintenu : grand coup chargé. Relâché au bon moment, c'est un coup parfait.
- **Impact** : arrêt net, secousse de caméra, éclats aux couleurs de l'objet, étincelles sur le dur, sons en couches (sifflement, coup sourd, matière).
- **Viseur** : losange violet quand un objet mixte est à portée, coups restants, barre de résistance. Les touches s'affichent pour les premiers coups.
- **Boutique** : masse lourde (280 €) et masse hydraulique (1 100 €, onde de choc), chacune avec son modèle.
- **Prime de démontage** : 0,40 € par kg pour chaque objet mixte cassé par le joueur.
- **Mesuré** (4 essais par objet, première masse) : un coup pour le ventilateur, 2 pour la télé, la chaise et la fenêtre (1 s), 4 pour la machine à laver (2,2 s).
- **Mesuré** (modèle, joueur moyen, 20 parties, jours 41 à 60) : 1 985 €/jour avec la ligne et 2 057 € avec les robots, contre 1 987 et 2 074 € avant les objets mixtes, et 1 644 et 1 628 € avec le bloc.

### Décisions (masse)
- Un lancer fort fissure encore, sans jamais casser : la masse reste l'outil.
- Le grand coup est sur le clic droit, comme la charge du lancer ; le gauche maintenu enchaîne les coups simples.
- La résistance se compte en coups de la première masse, plus en énergie par kilo.
- Un objet ordinaire envoyé dans la bonne benne à la masse compte comme un lancer.
- L'interphone passe sur la touche I : T sort la masse.
- L'expérience d'une casse n'est donnée qu'au joueur, pas à une machine.
- Dans le modèle, le joueur achète la masse lourde après la tablette, et casse d'abord ce que la ligne pourra finir de trier. Le premier robot arrive encore un peu plus tôt qu'avant les objets mixtes (jour 4,9 en moyenne contre 5,3) : la borne du test reste à 4.

### Accueil des clients à l'entrée
- **Tout le monde s'arrête** : le pont-bascule est maintenant dans l'allée d'entrée, devant une barrière fermée. On parle au conducteur (E), puis on le laisse décharger (1), on le refuse (2), ou on facture l'écart (3) si le poids est suspect.
- **Mini dialogue sans pause** : nom, chargement, poids, prix, état des quais. Six caractères de clients, avec leurs phrases, leur voix et leur patience.
- **Conducteurs vivants** : ils regardent le joueur, saluent de la main et répondent dans une bulle.
- **Poser une question** (4) à un client au poids suspect donne un indice.
- **Interphone** (350 €, touche I) pour répondre de n'importe où, puis **robot d'accueil** (900 €) dans sa guérite. Une sauvegarde avec l'ancien portique de contrôle reçoit les deux.
- **Corrigé** : textures qui clignotaient au portail d'entrée. La palissade et ses poteaux entraient dans les piliers, et l'ancienne barrière dans le socle du mât.
- **Mode dev (F2)** : bouton « File de 4 clients ».

### Décisions (accueil)
- Le jeu ne se bloque jamais : un client sans réponse finit par entrer seul, contre un peu de réputation.
- Un véhicule n'avance sur la balance que si un quai ou un emplacement peut le recevoir. L'ordre d'arrivée est respecté.
- Le client refusé traverse le site et sort à l'ouest : aucun demi-tour dans l'allée.
- La touche 2 veut toujours dire « refuser », pour ne pas se tromper d'un client à l'autre.
- Avec un poids suspect, E ne suffit pas : il faut choisir 1, 2 ou 3.
- Le bonus de site vidé suit la part de clients acceptés, sinon refuser tout le monde serait rentable.
- La personne vient d'un calcul sur la demande : rien de plus à sauvegarder, et les tirages existants ne changent pas.
- Le quai n° 2 reçoit aussi les poids suspects, puisque tous passent sur la balance.

### Menus, pause et boutique
- **Les menus ne mettent plus le jeu en pause** : la journée continue derrière l'ordinateur, la tablette, le carnet ou les outils, et la fenêtre se met à jour chaque seconde. Seul Échap, sans menu ouvert, met en pause.
- **Corrigé** : Échap fermait un menu puis affichait la pause, parce que le navigateur refuse de reprendre la souris juste après. Le jeu la redemande maintenant tout seul, puis à la première touche ou au premier clic.
- **La touche qui ouvre un menu le ferme** (Tab, C, H, F2). Taper un nom de robot ne déclenche plus de raccourci.
- **Boutique** : acheter ne déplace plus les cartes ; la place du stock et du bouton de revente est toujours réservée.
- **Préau retiré** : son prix est remboursé dans les sauvegardes qui l'avaient.
- **Interface** : l'écran de pause n'est plus recouvert par les jauges ; le cadre de niveau ne passe plus devant elles au démarrage.

### Décisions (menus)
- Ouvrir un menu avec un objet en main le pose : on ne porte rien sans regarder.

### Objets mixtes et bloc de casse
- **5 nouveaux objets** faits de plusieurs matières : machine à laver, vieux téléviseur, chaise de bureau, fenêtre vitrée, ventilateur. Trois variantes chacun, et trois états : entier, fissuré, presque cassé.
- **À casser avant de trier** : lancés assez fort, ils éclatent en 2 ou 3 objets connus. Jetés entiers, c'est une erreur.
- **Bloc de casse** près du quai 1 : les chocs y comptent triple. *(Remplacé depuis par la masse.)*
- **Retours** : bruits de verre, de tôle et de plastique, poussière, message, XP, bonus de « casse nette », défi « objets cassés », astuce.
- **Mode dev (F2)** : bouton « Objets à casser ».
- **Mesuré** (10 essais par cas, orientations au hasard) : à pleine charge sur le bloc, un seul lancer suffit pour quatre objets sur cinq ; la machine à laver en demande 1 à 4 à 3 m, 1 ou 2 à 5 m. À pleine charge au sol : 1 à 7 lancers, et la machine à laver n'y casse pas. Sans charge : presque jamais, et seulement après plusieurs lancers.
- **Mesuré** : 200 chargements vidés (1 600 objets mixtes), aucun cassé.

### Décisions (objets mixtes)
- La machine à laver pèse 26 kg et non 32 : c'est la masse de ses morceaux.
- Le téléviseur et le ventilateur ne donnent pas de cuivre : à 6 €/kg, ils faisaient arriver la première ligne et le quai 2 trop tôt. Les tables de cuivre en vrac baissent un peu en échange de la machine à laver.
- Le bloc est dans la marge déjà interdite du quai 1 : aucune sauvegarde n'est gênée.
- Les dégâts ne sont pas sauvegardés.
- Dans le modèle économique, les revenus de fin de partie baissent de 10 à 20 % : le joueur passe du temps à casser, et la ligne perd les objets mixtes qu'il n'a pas repris.

### Pesée, réputation, astuces, mode dev et corrections
- **Pont-bascule** : la balance n'était qu'un décor. Elle pèse maintenant chaque véhicule. Certains clients pèsent plus que déclaré, donnent une excuse, et le joueur juge : facturer (E) ou laisser passer (G). Portique de contrôle à acheter pour l'automatiser.
- **Réputation du centre** en étoiles : elle joue sur les droits d'entrée et le nombre de clients.
- **Astuces** : 16 cartes affichées une fois, au bon moment, et un carnet de bord (H) pour tout relire.
- **Mode dev** sur l'écran titre : argent infini, outils de test (F2), sauvegarde séparée.
- **Expérience** : bien plus lente. Dans le modèle : niveau 5 vers le jour 5 ou 6, niveau 10 vers le jour 29 (avant : 5 à 7 dès le premier jour). Une ancienne sauvegarde garde son niveau.
- **Corrigé** : bandeau de niveau coupé ; objets encastrés l'un dans l'autre, qui se séparent maintenant seuls ; sauts de caméra dus aux pics de la souris, filtrés (compteur dans F3).
- **Sons** : pas du robot, bips de recul, chocs et robots adoucis et moins fréquents.
- **Interface** : le cadre de niveau ne recouvre plus les jauges quand il y a deux quais.
- **Corrigé** : le jeu pouvait se figer quand un robot, une machine ou une benne retirait un objet touchant celui qu'on porte.

### Décisions (pesée et réputation)
- L'excuse d'un menteur ne tient jamais debout et celle d'un honnête toujours : le joueur peut avoir raison à chaque fois.
- Un client sans réponse repart seul : la pesée ne doit pas bloquer la file.
- La réputation revient lentement vers 50, pour qu'un mauvais jour se rattrape.
- La bande de réputation est étroite (±10 % sur les entrées) pour ne pas dérégler l'économie mesurée.

### Cabines et conducteurs des véhicules
- **Conducteurs** : de vrais personnages en volume, assis au volant, à la place des silhouettes plates collées au pare-brise. Visage, coiffure, casquette, lunettes, barbe et tenue tirés au hasard ; parfois un passager.
- **Vitres transparentes** avec reflet du ciel, sur une cabine creuse : tableau de bord, volant, sièges.
- **Phares** ronds avec réflecteur et verre bombé, sur les voitures, fourgons et camions.
- **Fluidité** : les formes sont préparées au chargement ; l'arrivée d'un client ne les recalcule plus.

### Second quai et équipe de robots
- **Quai n° 2** : deuxième zone de déchargement, deux véhicules à la fois, une jauge par quai, le plateau de réception s'y pose. Livré avec une **benne tout-venant**, évacuée contre paiement.
- **Onglet « Équipe »** (ordinateur) : noms, niveaux, améliorations, postes, priorités et cadence des robots.
- **Robots** : panier (plusieurs objets par voyage), bras télescopique pour les bennes des clients, contournement du joueur, fanion.
- **Contrat de collecte** : un camion vend les bennes pleines, moins 10 %.
- **Circulation** : les véhicules réservent leur trajet sur le site et ne se chevauchent plus, y compris dans la file.
- **Bennes supplémentaires** : 4 niveaux. **Debug (F3)** : la ligne de démo en pose une deuxième sur le quai 2.
- **Mesuré** : 3 robots, même tas de 148 objets, 3 minutes : 27 à 37 objets triés sans amélioration, 101 à 114 avec moteurs et panier au maximum.
- **Déchargement** : la charge tombe plus loin sur le plateau. Sur une journée avec une ligne, 3 objets sur 167 retombent derrière, contre 23 sur 159 avant.
- **Corrigé** : un gel du jeu (balai sorti puis E sur une trouvaille disparue) ; recharger en pleine journée après un achat rendait les déchets en gardant l'argent.

### Décisions (second quai et équipe)
- L'achat du quai 2 déplace les bennes, mais il est refusé si une machine ou le préau gêne.
- Un robot vendu est toujours le moins expérimenté ; la moitié du prix de ses améliorations est remboursée.
- Si la journée se termine avant la fin de l'arrêt du camion de collecte, rien n'est vendu.
- Le tout-venant évacué ne compte pas comme recyclé.
- Le jeu ne sauvegarde que le soir : recharger en journée ramène à la boutique du soir précédent.
- Le quai 2 coûte 3 500 € au lieu des 2 500 € prévus : avec les primes, il arrivait trop tôt.

### Progression du robot, trouvailles, nouveau décor et nouveaux modèles
- **Mon robot (touche C)** : chaque bon tri à la main donne de l'expérience, plus en série et de loin. Un niveau = un module à installer, parmi 9 : bras, jambes, pince grappe (plusieurs objets à la fois), paume magnétique, scanner (V)…
- **Défis** sur toute la partie, **note du jour** (S à D) au bilan du soir, et **premiers pas** guidés en 8 étapes pour une nouvelle partie.
- **Trouvailles** : 16 pièces rares cachées dans les chargements. E pour garder ; elles s'exposent dans une vitrine à côté du bureau et attirent des visiteurs.
- **Contrats** sur plusieurs jours, dans l'ordinateur : livraison d'un métal, site propre, tri à la main.
- **Événements du jour**, annoncés la veille (cours qui flambe, brocante, inspection…), et **météo**.
- **Décor** : le soleil se déplace dans la journée, les lampadaires s'allument le soir, pluie, brume et nuages. Nouveau sol peint, hall de tri, silos, château d'eau, portique, végétation qui bouge au vent. L'écran titre montre la cour à l'heure dorée.
- **Modèles** : les 34 objets, les véhicules (carrosseries et livrées variées, conducteurs), les bennes (le tas monte avec le remplissage), les machines, le robot trieur et les bras du joueur sont remodelés. L'acier est bleuté, l'aluminium clair, le cuivre orange.
- **Debug (F3)** : niveau et série, +500 XP, faire apparaître une trouvaille, changer la météo.
- **Mesuré** : tas de 150 objets, 780 appels de rendu contre 2 778 avant (1,38 million de triangles contre 1,05).
- **Vérifié dans le navigateur** : trois journées complètes jouées en accéléré (18 clients, 401 objets triés) sans erreur ; 357 objets lancés par grappes de 4 ; sauvegarde rechargée à l'identique.

### Décisions (progression et décor)
- Les primes restent un complément : une série rapporte 2 à 10 € tous les 10 tris. Des valeurs plus hautes faisaient arriver la première ligne de tri au jour 5 au lieu de 7 à 10 dans le modèle économique.
- Un contrat manqué ne coûte rien : il ajoute un objectif, pas une punition.
- Les robots ne touchent pas aux trouvailles : c'est au joueur de les repérer.
- La météo ne change que l'ambiance.
- Les ventes, les clients servis et les journées réussies donnent aussi de l'expérience, pour qu'un centre automatisé fasse encore progresser le joueur.

### Trappes de débord : les robots après la ligne
- **Nouveau : les trappes de débord du plateau de réception** (E sur le plateau). Quand la ligne est pleine, le plateau ne s'arrête plus : un détecteur fait sortir les **métaux** en trop par une trappe sur le côté, au sol, où les robots les prennent et les portent aux bennes. Le tout-venant continue vers la ligne. Les trappes s'ouvrent du côté où une borne de robot est posée.
- **Mesuré dans le navigateur** (mesure refaite à lots identiques, la première comparait des lots de tailles différentes) : ligne complète et deux robots, plateau toujours chargé, 4 minutes, 3 tirages. Trappes fermées : 97, 107 et 95 objets traités. Trappes ouvertes : 180, 231 et 203. Le gain vient surtout du plateau qui ne s'arrête plus : les robots eux-mêmes portent 31 à 34 objets.
- **Robots plus malins** : ils ne prennent plus un objet qu'ils ne peuvent porter nulle part (benne pleine, ou benne de l'autre côté d'une ligne qui coupe la cour). Deux robots ne vont plus chercher au même endroit d'un tas. Deux robots qui se touchent ne s'attendent plus l'un l'autre indéfiniment.
- **Modèle économique** : le joueur moyen achète la ligne complète vers le jour 25, se retrouve débordé, achète deux robots (jours 26 et 28) et vide de nouveau son centre au jour 30. 101 tests.

### Décisions (trappes)
- Les trappes ne laissent sortir que les métaux. Le tout-venant va à la décharge par la ligne, car un robot du côté des bennes n'a souvent pas de chemin jusqu'à la décharge.
- La ligne garde la priorité : les trappes ne servent que quand l'entonnoir est plein.
- Le côté s'ouvre selon les bornes de robots proches ; s'il n'y en a aucune, les deux côtés s'ouvrent (tas à trier à la main).

### Robots trieurs
- **Nouveau : le robot trieur** (boutique, onglet Robots, 1 500 €, 12 €/jour). Il arrive avec sa borne de recharge (touche 7). Posé, il ramasse tout seul les objets qui traînent à moins de 12 m de sa borne (30 kg au plus) et porte chacun dans la bonne benne, le tout-venant à la décharge. Il ne se trompe jamais. Quand il n'a plus rien à faire, il rentre à sa borne.
- **E sur la borne ou le robot** : il ramasse tout, les métaux ou le tout-venant. L'écran de la borne affiche son numéro, ce qu'il fait, son réglage et ce qu'il a trié dans la journée.
- **Il se débrouille dans la cour** : chemin calculé autour des bennes, machines, préau et décharge, jamais sur le passage des véhicules. Il attend si vous lui barrez la route et contourne un autre robot.
- **Modèle économique** : le chemin « robots » vaut le chemin « ligne » sur 30 jours (1er robot vers le jour 6 pour un joueur moyen, la 1re ligne vers le jour 10).
- **Vérifié dans le navigateur** : un robot trie environ 4 objets par minute avec les bennes à 13 m. Deux robots sur trois lots : 64 objets triés, aucune erreur, aucun robot coincé, aucun chevauchement. Ranger un robot ou fermer le centre pendant qu'il porte un objet le lui fait lâcher proprement. 99 tests.
- **Corrigé** : Échap reprend le jeu depuis l'écran de pause, quand le navigateur l'autorise (sinon le bouton « reprendre » clignote). Le vent est moins fort.

### Décisions (robots)
- Un robot s'achète comme une machine (inventaire, pose, rangement, revente) : sa borne est une machine qui ne se raccorde à rien.
- Les robots passent au travers des objets au sol au lieu de les pousser : un corps qui avance sans céder envoyait des objets voler hors de la cour.
- Pas de batterie à gérer pour l'instant : le robot travaille toute la journée.
- ~~Limite connue : à côté d'un plateau de réception, un robot n'attrape que ce qui est sur les bords.~~ Réglé par les trappes de débord (voir plus haut).
- Échap ne peut pas toujours reprendre le jeu : la plupart des navigateurs refusent de recapturer la souris sur cette touche.

### Son et retours
- **Le jeu a du son**, entièrement généré par le code (aucun fichier) et spatialisé :
  - chocs différents selon l'objet (métal plein, tôle, tube, canettes, câble, bois, plastique, caoutchouc, sac, carton, gravats), plus forts selon la violence du choc et le poids ;
  - pas, réception de saut, prise, lâcher, lancer, charge du lancer, balai qui racle ;
  - « ding » de bon tri dont la note monte quand on enchaîne, buzz d'erreur ;
  - tapis, plateau de réception, jets d'air des trieuses, aimant ;
  - moteurs des véhicules selon leur vitesse, bip de recul, vérins du porte-benne ;
  - bips à 2 min et 1 min de la fermeture, tic-tac des 10 dernières secondes, klaxon, fanfare de l'objectif atteint ;
  - vent, oiseaux, et sons de l'interface (clics, fenêtres, caisse, achat, refus, notifications).
- **Retours visuels** : le « pop » d'un objet trié par le joueur donne sa valeur au cours du jour et la série ; marque verte ou rouge autour du viseur ; la benne rebondit ; poussière sous les gros chocs ; compteur d'argent qui défile avec les gains et dépenses affichés en dessous ; tampon « Site propre ! » à l'objectif.
- **Volume** réglable dans l'écran de pause, touche **M** pour couper. Le panneau F3 affiche le nombre de sons en cours.
- **Vérifié dans le navigateur** : tous les sons sortent à un niveau proche ; un lot de 300 kg qui tombe fait environ 120 chocs, puis le tas au repos ne fait plus aucun bruit ; bons tris enchaînés (série ×2), erreur, poussière, rebond des bennes et tampon contrôlés. 85 tests.

### Décisions (son)
- Les chocs ne passent pas par la physique : un choc est un brusque changement de vitesse d'un objet entre deux pas de calcul. C'est simple et ne coûte presque rien.
- Le « ding » et la marque du viseur ne concernent que les objets que le joueur a eus en main dans les 8 dernières secondes, pour que la ligne de tri ne sonne pas comme une machine à sous.
- 28 sons en même temps au plus ; au-delà, les nouveaux chocs sont ignorés (les sons de l'interface passent toujours).
- Le son démarre au premier clic (les navigateurs l'exigent).

### Équilibrage mesuré
- **Modèle économique** : il joue 30 jours avec les vraies règles du jeu et un joueur simulé (lent, moyen, bon), pour mesurer quand chaque achat devient possible. Des tests gardent le rythme obtenu.
- **Avant** : impact qui montait sans fin (amendes dès le jour 17, fermeture vers le jour 35), première ligne de tri jamais achetée en 30 jours par un joueur moyen, spirale de faillite pour un joueur débordé.
- **Après** (joueur moyen) : chariot et tablette les jours 1–2, première ligne vers le jour 10, ligne complète vers le jour 21, puis de nouveau débordé vers 13 clients (place pour les robots). Ni faillite ni amende en 30 jours, quel que soit le joueur.
- **Changements** :
  - un client paie son droit d'entrée quand il décharge, plus à son arrivée au portail : un client refoulé (zone pleine) ne paie plus ;
  - l'impact redescend de 1 point plus 10 % de sa valeur chaque soir, et un kg de déchet enfoui compte 0,003 au lieu de 0,008 : l'impact se stabilise selon le volume enfoui ;
  - frais de stockage de 0,10 €/kg au lieu de 0,30 € ;
  - machines moins chères : plateau 1 200 €, trémie 350 €, tapis 60 €, virage 90 €, aimant 600 €, trieuse 1 200 €.

### Décisions (équilibrage)
- Rythme visé, à partir des étapes données par le testeur : tri à la main, machines, robots, agrandissement. Première ligne vers le jour 10 (environ 2 h de jeu) pour un joueur moyen.
- Le modèle ne simule pas la physique : temps par objet estimé, et débit de ligne mesuré dans le navigateur (16 objets/min). Les chiffres sont des ordres de grandeur à confirmer en jouant.

### Plateau de réception, inventaire, nouvelle interface (quatrième série de retours)
- **Plateau de réception** (boutique, 3 200 €) : un grand fond mouvant posé sur la zone de déchargement. Les véhicules vident dessus, il avance doucement, resserre tout dans un entonnoir et le monte sur un seul tapis. Plus besoin de poser les objets un par un sur la ligne.
  - Un détecteur de niveau arrête le fond quand l'entonnoir est plein et le relance quand il se vide : la ligne reçoit un filet régulier. Voyant vert en marche, orange en attente.
  - Sur les rampes, les objets se resserrent vers le milieu en montant.
  - La ligne de démonstration du debug part maintenant du plateau.
- **Inventaire** : les machines achetées arrivent dans une barre en bas de l'écran (une case par type, avec le nombre). Touches 1 à 6 pour en sortir une et la poser, X sur une machine posée pour la ranger. Une rangée de tapis se pose d'affilée tant qu'il en reste en stock.
- **Nouvelle interface** façon jeu de simulation : police condensée, jaune de sécurité, angles coupés, bandes de signalisation, touches dessinées en touches de clavier, jauges segmentées. L'ordinateur et la boutique deviennent des fenêtres à onglets, le bilan un livre de comptes avec un verdict, l'écran titre un vrai menu avec les commandes.
- **Vérifié en simulation** : 4 chargements vidés sur le plateau de la ligne de démonstration (193 objets) : 192 traités, 2 au mauvais endroit. Sans le détecteur de niveau, la ligne débordait (14 erreurs, 9 objets perdus). Pose, pose en série et rangement testés dans le navigateur. 82 tests.

### Décisions (plateau, inventaire, interface)
- Le plateau a une seule place possible, la zone de déchargement : il est fait pour elle, et cela évite de gérer des véhicules qui vident ailleurs.
- L'inventaire ne contient que les machines. Bennes et préau se déplacent toujours avec F.
- X range une machine au lieu de la revendre ; la revente (50 %) se fait depuis la boutique, pour une pièce en stock.
- Une pièce peut dépasser de 1,5 m au-dessus du fossé de la décharge, pour qu'une ligne de tapis de 3 m puisse y finir sans alignement au centimètre.
- Le fond du plateau n'a pas de secousses anti-blocage : c'est une file d'attente, pas un tapis.
- Police : Bahnschrift (fournie avec Windows), sinon une police condensée du système. Aucune police téléchargée.

### Robot, fin de journée, automatisation (troisième série de retours)
- **Le joueur est un robot de tri** : bras mécaniques jaunes, articulations sombres, pinces à trois doigts, voyant vert.
- **Plus de temps** : la journée va de 8 h à 19 h et dure environ 13 minutes réelles (au lieu de 10 pour 8 h–18 h). Il reste au moins 2 minutes réelles après la dernière arrivée.
- **Compte à rebours** sous la barre du haut : « Fermeture dans m:ss », avec une barre qui se vide. Il passe à l'orange à 2:00 et au rouge clignotant à 1:00, avec un message à chaque palier.
- **Échap ferme les menus** : l'ordinateur (retour au jeu) et la boutique ouverte depuis l'ordinateur (retour à l'ordinateur). La boutique du soir et le bilan restent à valider par leur bouton.
- **Ligne de tri automatique** (boutique, section « Ligne de tri ») :
  - trémie d'alimentation au sol (on y pousse les déchets au balai), avec une rampe et une barre de nivelage ;
  - tapis droits et virages (à gauche ou à droite) ;
  - aimant suspendu (acier) et trieuse optique réglable (alu, cuivre, acier ou tout-venant), chacun avec une goulotte au-dessus d'une benne ;
  - pose avec F, emboîtement automatique des pièces (flèches cyan quand elles sont reliées), G pour inverser, X deux fois pour revendre à 50 % ;
  - électricité et entretien de chaque pièce débités au bilan ;
  - bouton de debug « ligne de tri » qui pose une ligne complète de démonstration avec ses bennes.
- **Comportement des tapis** :
  - les objets sont portés par un champ de vitesse (pas par le frottement), recentrés et tournés dans les virages ;
  - les objets longs s'alignent dans le sens du tapis ;
  - un séparateur pousse l'objet jusqu'à ce qu'il ait quitté le tapis ;
  - un objet coincé reçoit des secousses de plus en plus fortes, puis traverse un instant les autres objets pour sortir du tas.
- **Vérifié en simulation** (102 objets de tous types, un toutes les 1,5 s) : 98 à 100 % des objets sortent de la ligne, environ 98 % au bon endroit. 18 tests de logique sur les machines.

### Décisions (robot, automatisation)
- Pas de séparateur à courants de Foucault : la trieuse optique, réglable sur un matériau, couvre le même rôle et reste simple à comprendre.
- Virages de 1,6 m de rayon : avec un rayon plus serré, les gros objets (canapé, matelas) se coinçaient.
- Les objets sont déplacés par une vitesse imposée sur un tapis sans frottement : c'est stable et prévisible, alors qu'un tapis à frottement fait rouler et rebondir les objets.
- Revente des machines à 50 %. Coût quotidien de 1 à 8 € par pièce.
- Échap ne peut pas reprendre le pointeur de la souris (règle des navigateurs) : fermer un menu ramène au jeu, et un clic reprend la main.
- Une ligne peut finir au-dessus de l'ouverture de la décharge : sa zone interdite est coupée au bord de la cour.
- Chargé à fond (un objet toutes les 0,5 s), la ligne reste lente : un tas déborde de la trémie. C'est voulu : l'automatisation soulage, mais ne remplace pas complètement le tri à la main.

### Deuxième série de retours testeur
- **Chute sous la carte corrigée** : en déplaçant une benne, la benne et sa fosse suivaient l'aperçu, et ses murs étaient coupés : si on se tenait à l'endroit visé, le sol disparaissait. Désormais, la benne ne bouge qu'au moment où on la pose, et l'aperçu est un volume translucide.
- **Filet de sécurité** : un joueur tombé sous la carte revient au point de départ, un objet revient au-dessus de la zone de déchargement (il reste à traiter).
- **Mains** : gants de travail et manches de veste à bande réfléchissante. Elles bougent avec la marche, se tendent vers l'objet porté et tiennent le manche du balai.
- **Balai** :
  - levé par défaut, plaqué au sol tant qu'on maintient le clic gauche ;
  - devenu un vrai corps physique (25 kg, force limitée) : il pousse un tas mais s'arrête contre un mur. L'ancien balai, à force infinie, pouvait enfoncer un objet dans la rambarde, d'où l'objet coincé sous la barrière de la décharge.
- **Économie** :
  - droits d'entrée relevés (tout-venant 0,30 €/kg, encombrants 0,32, ferraille et câbles 0,06, démolition 0,18) ;
  - acier à 0,25 €/kg, décharge à 0,06 €/kg, charges à 40 €/jour ;
  - prime de journée réussie de 60 € + 15 € par jour de série, stockage des restes à 0,30 €/kg.

  Un test vérifie qu'une journée moyenne réussie rapporte plus de 150 €, même si tout part en décharge.
- **Remorque** : vrai attelage visible (boule sur sa tige, tête d'attelage posée dessus, timon en V qui converge vers elle, roue jockey relevée). Le timon est allongé (1,15 m entre la boule et la caisse), pour que la remorque pivote sans toucher la voiture.
- **9 nouveaux déchets** : palette, chaise en bois, sac de gravats, tuyau en PVC, canapé (38 kg), barbecue, panneau de grillage, cadre de vélo en alu, moteur électrique (cuivre).
- **Physique plus stable** :
  - l'objet porté perd 70 % de sa force et ralentit à 3 m/s dès qu'il touche d'autres objets ;
  - le joueur pousse les objets moins fort en marchant dedans ;
  - la vitesse des objets libres est plafonnée (21 m/s, 25 rad/s), pour éviter qu'un objet éjecté d'un tas ne s'envole.

### Décisions (deuxième série)
- La benne déplacée reste en place (solide) jusqu'à sa pose, plutôt que de déplacer son trou dans le sol en direct : c'est plus simple et on ne peut plus tomber.
- Les mains sont purement visuelles. Elles ne vont pas plus loin que la longueur des bras ; un objet tenu à 2 m reste donc un peu au-delà des mains, comme dans les jeux du genre.
- Les plafonds de vitesse sont au-dessus du lancer le plus fort (19 m/s) : ils ne touchent jamais un lancer normal.

### Décharge ouverte, grand balai, conduite des véhicules (retour testeur)
- **Ouverture de la décharge** : la rambarde côté cour laisse une ouverture de 6 m, marquée d'une bande jaune et noire au sol. Les objets y passent (au balai ou au lancer). Un mur invisible arrête le joueur.
- **Grand balai (touche R)** : une tête de 1,7 m posée au sol devant le joueur pousse plusieurs objets d'un coup. Elle ne touche que les objets, jamais le joueur. On le sort et on le range avec R. Avec le balai en main, on ne peut ni attraper ni déplacer de bennes, et on marche à 75 % de sa vitesse.
- **Conduite des véhicules** :
  - accélération et freinage progressifs, ralentissement avant les virages (vitesse limitée par l'accélération latérale), arrêt en douceur ;
  - cap qui suit la courbe de la route, sans à-coups ;
  - roues qui tournent selon la distance parcourue, roues avant qui braquent selon le virage ;
  - caisse sur suspension : elle plonge au freinage, se cabre à l'accélération et penche dans les virages (ressorts amortis) ;
  - remorque articulée sur la boule d'attelage, qui suit la voiture dans les virages.

### Décisions (balai, véhicules)
- Le balai ne pousse que dans la cour, au sol : il ne peut pas monter les objets dans les bennes de tri, qui gardent le geste du lancer. Il est disponible dès le départ (pas d'achat).
- Le balai est un corps cinématique : il pousse même les objets lourds. Quand le joueur tourne vite, la tête suit avec un léger retard, pour ne pas projeter les objets.
- En marche arrière, la remorque est ramenée dans l'axe de la voiture, comme le ferait un conducteur qui contre-braque. Elle arrive donc droite au quai de déchargement.

### Nouvelle boucle : « tout traiter avant la fermeture » (retour testeur)
- **Plus rien à accepter ni à refuser.** Chaque matin, le planning du jour est tiré : 6 clients au départ, répartis entre 8 h et 16 h 30, moins nombreux à midi. Le premier arrive dès l'ouverture. Chacun paie son droit d'entrée en arrivant et attend son tour au portail (4 au maximum ; si la file est pleine, le suivant arrive 10 min plus tard).
- **Objectif du jour** : tous les véhicules prévus sont venus et il ne reste plus rien sur le site (ni au sol, ni dans une benne déposée). Un message l'annonce, puis on peut fermer le centre au bureau. Fermer est possible dès que tous les véhicules sont venus, même s'il reste des déchets (le bureau prévient alors du coût).
- **Bilan** :
  - journée réussie : prime de 40 € + 10 € par jour de série (jusqu'à +100 €) ;
  - journée ratée : frais de stockage de 0,50 €/kg laissé, et la série repart de zéro ;
  - après une réussite, le bilan suggère de développer le centre.
- **Commandes facultatives** : 3 livraisons de ferraille par jour sur l'ordinateur (de câbles aussi avec l'extension). Payées à la commande, livrées 15 à 35 min plus tard. Elles sont rentables pour un bon trieur, mais s'ajoutent aux déchets à traiter.
- **Extensions à la boutique** (section « Développer le centre ») :
  - Publicité, 3 niveaux, +2 clients par jour chacun ; elle remplace le panneau publicitaire ;
  - Accueil des artisans (fourgonnettes) ;
  - Location de bennes de chantier (porte-bennes) ;
  - Gravats de démolition (camions-bennes) ;
  - Câbles et électrique.
  
  Les extensions autres que la publicité ajoutent chacune un client par jour. Gravats et câbles demandent d'abord l'accueil des artisans. L'emplacement P3 demande la location de bennes.
- **HUD** : « Véhicules arrivés / prévus » et « À traiter : X kg » dans la barre du haut. En haut à droite, le panneau de l'objectif remplace les objectifs du jour.
- **Ordinateur du bureau** : planning du jour, commandes, bennes déposées, vente. L'écran du PC dans le monde affiche les véhicules arrivés.
- **Supprimés** : accepter / refuser, la patience des clients, la réputation et ses paliers, les 3 objectifs tirés au hasard.

### Décisions (nouvelle boucle)
- **Tous les clients paient un droit d'entrée**, y compris pour la ferraille et les câbles (0,04 €/kg, puisque la valeur est dans la revente). L'achat de lots n'existe plus que sous forme de commandes.
- **Le volume du jour ne grandit pas tout seul** : seules les extensions l'augmentent, puisque c'est le joueur qui règle sa difficulté. Au départ, voitures et remorques seulement (environ 500 à 800 kg par jour).
- **« Traité »** veut dire « mis dans une benne ou à la décharge ». La décharge reste donc un moyen rapide de réussir la journée, au prix de l'argent, de l'impact et du métal perdu.
- Une benne déposée que le chauffeur reprend pleine ne compte plus dans les déchets du site : la perte est déjà le paiement à 0 €.
- À 18 h, les véhicules encore au portail déversent tout d'un coup (ce qui compte comme reste). Les clients qui n'ont pas pu venir à cause de la file sont oubliés.
- Le délai des bennes déposées ne dépend plus que du poids, puisque la réputation n'existe plus.
- **Sauvegardes** : celles d'avant ce changement ne sont pas reprises (le format de la journée a changé). Il faut commencer une nouvelle partie.

### Retours du testeur (bennes, boutique, finitions)
- **Bennes semi-enterrées** : chaque benne est dans une fosse bordée de béton, avec son rebord à 0,8 m du sol. Le mur de parpaings et le grand panneau disparaissent : le matériau est peint sur les flancs de la benne. La balance est sur la face avant.
- Le **sol de la cour** est désormais découpé autour des fosses (et de la décharge). Il se reconstruit quand on déplace une benne, et la fosse suit la benne pendant qu'on la place.
- Une **barrière invisible** au-dessus du rebord arrête le joueur (sauter dans une fosse le coincerait), mais pas les objets lancés.
- **Boutique accessible toute la journée** : bouton « Boutique » sur l'ordinateur du bureau et sur la tablette. Elle reste proposée le soir après le bilan.
- **Pare-brise** couleur vitre sur tous les véhicules (ils étaient cachés dans l'arrondi de la carrosserie). Le camion a un vrai grand pare-brise.
- **Lignes de rive** continues dans les virages du site et dans les virages d'entrée et de sortie.
- **Encadrements** du bureau sans scintillement : les montants ne touchent plus les tranches des murs.
- L'**afficheur du pont-bascule** passe à la sortie du pont et ne cache plus le bureau. Il affiche son texte.
- Panneau SENS UNIQUE retiré.

### Décisions (bennes, boutique)
- Les bennes enterrées ont une bordure en béton qui fait partie de leur emprise. Les bennes de départ sont donc espacées de 3 m (au lieu de 2,6 m).
- Le sol des fosses n'existe que sous les bennes. La fosse ne se voit qu'au moment de déplacer une benne.
- Un achat fait en journée prend effet tout de suite. Une benne supplémentaire est posée sur une place libre de la cour, même si des objets y traînent.

### Nouveau plan du site, véhicules, déchets et équilibrage
- **Circuit à sens unique** à la place du rond-point : les clients attendent sur le bas-côté de la route, entrent par le portail ENTRÉE (est), passent sur le pont-bascule devant le bureau, longent la cour, reculent à quai, puis ressortent par le portail SORTIE (ouest). Plus aucun demi-tour sur place. Panneaux ENTRÉE / SORTIE / SENS UNIQUE, portique « Centre de recyclage », flèches au sol, barrières levées.
- **Zone sud** : le bureau est au bord de la voie, avec une pelouse, des arbres, une table de pique-nique, un banc et le parking du personnel.
- **Véhicules refaits** : carrosseries aux profils arrondis (et non plus des boîtes), passages de roue, vitrages encastrés, portes, poignées, rétroviseurs, feux qui brillent. Les camions ont une calandre chromée, des gyrophares, des marchepieds, des réservoirs et un pot d'échappement. Benne du camion-benne à raidisseurs, bras et vérins du porte-benne, timon de la remorque. Le hayon s'ouvre vers le haut.
- **13 nouveaux déchets** : radiateur, casserole, caisse à outils, tube d'échafaudage (acier) ; échelle, chaise de jardin (alu) ; ballon d'eau chaude, couronne de fil (cuivre) ; matelas, chaise en plastique, carton, seau, rouleau de moquette (décharge). Ils sont répartis dans les catégories de lots.
- **Anciens déchets détaillés** : cercles et bouchon du fût, pneu et rayons de la roue de vélo, branches de la jante, canettes qui dépassent du sac, flasques en bois de la bobine, manchons du tuyau, nœud du sac poubelle, clous de la planche. Ces détails ne coûtent rien à la physique.
- **Nouvelles textures** : tissu et plastique.
- **Équilibrage** : le délai d'une benne déposée dépend de son poids (60 min + 0,35 min/kg), puis se resserre avec la réputation (×1 au palier 1, ×0,65 au palier 5). La journée réelle passe de 8 à 10 minutes.

### Décisions (plan, véhicules, déchets)
- La sortie se fait à l'ouest et la file d'attente reste sur la route à l'est : la voie interne ne bloque jamais la route publique. Le site est « occupé » tant qu'un véhicule n'a pas dépassé x = −6 sur la voie interne.
- La bande au sud de la voie interne (route, pont-bascule, bureau, pelouse) est inconstructible. Les bennes se placent dans la cour.
- Les pièces `visual` d'un objet sont dessinées sans collision. Les pièces `hidden` sont des collisions sans dessin, par exemple le volume sous l'assise d'une chaise, qui évite des pieds fins instables.
- Le délai des bennes déposées reste généreux au départ (environ 2 h de jeu pour 200 kg) : un bon joueur doit pouvoir trier proprement au lieu de tout vider au sol.

### Refonte graphique
- **Textures procédurales**, dessinées par le code au lancement : herbe, béton en dalles, asphalte, brique, planches, bois, tuiles, métal peint usé et rouillé, parpaings, terre caillouteuse, tôle ondulée, bandes de danger, caoutchouc, carton. Chacune a son relief (normal map). Aucun fichier externe.
- **Rendu** :
  - ciel en dégradé, et reflets de ce ciel sur les métaux ;
  - tons « filmiques » (ACES) et étalonnage léger : saturation, contraste, vignette ;
  - soleil chaud dont les ombres suivent le joueur, donc nettes partout ;
  - occlusion ambiante (GTAO) à mi-résolution.
- **Décor** :
  - cour en dalles de béton avec traces de pneus, taches et herbes folles au pied de la clôture ;
  - clôture en planches sur un soubassement en parpaings, avec poteaux ;
  - gazon, haies et environ 140 arbres (dont des arbres d'automne) autour du centre, collines au loin, lampadaires ;
  - deux coins aménagés (conteneur maritime, palettes, fûts, cuve), désormais inconstructibles.
- **Bureau** : murs en brique, toit à deux pans en tuiles, charpente apparente, encadrements en bois, jardinière. À l'intérieur : plancher, étagères avec cartons, établi, ordinateur beige à écran profond, chaise, tasse.
- **Bennes** : métal peint usé, rebord, raidisseurs, poteaux d'angle, anneaux de levage ; mur arrière en parpaings.
- **Véhicules** : carrosserie peinte brillante, vitres sombres, roues avec jantes, phares, feux, pare-chocs, calandre, rétroviseurs.
- **Objets** : l'acier est peint et usé, l'alu et le cuivre sont du métal brillant. Formes plus rondes, sacs bosselés.
- **Performance** :
  - le décor statique est fusionné par matériau (de 920 à 261 appels de dessin) ;
  - l'occlusion ambiante se coupe toute seule si la moyenne dépasse 22 ms par image ;
  - un bouton du panneau F3 permet de la couper ou de la rallumer.

### Décisions (graphismes)
- La règle « low-poly, `flatShading`, pas de textures » de la v0.1 est levée à la demande du testeur. On garde « aucun asset externe » : toutes les textures sont générées par le code.
- Les valeurs de rendu (lumière, ciel, effets) sont dans `src/data/look.ts`, et celles du décor dans `src/data/scenery.ts`.

### v0.2 · Boutique du soir
- Après le bilan, une **boutique** s'ouvre avant le jour suivant. Chaque amélioration du GDD § 8.4 y est proposée avec son effet, la corvée qu'elle supprime et son prix :
  - **Tablette** (450 €) : la touche Tab ouvre l'écran du bureau de n'importe où.
  - **Bennes agrandies** (2 niveaux, 350 € puis 700 €) : +50 % de capacité par niveau, pour toutes les bennes.
  - **Benne supplémentaire** (2 au maximum, 600 € puis 900 €) : on choisit acier, alu ou cuivre ; elle est posée dans la cour à la première place libre et se déplace avec F.
  - **Zone de déchargement agrandie** (400 €) : les véhicules déchargent jusqu'à 700 kg dans la zone au lieu de 400 kg.
  - **Diable** (300 €) : à 40 kg portés, on garde 78 % de sa vitesse au lieu de 45 %.
  - **Panneau publicitaire** (500 €) : +20 % de clients. Il apparaît au bord de la route, visible depuis la cour.
  - **Emplacement de dépose P3** (700 €) : un 3e porte-benne peut déposer sa benne en même temps.
  - **Préau** (800 €) : un toit sur 4 poteaux, posé près des bennes. Il se déplace avec F comme les bennes. Les bennes peuvent être dessous, mais pas sur ses poteaux. Pas encore d'effet de jeu : la pluie arrivera en v0.3.
- Les achats sont sauvegardés aussitôt. Une partie reprise le soir rouvre la boutique.
- Sauvegarde version 8. Les sauvegardes en versions 6 et 7 sont reprises, sans amélioration.

### Décisions (boutique)
- La boutique n'est ouverte que le soir, entre le bilan et le jour suivant. Pas de condition de réputation pour l'instant : seul l'argent limite les achats.
- La « benne tri plus tard » du GDD n'est pas proposée. La benne supplémentaire est une seconde benne d'un matériau existant.
- Le préau est purement visuel tant que la pluie n'existe pas. Il reste proposé parce que le testeur voulait pouvoir l'acheter.

### v0.1.1 · R4 — Progression, et rond-point
- **Rond-point** juste après le portail, avec un îlot gazonné, une bordure et un arbre. Les véhicules roulent maintenant à droite (entrée côté droit, sortie côté gauche) et tournent dans le sens anti-horaire. Les demi-tours serrés de 2 m sont supprimés.
  - Pour décharger, le véhicule fait le tour jusqu'au côté ouest, s'arrête, puis recule en S jusqu'à la zone jaune. Il repart en avant par le rond-point.
  - Le porte-benne sort du rond-point vers l'ouest, recule en quart de tour sur son emplacement, puis repart par le rond-point.
  - Un client refusé fait simplement le tour du rond-point.
  - Les véhicules ralentissent avant chaque arrêt et marquent une courte pause pour passer la marche arrière.
- Les emplacements des bennes déposées sont décalés vers l'ouest (P1 en x = −9, P2 en x = −12,5) et le bureau d'un mètre vers l'est. Les zones interdites à la construction suivent.
- **Réputation** (0 à 100, 5 niveaux à 0, 15, 35, 60 et 85) :
  - elle monte de +1 par client servi, +3 par benne déposée rendue à l'heure, +2 par objectif réussi ;
  - elle baisse de −1 par client parti sans réponse, de −1 à −3 selon le retard d'une benne déposée (−3 si elle repart pleine), et de −3 chaque soir où l'impact dépasse 50.
- **Ce que débloquent les niveaux** :
  - niveau 1 : voitures, remorques, porte-bennes (rares), tout-venant, encombrants, ferraille ;
  - niveau 2 : fourgonnette et démolition ;
  - niveau 3 : camion-benne et câbles ;
  - à chaque niveau : plus de clients, plus de porte-bennes et de meilleures primes.
- Affichage de la réputation :
  - barre du haut : « ★ niveau · points » et une jauge vers le niveau suivant ;
  - bureau : barre de progression et ce que débloque le niveau suivant ;
  - notification à chaque nouveau niveau.
- **3 objectifs du jour**, tirés chaque matin et adaptés au niveau :
  - servir N clients ;
  - vendre X kg d'un matériau ;
  - aucune erreur de tri ;
  - taux de recyclage ≥ X % ;
  - rendre N bennes déposées à l'heure ;
  - encaisser X € de droits d'entrée ;
  - trier X kg.
  
  Ils s'affichent en haut à droite, avec une barre, et au bureau. Un objectif réussi donne une prime (40 € × facteur du niveau) et +2 de réputation, avec une notification.
- **Taux de recyclage** : masse arrivée dans la bonne benne de recyclage divisée par la masse totale triée (bennes et décharge). Il est calculé pour la journée et depuis le début.
- **Bilan** : primes d'objectifs, taux de recyclage (jour et cumul), section « Progression » avec la barre de réputation, le gain ou la perte du jour, ce que débloque le niveau suivant, et les objectifs réussis ou manqués.
- Debug (F3) : bouton « +10 réputation ».
- Sauvegarde version 7. Les sauvegardes en version 6 sont reprises (réputation à 0).

### Décisions (R4)
- On commence à 0 de réputation, au niveau 1. Fourgonnette et démolition arrivent au niveau 2, camion-benne et câbles au niveau 3. Les niveaux 4 et 5 n'apportent que du rythme et des primes, en attendant la boutique et les contrats (v0.2).
- « Aucune erreur de tri » et « taux de recyclage » sont jugés à la fermeture, et seulement si au moins 150 kg ont été triés, pour qu'on ne puisse pas les réussir sans rien faire. Les autres objectifs sont validés dès que la cible est atteinte.
- Le taux de recyclage compte les déchets ultimes mis en décharge comme triés mais pas recyclés : accepter beaucoup de tout-venant fait baisser le taux, ce qui donne un vrai arbitrage pour cet objectif. Les seuils commencent à 40 % (et non 70 % comme dans l'exemple du GDD).
- Une erreur de tri est un objet mis dans le mauvais conteneur, décharge comprise (du métal enfoui).
- Le jeu est mis en ligne sous forme d'artefact Claude privé, pour le tester sur un autre PC.

### v0.1.1 · R3 — Bennes déposées, aménagement de la cour
- **Porte-benne** (nouveau véhicule orange) : il pose sa benne verte sur un emplacement marqué (P1 ou P2, à gauche du chemin, près de la décharge), puis repart. La benne est physique et pleine d'objets à sortir à la main. Son écran affiche l'heure limite, le temps restant, le nombre d'objets à sortir et le paiement prévu.
- Le client paie un droit d'entrée majoré (0,30 €/kg) quand le chauffeur reprend sa benne. Dès que la benne est vide, le chauffeur arrive et paie plein tarif. À l'heure limite (1 h 30 après la dépose), il vient quand même et attend : le paiement baisse proportionnellement au retard, jusqu'à 0 € quand le retard atteint le délai accordé. Il repart alors avec sa benne et ce qu'elle contient encore.
- Au bureau, une demande de porte-benne affiche « Le client paie X € à la reprise » et le délai. Le bouton Accepter est grisé s'il n'y a pas d'emplacement libre. Une section « Bennes déposées » suit chaque benne posée. La barre du haut affiche un minuteur par benne (jaune puis rouge en retard), et des notifications annoncent la dépose, le chauffeur qui attend et le paiement. Le bilan compte les bennes rendues, en retard et reprises sans paiement.
- **Bureau modélisé** : une cabane avec une porte, une fenêtre, une lampe, un bureau, une chaise et un PC. Son écran affiche en direct l'heure, la caisse et les clients en attente. Cliquer dessus (ou E) ouvre l'interface en grand.
- **Préau retiré** : il deviendra un achat (GDD § 8.4).
- **Bennes déplaçables** : regarder une benne et appuyer sur F. Elle suit le regard sur une grille de 0,5 m, la molette la tourne et un clic la pose sur une empreinte verte. Le clic droit ou F annule. Chaque benne a son propre panneau de fond avec son enseigne, et des bennes accolées font mur. Les zones réservées (chemin des véhicules, zone jaune, emplacements des bennes déposées, décharge, bureau) sont interdites. La disposition est sauvegardée.
- Sauvegarde version 6.

### Décisions (R3)
- Le paiement d'une benne déposée dépend du moment où elle est vidée, pas de l'arrivée du chauffeur : le trajet du camion ne pénalise pas le joueur.
- Pas de porte-benne après 16 h, et l'heure limite ne dépasse jamais 17 h 45. À la fermeture, une benne vide est payée selon son retard, une benne pleine ne l'est pas.
- Les objets qui débordent de la benne à la dépose comptent comme sortis.
- La réputation liée au retard est arrivée avec R4.

### v0.1.1 · R2 — La route et les clients en continu
- Des clients arrivent toute la journée par la route (environ un toutes les 40 à 70 minutes de jeu, deux fois moins entre 12 h et 13 h 30, plus personne après 17 h). Il y a 4 types de véhicules, en low-poly : voiture, voiture avec remorque, fourgonnette et camion-benne, qui est rare. Chacun apporte certaines catégories de chargement.
- Les véhicules font la queue au portail (3 au maximum, au-delà le client passe son chemin). Le client accepté entre, fait demi-tour devant le hangar, recule jusqu'à la zone jaune et vide son chargement : la benne bascule pour la remorque et le camion, le coffre s'ouvre pour la voiture et la fourgonnette. Ensuite il repart par la voie de sortie. Un client refusé fait demi-tour.
- Bureau, section « Clients au portail » : catégorie, masse annoncée, véhicule, « Vous payez X € » ou « Le client paie X € », jauge de patience (60 min de jeu), boutons Accepter et Refuser. L'argent change de mains à l'acceptation, et un lot à acheter exige d'avoir les fonds.
- Un seul véhicule décharge à la fois, et seulement si la zone de déchargement contient moins de 400 kg : il faut trier pour faire de la place.
- La barre du haut affiche le nombre de clients au portail (clignotant) et une jauge de remplissage de la zone de déchargement (« Zone saturée »). Une notification annonce chaque arrivée et chaque départ par impatience.
- Bilan : clients servis, refusés, partis sans réponse, et ceux qui n'ont pas pu se garer.
- Les bennes se touchent et le mur de fond est collé contre elles : plus de vide où les objets lancés se perdaient.
- Debug (F3) : bouton « Faire venir un client ».

### Décisions (R2)
- Le temps est en pause pendant que l'écran du bureau est ouvert (comme pour tous les écrans), ce qui laisse lire les demandes. À revoir si ça enlève trop de pression ; la tablette (§ 8.4) rendra l'aller-retour optionnel.
- Un client accepté attend son tour sans limite de patience. À 18 h, les clients acceptés qui n'ont pas encore déchargé vident leur chargement d'un coup, car ils ont déjà payé ; ceux qui attendaient une réponse repartent sans pénalité.
- En attendant la réputation (R4), toutes les catégories sont disponibles dès le jour 1, démolition et câbles compris (fourgonnette, camion-benne).
- Les véhicules n'ont pas de collision : ils ne poussent ni le joueur ni les objets.

### v0.1.1 · R1 — Marché qui sature et vente libre
- La journée démarre directement (plus d'écran d'offres le matin). En attendant la route (R2), 3 livraisons arrivent à 8 h 10, 10 h 30 et 13 h 30, avec une catégorie tirée au hasard (tout-venant, encombrants, ferraille). Un toast annonce chaque livraison et son montant.
- Catégories de chargement du GDD § 4.2 (`data/economy.ts`) : les lots de ferraille et de câbles s'achètent ; pour le tout-venant, les encombrants et la démolition, le client paie un droit d'entrée.
- Marché (§ 5.4) : dérive quotidienne bornée à ±15 % et saturation `exp(−pression/sensibilité)`. Une vente est payée au prix moyen sur le lot (intégrale), donc découper une vente ne rapporte rien de plus. La pression est divisée par 2 chaque nuit.
- Ordinateur du bureau (E) : cours avec tendance, jauge de saturation, stock et capacité, pureté, « Vous recevrez ≈ X € », bouton « Vendre la benne », livraisons du jour et « Fermer le centre ».
- Capacité des bennes (acier 1 200 kg, alu 500 kg, cuivre 250 kg) : une benne pleine refuse l'objet (texte flottant « Benne pleine »), et la balance affiche le pourcentage de remplissage, puis « PLEINE ». Les bennes ne sont plus vidées le soir.
- Bilan : droits d'entrée, achats, ventes avec leur heure, décharge, charges fixes (60 €), stock invendu estimé.
- Version de sauvegarde 3 : les anciennes sauvegardes sont ignorées.

### Décisions (R1)
- Droits d'entrée et prix d'achat sont réglés à l'arrivée du véhicule (en R2, ce sera à l'acceptation de la demande).
- Un objet refusé par une benne pleine reste sur le tas : il n'est ni compté ni envoyé ailleurs.

### Conception — refonte de la boucle (retour testeur, GDD v0.1.1)
- Le GDD est mis à jour (§ 3, § 4, § 5.3, § 5.4, § 8, feuille de route v0.1.1) ; le code sera adapté par étapes, de R1 à R4.
- Plus de choix d'offres le matin : les véhicules arrivent en continu par la route, et chaque demande s'accepte ou se refuse sur l'ordinateur, avec une patience.
- Vente libre à tout moment, avec un marché qui sature quand on vend beaucoup d'un même matériau (anti « one trick »).
- Contrats express chronométrés sur le temps de traitement ; contrats de fond (taux de recyclage, livraisons) prévus en v0.2.
- Progression : réputation à paliers, objectifs du jour, taux de recyclage, charges fixes, capacité des bennes.

### Étape 4 — Boucle offres → journée → bilan (+ retours testeur de l'étape 3)
**Retours testeur**
- Mur de renvoi derrière les bennes (5,5 m de haut) : les lancers de loin rebondissent dedans.
- Jauge de puissance du lancer : maintenir le clic droit pour charger (1,1 s jusqu'au maximum), relâcher pour lancer.
  Une pression brève fait un lancer doux (25 %). Puissance max relevée (19 m/s pour les objets légers).
- Remplissage des bennes : une couche texturée par matériau (texture procédurale : poutrelles et tôles, canettes, bobines, sacs et pneus),
  empilées dans l'ordre d'arrivée — une erreur de tri apparaît comme une bande d'une autre matière.
- Offres d'achat à durée limitée et contrats : ajoutés à la feuille de route v0.2 (ils modifient le modèle de vente du GDD).

**Boucle de jeu**
- Écran titre « Continuer (jour N) » / « Nouvelle partie ».
- Matin : 3 offres (en général 2 lots + 1 débarras), cours du jour avec variation par rapport à la base, 2 offres max ;
  les lots se paient à l'acceptation (annulables le matin), les débarras sont payés à la livraison.
- `data/economy.ts` : 3 types de lots (ferraille mixte, démolition, électrique) + débarras, avec tables de tirage ; marché, journée, environnement, fin de partie.
- Tirage des lots : masse réelle ±15 %, poids de la table secoués par lot (« chance ») : de la mauvaise à la très bonne affaire ;
  prix = valeur attendue × U(0,75 ; 1,05). Test : gain moyen positif (2 à 35 %) avec ≥ 5 % de mauvaises et de très bonnes affaires.
- Marché : marche aléatoire bornée ±15 % autour du prix de base, pas de ±6 %/jour.
- Hasard reproductible (PRNG à graine dans le `GameState`).
- Camion : entre par un portail dans la clôture sud, recule jusqu'à la zone, bascule sa benne, déverse le lot objet par objet, repart. File d'attente si deux livraisons.
- Horloge 8 h → 18 h en 8 min réelles (en pause quand le jeu est en pause ou qu'un écran est ouvert).
- Bureau : touche E devant l'écran → livraisons du jour, contenu estimé des bennes, « Terminer la journée » (une fois les livraisons terminées).
- Bilan du soir : solde du matin, achats, paiements, ventes par benne (masse, pureté, prix), décharge (dont métal perdu), amende, solde du soir, impact.
- Impact : +0,008/kg de déchet enfoui, +0,025/kg de métal enfoui, −1 par jour ; amende de 25 €/point au-delà de 50 ; fermeture à 100.
- Faillite sous −500 € en fin de journée ; écran de fin avec « Recommencer ».
- Sauvegarde localStorage à la fin de chaque journée, objets non triés compris (position et orientation).
- HUD : jour, heure, argent, jauge d'impact (repère à 50), remplissage de la décharge ; notifications (camion, paiement, 18 h).
- Debug F3 : « Faire apparaître un lot » tire un vrai lot de ferraille mixte de 300 kg ; « Finir la journée » force la fin (livre les camions restants).

**Physique**
- Les objets ronds (bidons, bobines, jantes, pneus, roues, sacs) ont un amortissement de rotation plus fort : Rapier n'a pas de résistance
  au roulement, ils roulaient sans fin et empêchaient le tas de se mettre en veille.
- Colliders des pièces fines épaissis à 6 cm minimum, marge de contact 5 mm, 8 itérations de solveur : les tas se stabilisent
  et s'endorment (≈ 1 corps actif sur 100 une fois les camions passés).

### Étape 3 — Bennes et comptage
- Correctif : après un lancer, impossible d'attraper pendant 0,4 s (`CARRY.regrabCooldownS`), pour ne pas rattraper l'objet si le clic gauche est resté enfoncé.
- Détection : un objet (non porté) dont le centre reste 0,35 s dans une benne ou dans la fosse est compté dans le `GameState`,
  retiré de la physique et du monde. Le test se fait dans le repère local de la benne (prêt pour des bennes déplaçables).
- `systems/containers.ts` (pur, testé) : dépôt, pureté et valeur de vente (`masse correcte × prix × max(0, 1 − 2 × part incorrecte)`),
  coût et capacité restante de la décharge.
- `GameState` : contenu des bennes par matériau, décharge (total enfoui + enfoui aujourd'hui par matériau), prix du jour par matériau.
- **Balances** (retour testeur) : un écran sur chaque benne affiche le poids, la valeur estimée au prix du jour et la pureté (vert / jaune / rouge) ;
  un écran à la décharge affiche l'enfoui du jour, son coût et la capacité restante.
- Tas visuel dans chaque benne qui monte avec la masse.
- Texte flottant « +6 kg cuivre » (vert), « +4 kg acier — mauvaise benne » (rouge), « +6 kg cuivre — perdu » à la décharge (rouge), déchet à la décharge (brun).
- Sons procéduraux (WebAudio) au dépôt : « clang » métallique selon le matériau, bruit sourd pour les déchets ; plus fort si l'objet est lourd.
- Tests : pureté (dont l'exemple du GDD : 10 % d'erreurs → −20 %), dépôts, décharge.

### Étape 2 — Attraper / porter / lancer
- `data/items.ts` : les 12 objets de la v0.1 (GDD § 5.2), chacun décrit comme un assemblage de primitives
  (boîtes, cylindres, tores, « blobs ») qui sert à la fois au maillage et aux colliders ; masse répartie au volume.
- Code couleur des matériaux sur les objets (avec nuances par pièce ; pneus, sacs poubelle et planches ont leur propre teinte dans la famille « déchet »).
- Porter : clic gauche maintenu. L'objet suit un point devant la caméra par un ressort amorti sur sa vitesse,
  limité par une force maximale (1 100 N) : un objet lourd suit plus lentement et ralentit le joueur (jusqu'à −55 % à 40 kg).
  L'orientation suit le regard ; la molette le fait tourner par pas de 15°. Au-delà de 40 kg : « Trop lourd ».
- Lancer : clic droit pendant le port. Impulsion fixe, vitesse plafonnée : les objets légers vont plus loin.
- L'objet porté est lâché s'il reste coincé à plus de 1,4 m du point de prise.
- L'objet porté ne collisionne pas avec le joueur (pas de tremblement, pas de « monter sur ce qu'on porte »).
- Réticule : nom, matériau, masse, contour à la couleur du matériau, rappel des commandes.
- Bus de commandes (`core/commands.ts`) : `grab`, `release`, `throw`, `rotateHeld` passent par un point d'entrée unique (préparation coop).
- Debug F3 : nombre d'objets, objet porté ; « Faire apparaître un lot » lâche 15 objets au hasard (provisoire jusqu'à l'étape 4).
- Les caisses de test de l'étape 1 sont remplacées par un exemplaire de chaque objet dans la zone de déchargement.
- Tests : cohérence des données d'objets, règles de port (masse max, ralentissement, vitesse de lancer).

### Étape 1 — Scène + contrôleur FPS
- Projet Vite + TypeScript (strict) + three.js + Rapier (`@dimforge/rapier3d-compat`) + Vitest.
- Boucle de jeu à pas fixe 60 Hz (accumulateur), rendu découplé, caméra interpolée entre deux pas physiques.
- Scène low-poly `flatShading` : cour bétonnée clôturée, hangar ouvert, zone de déchargement marquée au sol,
  3 bennes (ferreux, alu, cuivre) avec panneaux colorés, fosse de décharge avec garde-corps, bureau avec écran.
- Contrôleur FPS : pointer lock, ZQSD/WASD via `KeyboardEvent.code`, sprint (Maj), saut (Espace) avec tampon
  de saut et « coyote time », collisions via le contrôleur de personnage cinématique de Rapier (marches, pentes),
  le joueur pousse les objets dynamiques.
- Écran « Cliquer pour jouer » / pause (Échap), réticule.
- Panneau de debug F3 : FPS, corps actifs/total, argent, position, au sol, bouton +1 000 €.
- `GameState` pur et sérialisable en JSON (+ tests Vitest).
- 8 caisses de test temporaires dans la zone de déchargement (remplacées par les vrais objets à l'étape 2).

### Décisions
- Le GDD a été déplacé de la racine vers `docs/GDD.md`, comme l'indique CLAUDE.md.
- La fosse de décharge est entourée d'un garde-corps de 1,25 m : le joueur ne peut pas y tomber (pas de moyen d'en ressortir),
  mais peut lancer des objets par-dessus.
- La cour est clôturée (60 × 60 m) pour que le joueur ne tombe pas du monde.
- Molette = rotation autour de l'axe vertical uniquement (le plus utile pour faire entrer les objets longs dans les bennes).
- Maintenir le clic gauche en balayant attrape le premier objet visé (pas besoin de recliquer).
- Les colliders des sacs sont des boîtes légèrement plus petites que le visuel (aspect « mou ») ; ceux des pneus et roues sont des cylindres.
- Le déchet ultime n'a plus de « prix négatif » dans `data/materials.ts` : son coût d'enfouissement est `CONTAINERS.landfillCostPerKg` (0,08 €/kg), appliqué à tout ce qui est enfoui, métaux compris.
- Les bennes n'ont pas de capacité en v0.1 (le tas visuel plafonne au bord à 1 500 kg).
- Le coût de la décharge et l'impact environnemental seront appliqués au bilan du soir (étape 4) ; pour l'instant ils sont seulement comptés.
- Les sons sont dans `render/sfx.ts` (couche de présentation), sans nouveau dossier.
- Bennes déplaçables : ajouté à la feuille de route v0.2 (retour testeur).
- Vente : on garde la vente du soir au prix du jour (GDD v0.1). Les offres à minuteur et les contrats sont pour la v0.2.
- Une seule texture « procédurale » par matériau (canvas, pas d'asset externe) : entorse volontaire au « pas de textures » du GDD § 10, demandée par le testeur.
- « Terminer la journée » n'est possible qu'une fois toutes les livraisons du jour arrivées ; à 18 h, la fin est forcée et les camions restants livrent immédiatement.
- Si la décharge est pleine, les objets restent dans la fosse sans être comptés.
- Le camion est purement visuel (il traverse le joueur).
- Une fois la journée commencée, la partie n'est pas sauvegardée avant le soir : quitter en cours de journée fait reprendre au matin du même jour.
- Le déchet ultime a un prix de 0 dans le marché : il n'est jamais vendu.
- Le bundle fait ~4,9 Mo car `rapier3d-compat` embarque le WASM en base64 ; acceptable en v0.1.
