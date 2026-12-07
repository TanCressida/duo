# Tandem

Appli web privée (PWA iPhone) pour organiser les trajets de l'école à deux : qui dépose, qui récupère, le carnet de liaison, les repas et les courses.

- Interface : HTML, CSS et JavaScript sans framework, construits avec esbuild dans `docs/` et publiés par GitHub Pages.
- Données, comptes et temps réel : Supabase (région Paris), avec sécurité au niveau des lignes. Aucune donnée personnelle n'est stockée dans ce dépôt.
- Notifications : Web Push (iOS 16.4 et plus, appli ajoutée à l'écran d'accueil), envoyées par les fonctions `supabase/functions/notify`.

## Développer

```bash
npm install
node build.mjs          # construit docs/
python3 -m http.server 8080 -d docs
# puis ouvrir http://localhost:8080/?demo pour le mode démonstration (données fictives, sans réseau)
```

## Calendrier scolaire

Vacances de la zone C et jours fériés dans `src/calendar.js` (à compléter chaque année pour l'année suivante).
