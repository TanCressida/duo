// Illustrations originales, dessinées pour l'appli : formes simples, couleurs du thème.
const wrap = (inner, label) => `<svg class="art" viewBox="0 0 240 120" role="img" aria-label="${label}">${inner}</svg>`;

// Deux silhouettes sous un lever de soleil : l'accueil et les jours sans trajet.
export const artDawn = () => wrap(`
  <defs><linearGradient id="ad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".22"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>
  <rect width="240" height="120" rx="22" fill="url(#ad)"/>
  <circle cx="120" cy="84" r="34" fill="var(--accent)" opacity=".9"/>
  <circle cx="120" cy="84" r="50" fill="none" stroke="var(--accent)" stroke-opacity=".25"/>
  <circle cx="120" cy="84" r="66" fill="none" stroke="var(--accent)" stroke-opacity=".12"/>
  <path d="M0 96c40-10 70-6 120 0s80 8 120-2v26H0z" fill="var(--surface)"/>
  <g fill="var(--text)"><circle cx="96" cy="78" r="5"/><path d="M89 104c0-12 3-20 7-20s7 8 7 20z"/><circle cx="144" cy="80" r="5"/><path d="M137 104c0-11 3-19 7-19s7 8 7 19z"/><circle cx="120" cy="90" r="3.6"/><path d="M115 104c0-8 2-13 5-13s5 5 5 13z"/></g>`, "Deux adultes et un enfant face au soleil levant");

export const artFridge = () => wrap(`
  <rect width="240" height="120" rx="22" fill="var(--inset)"/>
  <rect x="88" y="14" width="64" height="94" rx="12" fill="var(--surface)" stroke="var(--text)" stroke-opacity=".75" stroke-width="2"/>
  <path d="M88 52h64" stroke="var(--text)" stroke-opacity=".75" stroke-width="2"/>
  <path d="M97 30v10M97 64v14" stroke="var(--text)" stroke-opacity=".75" stroke-width="2" stroke-linecap="round"/>
  <circle cx="52" cy="84" r="13" fill="var(--accent)" opacity=".85"/><path d="M52 71c0-6 4-9 8-9" stroke="var(--text)" stroke-width="2" fill="none" stroke-linecap="round"/>
  <ellipse cx="188" cy="90" rx="12" ry="16" fill="var(--accent)" opacity=".55"/><path d="M188 74c0-5-2-8-5-9" stroke="var(--text)" stroke-width="2" fill="none" stroke-linecap="round"/>
  <circle cx="204" cy="46" r="3" fill="var(--accent)"/><circle cx="36" cy="38" r="2.4" fill="var(--accent)"/>`, "Un frigo entouré de fruits");

export const artEvening = () => wrap(`
  <defs><linearGradient id="ae" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".28"/><stop offset="1" stop-color="var(--accent)" stop-opacity=".06"/></linearGradient></defs>
  <rect width="240" height="120" rx="22" fill="url(#ae)"/>
  <path d="M168 24a22 22 0 1 0 24 30 18 18 0 0 1-24-30z" fill="var(--accent)" opacity=".9"/>
  <g fill="var(--text)" opacity=".9"><circle cx="96" cy="58" r="6"/><path d="M87 100c0-18 4-30 9-30s9 12 9 30z"/><circle cx="124" cy="60" r="6"/><path d="M115 100c0-17 4-28 9-28s9 11 9 28z"/></g>
  <path d="M104 78c4 5 8 5 12 0" stroke="var(--accent)" stroke-width="2" fill="none" stroke-linecap="round"/>
  <circle cx="60" cy="30" r="2" fill="var(--accent)"/><circle cx="206" cy="86" r="2.6" fill="var(--accent)"/><circle cx="44" cy="84" r="1.6" fill="var(--accent)"/>
  <path d="M0 104h240v16H0z" fill="var(--surface)" opacity=".8"/>`, "Un couple sous la lune");

