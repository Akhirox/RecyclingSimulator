import type { CategoryId } from '../data/economy';
import type { PersonaId } from '../data/reception';
import type { ExcuseId } from '../data/weighing';
import type { GateResult } from '../systems/reception';

const n = (v: number) => v.toLocaleString('fr-FR');

/** What the clients say at the entrance, and the reception card (GDD § 4.6). First names suit everybody. Part of `fr`. */
export const frClients = {
  clients: {
    first: ['Camille', 'Dominique', 'Claude', 'Sacha', 'Alix', 'Morgan', 'Charlie', 'Maxime', 'Lou', 'Andréa', 'Noa', 'Eden', 'Ange', 'Sam', 'Alex', 'Swann', 'Gwenn', 'Yaël'],
    last: ['Morel', 'Lefèvre', 'Garnier', 'Rousseau', 'Benali', 'Fontaine', 'Mercier', 'Da Silva', 'Chevalier', 'Nguyen', 'Perrin', 'Blanchard', 'Diallo', 'Carpentier', 'Marchand', 'Kowalski', 'Bonnet', 'Texier', 'Haddad', 'Vidal', 'Lemoine'],
    personas: { chatty: 'Bavard', rushed: 'Pressé', grumpy: 'Grognon', regular: 'Habitué', shy: 'Timide', craftsman: 'Artisan' } as Record<PersonaId, string>,
    hello: {
      chatty: [
        'Ah, bonjour ! Quelle journée, hein ? Vous savez que j\'ai failli me perdre ?',
        'Bonjour bonjour ! C\'est joli chez vous, depuis la dernière fois !',
        'Hé, salut ! Alors, ça trie bien ? Moi, j\'ai vidé tout le garage.',
        'Bonjour ! Mon voisin m\'a dit que vous étiez les meilleurs du canton.',
      ],
      rushed: [
        'Bonjour, vite, je suis en double file dans ma tête.',
        'Bonjour ! J\'ai un rendez-vous dans dix minutes, on y va ?',
        'Salut, je pose et je file !',
        'Oui bonjour, c\'est pour décharger, et si possible hier.',
      ],
      grumpy: [
        'Mouais. Bonjour. C\'est ouvert, au moins ?',
        'Encore une barrière… Bon. Bonjour.',
        'J\'espère que vos tarifs n\'ont pas encore augmenté.',
        'Pff, la route est pleine de trous, je vous le dis.',
      ],
      regular: [
        'Salut ! C\'est encore moi.',
        'Bonjour, comme d\'habitude !',
        'Toujours fidèle au poste ? Moi aussi.',
        'Me revoilà ! Le grenier n\'en finit pas.',
      ],
      shy: [
        'Euh… bonjour. C\'est bien ici, pour les déchets ?',
        'Bonjour… Je ne voudrais pas déranger.',
        'Pardon, c\'est ma première fois. Je fais comment ?',
        'Bonjour. J\'ai trié un peu, enfin… j\'ai essayé.',
      ],
      craftsman: [
        'Bonjour chef ! Fin de chantier.',
        'Salut ! On démonte une baraque à deux rues d\'ici.',
        'Bonjour. Le client voulait tout refaire, alors voilà.',
        'Salut l\'équipe ! J\'ai la benne qui déborde.',
      ],
    } as Record<PersonaId, string[]>,
    bring: {
      toutVenant: ['J\'ai un peu de tout, là-dedans.', 'C\'est du vrac : des sacs, des cartons, des bricoles.', 'Ne me demandez pas ce que c\'est, il y a de tout.'],
      encombrants: ['Que du gros : des meubles, des pneus…', 'Des encombrants. Le canapé a gagné la dernière bataille.', 'Il y a une vieille chaise de jardin que je ne veux plus revoir.'],
      ferraille: ['De la ferraille, et de la belle.', 'C\'est surtout du métal. Ça brille par endroits.', 'Des tôles, des bidons, un vieux radiateur…'],
      demolition: ['Des gravats, des poutrelles, du bois.', 'C\'est ce qu\'il reste d\'une cloison. De plusieurs, même.', 'De la démolition. Attention, ça pèse.'],
      cables: ['Des câbles et des tuyaux, tout emmêlés.', 'De l\'électrique : il y a du cuivre à récupérer.', 'Trois kilomètres de câbles, au moins à vue de nez.'],
    } as Record<CategoryId, string[]>,
    container: ['Je vous pose la benne et je repasse la prendre vide ?', 'Une benne à déposer. Je reviens la chercher tout à l\'heure.'],
    excuses: {
      rain: ['Ah, l\'écart ? La bâche a pris l\'eau, avec cette pluie.', 'C\'est l\'eau ! Il pleut des cordes, tout est trempé.'],
      people: ['Le poids ? On est venus à plusieurs, forcément.', 'C\'est qu\'on n\'est pas seuls, dans la voiture.'],
      tools: ['Ça, c\'est mon outillage. Il ne descend jamais.', 'Vous pesez mes outils avec, c\'est normal.'],
      scale: ['Votre balance est déréglée, c\'est évident.', 'Impossible. J\'ai pesé chez moi. Votre machine se trompe.'],
    } as Record<ExcuseId, string[]>,
    /** The one question the player can ask: what they say, then the answer, honest or not. */
    questions: {
      rain: { ask: 'Il a plu, sur votre route ?', honest: 'Regardez le ciel ! Tenez, ça goutte encore de la bâche.', cheat: 'Euh… oui. Enfin, ailleurs. Un tout petit nuage. Très localisé.' },
      people: { ask: 'Vous êtes combien, à bord ?', honest: 'Deux ! Dis bonjour, toi, ne fais pas ta statue.', cheat: 'On est… Il est descendu au feu rouge. Oui, voilà, au feu rouge.' },
      tools: { ask: 'Quels outils, exactement ?', honest: 'Perceuse, niveau, deux caisses de clés. C\'est mon camion de travail.', cheat: 'Des… gros. Des très gros outils. Vous ne connaissez pas.' },
      scale: { ask: 'Elle a été contrôlée ce matin. Une autre idée ?', honest: 'Ah bon ? Alors je ne comprends pas.', cheat: 'Ce matin ? Ah. Alors c\'est… l\'altitude ?' },
    } as Record<ExcuseId, { ask: string; honest: string; cheat: string }>,
    bye: {
      chatty: ['Merci ! Vous êtes un chou.', 'Super ! Je vous raconterai la suite la prochaine fois.'],
      rushed: ['Parfait, je fonce !', 'Merci, merci, merci !'],
      grumpy: ['Pas trop tôt.', 'Bon. Merci quand même.'],
      regular: ['Merci, à la prochaine !', 'Vous êtes au top, comme toujours.'],
      shy: ['Oh, merci beaucoup !', 'D\'accord… merci. Je recule doucement.'],
      craftsman: ['Impeccable, chef !', 'Merci, je décharge et je repars au boulot.'],
    } as Record<PersonaId, string[]>,
    caught: ['Bon, bon… Vous avez l\'œil. Je paie.', 'Ça se voyait tant que ça ?', 'D\'accord, j\'ai peut-être oublié deux ou trois sacs.'],
    angry: ['C\'est scandaleux ! Je paie, mais je m\'en souviendrai.', 'Je disais la vérité ! On en reparlera.'],
    trusted: ['Merci de me croire. Tenez, pour le café !', 'Ça fait plaisir, la confiance. C\'est pour vous.'],
    fooled: ['Hé hé… Euh, merci ! Bonne journée !', 'Vraiment ? Je veux dire : oui, merci !'],
    refused: ['Comment ça, non ? Eh bien, j\'irai ailleurs.', 'J\'ai fait toute cette route pour rien ?'],
    refusedCheat: ['Hum. Oui. Bon. Je n\'ai rien dit.', 'Ça va, ça va, je m\'en vais…'],
    refusedFull: ['Ah oui, c\'est plein, en effet. Je repasserai.', 'Je comprends, vous débordez. Bon courage !'],
    selfIn: ['Il y a quelqu\'un ? Bon, j\'y vais, hein !', 'Tant pis, j\'entre !'],
    hold: 'Pas de souci, j\'attends qu\'une place se libère.',
  },

  reception: {
    prompt: (who: string) => `E : parler à ${who}`,
    promptHeld: (who: string) => `E : revoir ${who}`,
    waiting: 'Un client attend à l\'entrée',
    waitingOdd: 'Entrée : le poids ne colle pas',
    atGate: 'à l\'accueil',
    held: 'Attend qu\'un quai se libère',
    call: 'I : répondre',
    go: 'Allez le voir à la barrière',
    declared: 'Déclaré',
    weighed: 'Sur la balance',
    gap: 'Écart',
    fee: 'Entrée',
    feeLater: 'À la reprise',
    dock: (i: number) => `Quai ${i}`,
    dockOne: 'Quai',
    pads: 'Bennes',
    padsFree: (free: number) => (free > 0 ? `${free} place${free > 1 ? 's' : ''}` : 'complet'),
    patience: { happy: 'De bonne humeur', calm: 'Attend', cross: 'S\'impatiente' },
    answers: {
      accept: 'Laisser décharger',
      acceptOdd: 'Laisser passer',
      bill: (eur: string) => `Facturer l'écart, ${eur}`,
      refuse: 'Refuser',
      refuseHeld: 'Renvoyer, c\'est plein',
      ask: 'Poser une question',
      wait: 'Faire patienter',
    },
    you: 'Vous',
    intercom: 'Interphone',
    results: {
      welcome: () => '',
      waved: () => '',
      tip: (eur) => `Accueil rapide : pourboire de ${eur}`,
      billedCheat: (eur) => `Bien vu : il y avait des déchets cachés. +${eur}`,
      billedHonest: (eur) => `C'était la vérité… +${eur}, mais le client est furieux`,
      trustedHonest: (eur) => `Client honnête, il laisse un pourboire. +${eur}`,
      fooled: () => 'Vous vous êtes fait avoir : le chargement est plus gros qu\'annoncé',
      refused: () => 'Client refusé : il ira ailleurs',
      refusedCheat: () => 'Bien vu : ce client trichait sur son poids',
      refusedFull: () => 'Quais pleins : le client repassera, sans rancune',
      selfIn: () => 'Personne à l\'accueil : le client est entré tout seul',
    } as Record<GateResult['kind'], (eur: string) => string>,
    refund: (eur: string) => `Supplément rendu : ${eur}`,
    byAgent: (text: string) => `Accueil : ${text}`,
    /** The weight displays by the bridge, and the intercom's plate. */
    bridge: { declared: (kg: number) => `DÉCLARÉ ${n(kg)} kg`, weighed: (kg: number) => `PESÉ ${n(kg)} kg`, plate: 'SONNEZ', booth: 'ACCUEIL' },
  },
};
