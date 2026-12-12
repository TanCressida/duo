// Textes des points d'entrée IA : une seule voix pour les trois univers. Tutoiement à l'impératif pour inviter, « je » pour l'action en cours, forme neutre pour un résultat.
export const AI_COPY = {
  today: { tease: "Dicter", aria: "Dicter une note, une course ou un trajet" },
  cuisine: { tease: "Qu'est-ce qu'on mange ?", aria: "Demander une idée de recette", cap: "Idées" },
  semaine: {
    tease: "Qui dépose, qui récupère ?", aria: "Dicter qui dépose et récupère",
    title: "La semaine de Guddu, en une phrase",
    sub: "Dis qui dépose et qui récupère, jour par jour. Chaque trajet trouve son parent.",
    placeholder: "Par exemple : je dépose Guddu lundi et jeudi, je le récupère mardi, l'autre prend le reste",
    busy: ["J'écoute ta semaine", "Je repère les jours", "Je répartis dépôts et retours", "Je vérifie qu'il ne manque rien"],
    review: "Voici la semaine de Guddu", ok: "Valider la semaine", back: "Modifier le texte",
    done: "Semaine répartie", fail: "Ça n'a pas marché cette fois. Les trajets sont restés comme avant.",
    missing: "À préciser",
  },
  carnet: {
    tease: "Dicte, je range tout", aria: "Dicter une note au carnet",
    title: "Dis-le, le carnet le classe",
    sub: "Sortie, rendez-vous, cotisation, mot de l'école : une phrase suffit. Titre, date, heure, type, responsable et montant se remplissent.",
    placeholder: "Par exemple : spectacle de Noël vendredi à 14 h 30, 5 euros de participation, je m'en occupe",
    busy: ["J'écoute ta note", "Je repère la date et l'heure", "Je classe l'élément", "Je remplis la fiche"],
    review: "Voici la fiche, relis-la", ok: "Ajouter au carnet", back: "Modifier le texte",
    done: "Ajouté au carnet", fail: "Ça n'a pas marché cette fois. Rien n'a été enregistré, réessaie ou remplis la fiche à la main.",
    missing: "À préciser",
  },
};