// Carnet vide : même robot et mêmes mouvements que la scène de chargement des recettes (aiLoading.js), aux couleurs de l'univers Carnet.
// Le robot veille sur un carnet ouvert, un crayon s'agite, des mots, de l'argent et des coches tombent dans les pages.
const CA = "var(--u-carnet, var(--accent))";
export const artNotes = () => `<svg class="ai-scene art-notes" viewBox="0 0 260 176" role="img" aria-label="Un petit robot qui note des mots, de l'argent et des rendez-vous dans un carnet">
  <ellipse cx="130" cy="150" rx="104" ry="16" style="fill:color-mix(in oklab, ${CA} 16%, transparent)"/>
  <g class="ai-falls">
    <g class="ai-f f1"><rect x="-8" y="-6" width="16" height="12" rx="2.4" fill="#fff" stroke="currentColor" stroke-opacity=".6" stroke-width="1.5"/><path d="M-8-6 0 1 8-6" fill="none" stroke="currentColor" stroke-opacity=".6" stroke-width="1.5" stroke-linejoin="round"/></g>
    <g class="ai-f f2"><circle r="6.5" style="fill:${CA}"/><circle r="3.4" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.4"/></g>
    <g class="ai-f f3"><rect x="-6" y="-8" width="12" height="16" rx="2.4" fill="#fff" stroke="currentColor" stroke-opacity=".6" stroke-width="1.5"/><path d="M-3-3h6M-3 1h6M-3 5h3" stroke="currentColor" stroke-opacity=".45" stroke-width="1.4" stroke-linecap="round"/></g>
    <g class="ai-f f4"><rect x="-7" y="-7" width="14" height="14" rx="4" style="fill:color-mix(in oklab, ${CA} 70%, #fff)"/><path d="M-3.4 0l2.4 2.6L3.6-2.4" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></g>
  </g>
  <g class="ai-bot">
    <path d="M130 62v-9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
    <rect x="94" y="62" width="72" height="54" rx="20" fill="var(--surface)" stroke="currentColor" stroke-width="2.6"/>
    <rect x="104" y="73" width="52" height="30" rx="12" style="fill:color-mix(in oklab, ${CA} 14%, var(--surface))"/>
    <g class="ai-eyes" fill="currentColor"><ellipse cx="119" cy="87" rx="4" ry="5"/><ellipse cx="141" cy="87" rx="4" ry="5"/></g>
    <path d="M122 97c5 4 11 4 16 0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
    <g class="ai-toque"><path d="M96 63c-2-15 13-25 34-25s36 10 34 25z" style="fill:${CA}" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/><circle cx="130" cy="37" r="3.6" fill="var(--surface)" stroke="currentColor" stroke-width="2.2"/><path d="M106 56h48" stroke="#fff" stroke-opacity=".45" stroke-width="2" stroke-linecap="round"/></g>
    <g class="ai-spark"><path d="M172 70l1.6 3.4 3.4 1.6-3.4 1.6L172 80l-1.6-3.4-3.4-1.6 3.4-1.6z" style="fill:${CA}"/></g>
  </g>
  <g class="ai-pot">
    <g class="ai-spoon"><path d="M172 112 153 135" stroke="currentColor" stroke-width="7" stroke-linecap="round"/><path d="M172 112 153 135" style="stroke:${CA}" stroke-width="3.4" stroke-linecap="round"/><path d="M151 138l-5 7 8-3z" fill="currentColor"/></g>
    <path d="M76 138v26q27-9 54 2 27-11 54-2v-26z" style="fill:${CA}" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M82 132q24-5 48 4v26q-24-9-48-4z" fill="var(--surface)" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M178 132q-24-5-48 4v26q24-9 48-4z" fill="var(--surface)" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M91 143q15-3 31 2M91 151q15-3 31 2" fill="none" stroke="currentColor" stroke-opacity=".3" stroke-width="2" stroke-linecap="round"/>
    <path d="M140 146l4.5 4.5 9-10" fill="none" style="stroke:${CA}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M141 156q13-3 25 0" fill="none" stroke="currentColor" stroke-opacity=".3" stroke-width="2" stroke-linecap="round"/>
  </g>
  <g class="ai-think"><circle class="t1" cx="176" cy="66" r="2.6"/><circle class="t2" cx="186" cy="56" r="3.8"/>
    <rect x="190" y="26" width="50" height="26" rx="13" fill="var(--surface)" stroke="currentColor" stroke-width="2.2"/><path d="M206 39l5.2 5.2 11-11" fill="none" style="stroke:${CA}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g>
</svg>`;

export const artWishes = () => wrap(`
  <defs><linearGradient id="aw" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".25"/><stop offset="1" stop-color="var(--accent)" stop-opacity=".05"/></linearGradient></defs>
  <rect width="240" height="120" rx="22" fill="url(#aw)"/>
  <path d="M120 98s-34-19-34-44a17 17 0 0 1 34-6 17 17 0 0 1 34 6c0 25-34 44-34 44z" fill="var(--accent)" opacity=".9"/>
  <path d="M40 40l4 8 8 4-8 4-4 8-4-8-8-4 8-4zM196 70l3 6 6 3-6 3-3 6-3-6-6-3 6-3z" fill="var(--accent)"/>`, "Un cœur et des étoiles");

