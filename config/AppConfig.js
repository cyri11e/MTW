// ============================================================================
// HELPERS RESPONSIVES (Pourcentages 0 -> 100 de la fenêtre, arrondis au pixel)
// ============================================================================
const rx = (pct) => Math.round(width * (pct / 100));                   // Pourcentage de la largeur du canvas (width)
const ry = (pct) => Math.round(height * (pct / 100));                  // Pourcentage de la hauteur du canvas (height)
const rf = (pct) => Math.max(9, Math.round(Math.min(width, height) * (pct / 100))); // Taille de police fluide

// Conversion réservée à l'affichage : le moteur utilise toujours b et #.
const formatMusicNotation = (value) => value
  .replace(/(Do|Ré|Re|Mi|Fa|Sol|La|Si|[A-G])(bb|b)/g, (_, note, accidental) => note + (accidental === 'bb' ? '𝄫' : '♭'))
  .replace(/##|#/g, accidental => accidental === '##' ? '𝄪' : '♯')
  .replace(/bb(?=\d)|b(?=\d)/g, accidental => accidental === 'bb' ? '𝄫' : '♭')
  .replace(/(^|[^a-zA-ZÀ-ÿ])(bb|b)(?=[IViv])/g, (_, prefix, accidental) => prefix + (accidental === 'bb' ? '𝄫' : '♭'))
  .replace(/(\d)(bb|b)(?![a-zA-Z0-9])/g, (_, count, accidental) => count + (accidental === 'bb' ? '𝄫' : '♭'));

const romanTextSize = (roman, fontPct) => rf(fontPct) * (Array.from(roman).length > 4 ? 0.75 : 1);

// Dessine un chiffre romain avec sa propre police, directement sur le contexte 2D (couleur et taille courantes de p5)
function drawRomanText(str, x, y) {
  const ctx = drawingContext;
  ctx.save();
  ctx.font = `bold ${textSize()}px ${AppRomanFontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
  ctx.restore();
}

function drawPadlock(cx, cy, isLocked, s, activeColor = MWLockActiveInk) {
  push();
  const col = isLocked ? activeColor : MWLockIdleInk;
  noFill();
  stroke(col);
  strokeWeight(1.5 * s);
  const shackleY = isLocked ? cy - 2 * s : cy - 4 * s;
  arc(cx, shackleY, 6 * s, 6 * s, PI, TWO_PI);
  if (isLocked) {
    fill(col);
    noStroke();
  } else {
    noFill();
    stroke(col);
    strokeWeight(1.3 * s);
  }
  rectMode(CENTER);
  rect(cx, cy + 1.5 * s, 8 * s, 6.5 * s);
  pop();
}

// ============================================================================
// APP — RÉGLAGES GLOBAUX & PALETTE PARTAGÉE
// ============================================================================
const AppDefaultLatin    = false;         // Notation par défaut : false = Lettres (C D E), true = Latin (Do Ré Mi)
const AppDebugFonts      = true;          // Logs console du chargement des polices
const AppRomanFontFamily = '"Helvetica Neue", sans-serif';  // Chiffres romains (degrés)
const AppFontFamily      = '"Helvetica Neue", sans-serif';  // Police globale sans-serif
const AppMinW            = 900;           // Seuil de largeur du mode compact (px)
const AppCompactMinW     = 320;           // Largeur minimale en mode compact (px)
const AppCompactColumnMinW = 32;          // Espace minimal à droite de la roue (px)
const AppMinH            = 600;           // Hauteur minimale du canvas en pixels
const AppCompactRatio    = 1.35;          // Rapport largeur/hauteur sous lequel activer le mode compact
const appIsCompact       = () => width < AppMinW || width / height < AppCompactRatio;
const appReferenceWidth  = () => Math.max(AppMinW, Math.ceil(height * AppCompactRatio));
const wheelRx            = pct => Math.round(Math.max(width, AppMinW) * pct / 100);
const wheelRf            = pct => Math.max(9, Math.round(Math.min(Math.max(width, AppMinW), height) * pct / 100));

function referenceRightColumnWidth(focus) {
  const referenceWidth = appReferenceWidth();
  if (!focus) return Math.round(referenceWidth * PGW / 100);
  const radius = Math.min(ry(MWFocusRadius), Math.round(referenceWidth * MWFocusMaxRadiusW / 100));
  return Math.round(referenceWidth * DGW / 100) - 2 * radius
    - Math.round(referenceWidth * MWFocusColumnGap / 100);
}

function compactSlotWidths(totalWidth, gap, narrowSlots, narrowWidth, targetWidth) {
  const available = Math.max(0, totalWidth - gap * (narrowSlots.length - 1));
  const narrowCount = narrowSlots.filter(Boolean).length;
  const wideCount = narrowSlots.length - narrowCount;
  const equalWidth = available / narrowSlots.length;
  if (!wideCount || !narrowCount || equalWidth >= targetWidth) {
    return narrowSlots.map(() => equalWidth);
  }
  const small = Math.max(Math.min(narrowWidth, equalWidth), (available - targetWidth * wideCount) / narrowCount);
  const large = (available - small * narrowCount) / wideCount;
  return narrowSlots.map(narrow => narrow ? small : large);
}

function fitTextToWidth(label, availableWidth) {
  const measured = textWidth(label);
  if (measured > 0) textSize(Math.min(textSize(), textSize() * Math.max(0, availableWidth) / measured));
}

let   AppCanvasBg        = '#ff00ff';     // Couleur de fond générale de l'écran (modifiable dans les paramètres)
const AppBgChoices = [
  { value: '#ff00ff', label: 'Violet incrustation', key: true },
  { value: '#00b140', label: 'Vert green screen', key: true },
  { value: '#0047bb', label: 'Bleu incrustation', key: true },
  { value: '#000000', label: 'Noir' },
  { value: '#1e293b', label: 'Ardoise' },
  { value: '#0f172a', label: 'Bleu nuit' },
  { value: '#3b0764', label: 'Prune' },
  { value: '#14532d', label: 'Vert forêt' },
  { value: '#7f1d1d', label: 'Bordeaux' },
  { value: '#78350f', label: 'Brun' },
  { value: '#ffffff', label: 'Blanc' },
  { value: '#6b7280', label: 'Gris' },
  { value: '#d1d5db', label: 'Gris clair' },
  { value: '#1e3a8a', label: 'Bleu roi' },
  { value: '#0e7490', label: 'Turquoise' },
  { value: '#0f766e', label: 'Sarcelle' },
  { value: '#4d7c0f', label: 'Olive' },
  { value: '#ca8a04', label: 'Moutarde' },
  { value: '#ea580c', label: 'Orange' },
  { value: '#be185d', label: 'Framboise' },
  { value: '#a78bfa', label: 'Lavande' },
];
const AppPanelBg         = '#1e2430';     // Couleur de fond des panneaux et conteneurs
const AppPanelBorder     = '#323c50';     // Couleur de bordure des panneaux
const AppPanelRadius     = 1.2;           // Rayon d'arrondi des panneaux (% de height)

const AppTextPrimary     = '#ffffff';     // Couleur du texte principal (blanc pur)
const AppTextSecondary   = '#cbd5e1';     // Couleur du texte secondaire (gris clair)
const AppTextMuted       = '#64748b';     // Couleur des textes discrets ou désactivés

const AppAccentBlue      = '#2563eb';     // Couleur d'accentuation principale
const AppAccentCyan      = '#38bdf8';     // Couleur d'accentuation secondaire
const AppAccentGold      = '#fbbf24';     // Couleur dorée
const AppAccentGreen     = '#16a34a';     // Couleur verte
const AppAccentOrange    = '#ea580c';     // Couleur orange (emprunts)
const AppAccentRed       = '#ef4444';     // Couleur rouge (tonique)

// ============================================================================
// DG — GRILLE DES 12 DEGRÉS (En haut, pleine largeur)
// ============================================================================
const DGX                = 2.2;           // Position X (% width)
const DGY                = 2.2;           // Position Y (% height) — tout en haut !
const DGW                = 95.6;          // Largeur totale (% width)
const DGH                = 16.5;          // Hauteur totale (% height)

const DGOrderDefault     = 'fifths';      // 'fifths' | 'chromatic'
const DGSeventhsDefault  = false;         // false = triades, true = accords de 7e

const DGHeaderH          = 3.6;           // Hauteur barre titre/boutons
const DGOrderBtnW        = 11.5;          // Largeur bouton Quintes / Chromatique
const DGHarmonyBtnW      = 12.5;          // Largeur bouton Triades / Accords 7e
const DGBtnFont          = 2;          // Police boutons grille

const DGTileGap          = 0.55;          // Espacement entre les 12 tuiles
const DGTileRadius       = 0.9;           // Arrondi des tuiles
const DGZoomFactor       = 1.5;             // Facteur de zoom de la tuile active (1 = taille normale)
const DGTileMajorBg      = '#26334d';     // Fond tuile majeure
const DGTileMinorBg      = '#1e293b';     // Fond tuile mineure
const DGTileEmptyBg      = '#12161d';     // Fond emplacement vide
const DGTilePlayingBg    = '#16a34a';     // Fond tuile en lecture
const DGTileBorrowBg     = '#ea580c';     // Fond tuile emprunt
const DGTileBorder       = '#334155';     // Bordure standard
const DGTileRootBorder   = '#60a5fa';     // Bordure tonique I

const DGRomanFont        = 5;           // Police chiffre romain
const DGRomanMajorInk    = '#fbbf24';     // Couleur chiffre romain majeur
const DGRomanMinorInk    = '#93c5fd';     // Couleur chiffre romain mineur
const DGChordFont        = 3;          // Police nom d'accord
const DGChordInk         = '#e2e8f0';     // Couleur nom d'accord
const DGHintFont         = 1.65;          // Police indice case vide
const DGHintInk          = '#4b5563';     // Couleur indice case vide
const DGCompactHintPad   = 8;             // Marge horizontale autour de l'indice compact (px)

// ============================================================================
// MW — ROUE MODALE / COF (Milieu gauche)
// ============================================================================
const MWCenterX          = 16.8;          // Centre X de la roue (% width)
const MWCenterY          = 40.5;          // Centre Y de la roue (% height)
const MWRadius           = 19;            // Rayon extérieur (% height)
const MWFontReferenceRadius = 17.5;       // Rayon de référence pour les tailles de police (% height)

const MWMidRatio         = 64;            // Rayon anneau modes (% rayon ext)
const MWInnerRatio       = 38;            // Rayon moyeu central (% rayon ext)

const MWScaleTileBg      = '#1e3a5f';     // Fond notes de la gamme
const MWOutTileBg        = '#11161f';     // Fond notes hors gamme
const MWPlayingDiatBg    = '#16a34a';     // Fond accord diatonique joué
const MWPlayingBorrowBg  = '#ea580c';     // Fond accord emprunt joué
const MWModeActiveBg     = '#2563eb';     // Fond mode actif
const MWModeIdleBg       = '#182438';     // Fond modes relatifs
const MWHubBg            = '#141821';     // Fond moyeu central

const MWNoteFont         = 3.5;          // Police notes extérieures
const MWNoteEnharmFont   = 1.6;           // Police enharmonies
const MWDegreeFont       = 1.45;          // Police degrés sur le bord
const MWModeFont         = 1.1;          // Police modes intérieurs
const MWHubTitleFont     = 1.7;           // Police tonique + gamme au centre
const MWHubSubFont       = 1.5;           // Police mode au centre

const MWRelativeArcInk   = '#fbbf24';     // Couleur arc relatif majeur/mineur
const MWLockActiveInk    = '#fbbf24';     // Couleur cadenas verrouillé
const MWLockIdleInk      = '#64748b';     // Couleur cadenas ouvert
const MWFamilyBtnH       = 3.6;           // Hauteur boutons familles dans les coins
const MWFamilyBtnMargin  = 0.6;           // Espace entre les boutons et le cercle (% largeur)
const MWFamilyFont       = 1.45;          // Police boutons familles
const MWHintOffset       = 1.2;           // Distance de l'aide sous la roue (% hauteur)
const MWFocusRadius      = 29;            // Rayon de la roue agrandie (% height) : du haut de l'écran au haut du piano
const MWFocusMaxRadiusW  = 20;            // Rayon max de la roue agrandie (% width)
const MWFocusColumnGap   = 1.5;           // Espace entre la roue agrandie et les 3 zones de droite (% width)
const MWNormalColumnGap  = 1.5;           // Espace minimal à droite de la roue normale (% width)
// ============================================================================
// PG — SÉQUENCEUR DE PROGRESSION (Milieu droite - Haut)
// ============================================================================
const PGX                = 33.5;          // Position X (% width)
const PGY                = 21.5;          // Position Y (% height)
const PGW                = 64.3;          // Largeur totale (% width)
const PGH                = 17.5;          // Hauteur totale (% height)

const PGDefaultBpm       = 100;           // Tempo par défaut
const PGMinBpm           = 40;            // Tempo min
const PGMaxBpm           = 240;           // Tempo max
const PGBpmStep          = 2;             // Pas des raccourcis clavier +/- BPM
const PGBpmClickSteps    = [1, 5, 10];    // Pas des boutons BPM, du centre vers l'extérieur
const PGBeatsPerMeasure  = 4;             // 4 temps par mesure
const PGCountInBeats     = 4;             // Temps du compte à rebours
const PGStaccatoFraction = 0.25;          // Durée staccato, en fraction de temps
const PGArpeggioSpacingMs = 20;           // Écart maximal entre notes arpégées
const PGRetriggerGapMs   = 10;           // Séparation entre deux attaques d'une même note
const PGStaticLayerMaxAgeMs = 150;       // Pendant la lecture, rafraîchissement maximal de la grille et de la roue mises en cache
const PGNoteVelocity     = 100;           // Vélocité des accords non accentués
const PGAccentVelocity   = 127;           // Vélocité des accords accentués
const PGRhythmStates     = ['hit', 'staccato', 'rest', 'hold'];
const PGNoteStates       = ['hit', 'staccato', 'hold', 'rest'];
const PGNoteTimingTicks  = [0, 2, 3, 4, 6]; // Sixièmes de case : 0, 1/3, 1/2, 2/3, 1
const PGRhythmSymbols    = { hit: '■', staccato: '•', rest: 'X', hold: '○' };
const PGRhythmLabels     = { hit: 'frappé', staccato: 'staccato', rest: 'silence', hold: 'tenu' };
const PGDefaultRhythm    = ['hit', 'hold', 'hold', 'hold'];
const PGAccentPresets    = {
  first: [0], all: [0, 2, 4, 6], tresillo: [0, 3, 6],
  backbeat: [2, 6], offbeat: [1, 3, 5, 7], charleston: [0, 3],
  habanera: [0, 3, 4, 6], bossa: [0, 3, 5], funk: [0, 2, 3, 5, 7],
  anticipation: [0, 3, 6, 7]
};
const PGNoteDegrees      = [1, 3, 5, 7];
const PGDrumNotes        = { kick: 36, snare: 38, closed: 42, open: 46 }; // General MIDI, canal 10
const PGDrumPresets      = {
  popRock:   { kick: [1, 5],       snare: [3, 7], hihat: [1, 2, 3, 4, 5, 6, 7, 8] },
  house:     { kick: [1, 3, 5, 7], snare: [3, 7], hihat: [2, 4, 6, 8] },
  dembow:    { kick: [1, 3, 5, 7], snare: [4, 7], hihat: [1, 3, 5, 7] },
  boomBap:   { kick: [1, 4, 6],    snare: [3, 7], hihat: [1, 2, 3, 4, 5, 6, 7, 8] },
  reggae:    { kick: [5],          snare: [5],    hihat: [1, 2, 3, 4, 5, 6, 7, 8] },
  breakbeat: { kick: [1, 6],       snare: [3, 7], hihat: [1, 2, 3, 4, 5, 6, 7, 8] }
};
const PGDrumVelocity     = 100;
const PGDrumNoteMs       = 60;
const PGMaxBottom        = 59;            // Bas du séquenceur agrandi (% height)
const PGMaxFontScale     = 2.2;           // Facteur de taille des textes des tuiles en mode agrandi
const PGBeatLevels       = [1, 2, 4, 8, 16]; // Durées d'une tuile en temps (÷4 … ×4)
const PGBeatBtnW         = 2.4;           // Largeur des boutons ÷ / × (échelle rf)
const PGBeatBtnH         = 2.4;           // Hauteur des boutons ÷ / × (échelle rf)
const PGBeatBtnFont      = 1.15;          // Police des boutons ÷ / ×
const PGRepeatFont       = 2.0;           // Police du décompte de répétitions (×4, ×3, ×2)
const PGBeatBtnInk       = 'rgba(255,255,255,0.55)'; // Encre des boutons ÷ / ×
const PGMinSlots         = 4;             // Nombre minimal de tuiles
const PGMaxSlots         = 16;            // Nombre maximal de tuiles
const PGVisibleSlots     = 8;             // Tuiles visibles avant défilement horizontal

const PGHeaderH          = 3.6;           // Hauteur barre Play/BPM/Capture
const PGPlayBtnW         = 3.6;           // Largeur de chaque bouton de lecture
const PGSectionFont      = 2.3;           // Police des noms de sections
const PGSectionControlFont = 1.25;        // Police des boutons de section
const PGSectionVisible   = 3;             // Nombre de sections visibles simultanément
const PGSectionDeleteScale = 0.5;         // Largeur relative du bouton de suppression
const PGSectionRepeatMax = 4;             // Nombre maximal de passages d'une section
const PGSectionDragScrollMs = 350;         // Défilement des sections pendant une copie (ms)
const PGSectionScrollW   = 1.15;          // Largeur des boutons de défilement (% largeur)
const PGSectionScrollGap = 0.15;          // Espace entre défilement et sections (% largeur)
const PGBpmBoxPadding    = 0.8;           // Marge totale du bloc BPM (fraction de la taille de police)
const PGCaptureBtnW      = 12.8;          // Largeur bouton Capture
const PGCaptureTextInset = 0.4;           // Marge gauche du texte du bouton (% largeur)
const PGSustainDotSize   = 0.9;           // Diamètre du témoin de capture pédale (% hauteur)
const PGSustainDotInset  = 0.8;           // Distance du témoin au bord droit (% largeur)
const PGSustainDotGap    = 0.25;          // Espace entre texte et témoin (% largeur)
const PGClearBtnW        = 5.8;           // Largeur bouton Vider
const PGIconBtnW         = 2.8;           // Largeur boutons Charger / Enregistrer
const PGIconInk          = '#e2e8f0';     // Couleur des icônes Charger / Enregistrer
const PGTitleFont        = 3;             // Police du titre de la séquence
const PGTitleInk         = '#e2e8f0';     // Couleur du titre de la séquence
const PGHeaderFont       = 1.6;           // Police contrôles
const PGDragThreshold    = 5;             // Distance minimale de glissement (px)

const PGSlotGap          = 0.55;          // Espacement entre tuiles
const PGSlotRadius       = 0.9;           // Arrondi des tuiles
const PGCompactSlotPad   = 8;             // Marge horizontale autour du numéro compact (px)
const PGSlotPlayingBg    = '#15803d';     // Fond tuile en lecture
const PGSlotBorrowBg     = '#ea580c';     // Fond tuile emprunt
const PGSlotEmptyBg      = '#11161f';     // Fond emplacement vide

const PGRomanFont        = 3;           // Police chiffre romain
const PGChordFont        = 3;           // Police nom accord

const PGBallInk          = '#fef08a';     // Couleur balle karaoké
const PGBallRadius       = 1.1;           // Diamètre balle karaoké
const PGBallBounceH      = 5.2;           // Hauteur rebond balle
const PGPlotActiveInk    = '#fbbf24';     // Couleur plot temps actif
const PGProgressBarH     = 0.6;           // Épaisseur barre progression globale
const PGProgressBarInk   = '#38bdf8';     // Couleur barre progression globale

// ============================================================================
// HM — MONITEUR INFOS / NOTES (Milieu droite - Sous Progression)
// ============================================================================
const HMX                = 33.5;          // Position X (% width)
const HMY                = 42.5;          // Position Y (% height)
const HMW                = 64.3;          // Largeur totale (% width)
const HMH                = 18.0;          // Hauteur totale (% height)

const HMPanelRadius      = 1.2;           // Arrondi panneau
const HMNotesFont        = 2.85;          // Police liste notes jouées
const HMChordFont        = 5.0;           // Police accord/intervalle
const HMFunctionFont     = 3;          // Police fonction harmonique
const MWMaxInfoY         = 1.5;           // Haut des infos en mode séquenceur max (% hauteur)
const HMCompactY         = 40.5;          // Haut des informations en mode compact (% hauteur)

const HMDiatonicInk      = '#4ade80';     // Couleur accord diatonique
const HMBorrowInk        = '#fb923c';     // Couleur accord emprunt
const HMIntervalInk      = '#38bdf8';     // Couleur intervalle

// ============================================================================
// PN — PIANO MIDI (Tout le bas, pleine largeur + sélecteur d'octaves)
// ============================================================================
const PNX                = 2.2;           // Position X (% width) — pleine largeur !
const PNY                = 67.5;          // Position Y (% height)
const PNW                = 95.6;          // Largeur totale (% width)
const PNH                = 30.0;          // Hauteur totale (% height)
const PNMaxY             = 30.0;          // Haut de l'instrument agrandi (% height)

const PNStartMidi        = 36;            // Note MIDI de départ (36 = C2)
const PNMidiMasterVolume = 102;           // Volume général MIDI par défaut (0 à 127, 102 = 80 %)
const PNOctaves          = 4;             // Nombre d'octaves par défaut (4 octaves sur pleine largeur)
const PNMinOctaves       = 2;             // Minimum d'octaves affichables
const PNMaxOctaves       = 8;             // Maximum nominal (limité à 88 touches)
const PNPianoMidiMin     = 21;            // Première touche du piano : La0
const PNPianoMidiMax     = 108;           // Dernière touche du piano : Do8
const PNMaxKeys          = PNPianoMidiMax - PNPianoMidiMin + 1;
const PNScrollButtonW    = 1.5;           // Largeur des flèches d'octave (% largeur)
const PNScrollButtonH    = 3;             // Hauteur de la zone cliquable (% hauteur)
const PNScrollHitMin     = 20;            // Taille minimale de la zone cliquable (px)
const PNScrollTriangle   = 0.55;          // Taille du triangle dans sa zone cliquable
const PNCompactWhiteMinW = 26;            // Largeur visée d'une touche blanche en mode compact (px)
const PNCompactHoldW     = 50;            // Largeurs minimales des commandes compactes (px)
const PNCompactMidiW     = 32;
const PNCompactClearW    = 75;
const PNCompactOctW      = 70;
const PNCompactSwitchW   = 65;
const PNSwitchLockW      = 20;            // Largeur maximale de la zone cadenas (px)
const PNBlackWidthPct    = 62;            // Largeur touche noire (% blanche)
const PNBlackHeightPct   = 60;            // Hauteur touche noire (% blanche)
const PNZoneSelectFraction = 0.2;          // Partie haute du piano réservée à la zone active
const PNZoneHintFont     = 1.5;           // Police de l'indication de zone au survol

const PNWhiteScaleBg     = '#f8fafc';     // Touche blanche dans la gamme
const PNWhiteOutBg       = '#cbd5e1';     // Touche blanche hors gamme
const PNWhitePressedBg   = '#3b82f6';     // Touche blanche enfoncée
const PNBlackScaleBg     = '#1e293b';     // Touche noire dans la gamme
const PNBlackOutBg       = '#0f172a';     // Touche noire hors gamme
const PNBlackPressedBg   = '#2563eb';     // Touche noire enfoncée

const PNRootDotInk       = '#ef4444';     // Point tonique
const PNViewSwitchSize   = 3.4;           // Côté des commutateurs d'affichage (colonne de gauche, % hauteur)
const PNViewSwitchMin    = 10;            // Taille minimale (px) sous laquelle ils sont masqués
const PNChordLabelBg     = '#1f2937';     // Fond du libellé de fonction d'accord (bouton A)
const PNDegreeDot        = 2.8;           // Diamètre pastille de degré (mode degrés, piano)
const PNDegreeFont       = 1.9;           // Police du degré dans la pastille
const PNCapsuleWidthRatio = 2;            // Largeur gélule note|degré (× diamètre de pastille, guitare)
const PNChromaticDegrees = ['1', 'b2', '2', 'b3', '3', '4', '#4', '5', 'b6', '6', 'b7', '7']; // Degrés hors gamme
const GTWoodBg           = '#e9d6b0';     // Manche guitare (érable)

// Guitare — accordages standards et descendus
const GTOpenMidi = [64, 59, 55, 50, 45, 40]; // Guitare 6 cordes standard (Mi-La-Ré-Sol-Si-Mi)
const GT7OpenMidi = [64, 59, 55, 50, 45, 40, 35]; // Guitare 7 cordes standard (Si-Mi-La-Ré-Sol-Si-Mi)
const GTEbOpenMidi = [63, 58, 54, 49, 44, 39]; // Guitare 1/2 ton plus bas / Eb (Mib-Lab-Réb-Solb-Sib-Mib)
const GTDStdOpenMidi = [62, 57, 53, 48, 43, 38]; // Guitare 1 ton plus bas / D Standard (Ré-Sol-Do-Fa-La-Ré)

// Guitare — Drop et modaux
const GTDropDOpenMidi = [64, 59, 55, 50, 45, 38]; // Guitare Drop D (Ré-La-Ré-Sol-Si-Mi)
const GTDoubleDropDOpenMidi = [62, 59, 55, 50, 45, 38]; // Guitare Double Drop D (Ré-La-Ré-Sol-Si-Ré)
const GTDropCOpenMidi = [62, 57, 53, 48, 43, 36]; // Guitare Drop C (Do-Sol-Do-Fa-La-Ré)
const GTDADGADOpenMidi = [62, 57, 55, 50, 45, 38]; // Guitare DADGAD (Ré-La-Ré-Sol-La-Ré)
const GTNSTOpenMidi = [67, 64, 57, 50, 43, 36]; // Guitare New Standard Tuning (Do-Sol-Ré-La-Mi-Sol)

// Guitare — Open tunings (accords ouverts)
const GTOpenGOpenMidi = [62, 59, 55, 50, 43, 38]; // Guitare Open G (Ré-Sol-Ré-Sol-Si-Ré)
const GTOpenDOpenMidi = [62, 57, 54, 50, 45, 38]; // Guitare Open D (Ré-La-Ré-Fa#-La-Ré)
const GTOpenEOpenMidi = [64, 59, 56, 52, 47, 40]; // Guitare Open E (Mi-Si-Mi-Sol#-Si-Mi)
const GTOpenAOpenMidi = [64, 61, 57, 52, 45, 40]; // Guitare Open A (Mi-La-Mi-La-Do#-Mi)
const GTOpenCOpenMidi = [64, 60, 55, 48, 43, 36]; // Guitare Open C (Do-Sol-Do-Sol-Do-Mi)

// Autres instruments à cordes
const Bass4OpenMidi = [43, 38, 33, 28]; // Basse 4 cordes (Mi-La-Ré-Sol)
const Bass5OpenMidi = [43, 38, 33, 28, 23]; // Basse 5 cordes (Si-Mi-La-Ré-Sol)
const UkeHighGOpenMidi = [69, 64, 60, 67]; // Ukulélé High-G ré-entrant (Sol4-Do4-Mi4-La4)
const UkeLowGOpenMidi = [69, 64, 60, 55]; // Ukulélé Low-G linéaire (Sol3-Do4-Mi4-La4)
const MandolinOpenMidi = [76, 69, 62, 55]; // Mandoline, 4 chœurs doublés (Sol-Ré-La-Mi)
const ViolinOpenMidi = [76, 69, 62, 55]; // Violon (Sol-Ré-La-Mi)
const ViolaOpenMidi = [69, 62, 55, 48]; // Alto (Do-Sol-Ré-La)
const CelloOpenMidi = [57, 50, 43, 36]; // Violoncelle (Do-Sol-Ré-La)
const Banjo5OpenMidi = [62, 59, 55, 50, 67]; // Banjo 5 cordes Open G (Sol4-Ré-Sol-Si-Ré)


const GTFrets            = 24;            // Nombre de frettes (0 = corde à vide)
const GTZoneSize         = 13;            // Nombre de cases visibles (fenêtre glissante)
const GTMinZoneSize      = 4;             // Minimum de cases visibles
const GTSingleMarkerFrets = [3, 5, 7, 9, 15, 17, 19, 21]; // Frettes à pastille simple
const GTDoubleMarkerFrets = [12, 24];     // Frettes à double pastille
const GTSliderH          = 3.2;           // Hauteur ascenseur de zone (% height)
const GTStripH           = 3.0;           // Hauteur bandeau des numéros de frettes (% height)
const GTGap              = 0.8;           // Espace entre manche, bandeau et ascenseur (% height)
const GTStringLabelWidth = 3.2;           // Largeur des noms de cordes (% height)
const GTNoteFont         = 1.8;           // Police nom des notes sur le manche
const GTFretNumFont      = 1.6;           // Police numéros de frettes
const GTRingWeight       = 2.5;           // Épaisseur du liseret gamme / tonique (px)
const GTScaleHintRingWeight = 1.25;        // Liseré des notes de gamme non jouées (px)
const GTFretWeight       = 4;             // Épaisseur des frettes (px)
const GTNutWeight        = 7;             // Épaisseur du sabot (px)
const GTStringBaseWeight = 1;             // Épaisseur de la corde la plus fine (px)
const GTStringStepWeight = 0.35;          // Épaisseur ajoutée par corde (px)
const GTFretInk          = '#6b7280';     // Couleur des frettes
const GTNutInk           = '#000000';     // Couleur du sabot
const GTStringInk        = '#000000';     // Couleur des cordes
const GTOutlineInk       = '#000000';     // Contours (manche, notes à vide, bandeau)
const GTNoteBg           = '#ffffff';     // Fond des pastilles de notes
const GTNoteInk          = '#111827';     // Texte note de la gamme
const GTNoteDimInk       = '#6b5b3a';     // Texte note hors gamme
const GTPressedInk       = '#ffffff';     // Texte note jouée

// Impact (clavier / manche) : enfoncement immédiat + flash court, sans transition
const FXFlashMs          = 120;           // Durée du flash à l'impact
const FXFlashInk         = '#dbeafe';     // Couleur du flash à l'impact (opaque)
const FXKeyDepth         = 1.1;           // Enfoncement d'une touche blanche (% height)
const FXBlackDepthRatio  = 0.6;           // Enfoncement touche noire (ratio de la blanche)
const FXKeyShadeInk      = '#3b4fd0';     // Liseré haut d'une touche blanche enfoncée
const FXKeyTriangleInk   = '#3b4fd0';     // Triangle d'ombre sur le bord gauche d'une touche blanche enfoncée
const FXKeyTriangleW     = 0.14;          // Largeur du triangle en bas (% largeur touche)
const FXGapInk           = '#334155';     // Espace sous une touche blanche enfoncée
const FXBlackLabelRestY  = 2.9;           // Hauteur du nom sur touche noire au repos (% height, depuis le bas)
const FXBlackLabelPressedY = 1.9;         // Idem touche enfoncée (légèrement plus bas : effet de bascule)
const FXBlackSheenInk    = '#2b3544';     // Reflet des touches noires (rectangle plein)
const FXBlackSheenPressedInk = '#6b8cf0'; // Reflet d'une touche noire enfoncée (bleu clair)
const FXBlackGapSpread   = 0.5;           // Débord latéral (px) du fond sous une touche noire enfoncée (= demi-contour)
const FXBlackGapInk      = '#0b1220';     // Fond laissé sous une touche noire enfoncée
const GTDotLiftPct       = 0.1;           // Décalage haut-gauche des pastilles au repos (% diamètre)
const GTDotShadowInk     = '#a16207';     // Ombre pleine sous les pastilles au repos
const GTDisabledAlpha    = 150;            // Opacité du voile sur frettes désactivées (0-255)
const GTStripBg          = '#ffffff';     // Fond bandeau des numéros
const GTStripPendingBg   = '#bfdbfe';     // Fond de la frette de départ en attente
const GTStripInk         = '#000000';     // Numéros / pastilles du bandeau
const GTStripDisabledInk = '#9ca3af';     // Numéros / pastilles désactivés
const GTMarkerDotPct     = 0.6;           // Diamètre pastille repère (% hauteur bandeau)
const GTMarkerDotColPct  = 0.3;           // Diamètre pastille repère max (% largeur de case)
const GTMarkerDoubleGap  = 0.8;           // Écart de la double pastille (× diamètre)
const GTSliderBg         = '#ffffff';     // Fond de l'ascenseur
const GTSliderMarkerPct  = 0.22;          // Pastilles repères dans l'ascenseur (% hauteur)
const GTSliderZoneAlpha  = 25;            // Opacité du rectangle de zone (0-255)
const GTSliderZoneWeight = 2;             // Contour du rectangle de zone (px)
const PNStatusFont       = 1.55;          // Police statut MIDI / clavier PC
const PNTonalityFont     = 5.2;           // Police tonalité (ex. C Dorien) au-dessus du clavier
const PNHoldFont         = 1.55;          // Police bouton Maintien
const PNClearFont        = 1.65;          // Police bouton Effacer
const PNSwitchFont       = 1.5;           // Police bouton Piano / Guitare
const PNOctSignFont      = 1.7;           // Police signes - / + des octaves
const PNOctLabelFont     = 1.5;           // Police libellé des octaves
const PNScaleDotInk      = '#0284c7';     // Point gamme
const PNWhiteLabelFont   = 2.5;          // Police étiquette blanche
const PNBlackLabelFont   = 2;          // Police étiquette noire
const PNHoldBtnW         = 4.5;           // Largeur bouton Hold
const PNMidiBtnW         = 2.8;           // Largeur des boutons MIDI
const PNHoldBtnH         = 3.6;           // Hauteur bouton Maintien (Hold)
const PNClearBtnW        = 8.8;           // Largeur bouton Effacer notes
const PNClearBtnBg       = '#ef4444';     // Fond bouton Effacer notes
const PNOctBoxW          = 9.5;           // Largeur mini-sélecteur d'octaves (- Oct +)