// Panier de courses vide : panier, feuille et pomme.
export const artBasket = () => wrap(`
  <rect width="240" height="120" rx="22" fill="var(--inset)"/>
  <path d="M78 54h84l-9 46a8 8 0 0 1-8 6H95a8 8 0 0 1-8-6z" fill="var(--accent)" opacity=".85"/>
  <path d="M96 54c0-18 10-30 24-30s24 12 24 30" fill="none" stroke="var(--text)" stroke-opacity=".75" stroke-width="3" stroke-linecap="round"/>
  <path d="M100 66v28M120 66v28M140 66v28" stroke="var(--surface)" stroke-opacity=".7" stroke-width="2" stroke-linecap="round"/>
  <circle cx="188" cy="86" r="12" fill="var(--accent)" opacity=".5"/><path d="M188 74c0-5 2-8 6-9" stroke="var(--text)" stroke-width="2" fill="none" stroke-linecap="round"/>
  <path d="M40 78c8-14 20-14 26 0-10 4-20 4-26 0z" fill="var(--accent)" opacity=".4"/>
  <circle cx="206" cy="38" r="3" fill="var(--accent)"/><circle cx="34" cy="36" r="2.4" fill="var(--accent)"/>`, "Un panier de courses vide");

// Chemin de l'école : maison, chemin, école et soleil.
export const artSchool = () => wrap(`
  <defs><linearGradient id="as" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".2"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>
  <rect width="240" height="120" rx="22" fill="url(#as)"/>
  <circle cx="198" cy="28" r="12" fill="var(--accent)" opacity=".85"/>
  <path d="M0 98c50-8 100-4 140-2s70 2 100-4v28H0z" fill="var(--surface)"/>
  <path d="M40 104c30-10 60-8 90-14s50-4 74-2" fill="none" stroke="var(--accent)" stroke-opacity=".5" stroke-width="3" stroke-dasharray="2 7" stroke-linecap="round"/>
  <path d="M24 86V62l18-14 18 14v24z" fill="var(--accent)" opacity=".8"/><rect x="36" y="70" width="12" height="16" rx="2" fill="var(--surface)"/>
  <path d="M168 88V56h40v32z" fill="var(--accent)" opacity=".55"/><path d="M164 56l24-16 24 16z" fill="var(--accent)" opacity=".9"/>
  <rect x="182" y="68" width="12" height="20" rx="2" fill="var(--surface)"/><path d="M188 40v-10l8 3-8 3" fill="var(--text)" opacity=".8"/>
  <g fill="var(--text)"><circle cx="100" cy="82" r="4"/><path d="M95 98c0-10 2-15 5-15s5 5 5 15z"/><circle cx="116" cy="86" r="3.2"/><path d="M112 98c0-8 2-12 4-12s4 4 4 12z"/></g>`, "Un chemin entre la maison et l'école");

// Table dressée pour deux, vue de dessus : le bandeau de la cuisine.
export const artTable = () => wrap(`
  <rect width="240" height="120" rx="22" fill="var(--inset)"/>
  <circle cx="86" cy="62" r="34" fill="var(--surface)" stroke="var(--text)" stroke-opacity=".6" stroke-width="2"/><circle cx="86" cy="62" r="20" fill="var(--accent)" opacity=".35"/>
  <circle cx="160" cy="62" r="34" fill="var(--surface)" stroke="var(--text)" stroke-opacity=".6" stroke-width="2"/><circle cx="160" cy="62" r="20" fill="var(--accent)" opacity=".35"/>
  <path d="M38 36v52M32 36v14a6 6 0 0 0 12 0V36" stroke="var(--text)" stroke-opacity=".7" stroke-width="2" fill="none" stroke-linecap="round"/>
  <path d="M206 36c-7 8-7 22 0 28v24" stroke="var(--text)" stroke-opacity=".7" stroke-width="2" fill="none" stroke-linecap="round"/>
  <path d="M112 30c8 4 14 10 14 22" stroke="var(--accent)" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M122 98c-2-10 4-16 10-18-1 8-4 14-10 18z" fill="var(--accent)" opacity=".7"/>`, "Une table dressée pour deux");
