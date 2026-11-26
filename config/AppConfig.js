// ============================================================================
// HELPERS RESPONSIVES (Pourcentages 0 -> 100 de la fenêtre, arrondis au pixel)
// ============================================================================
const rx = (pct) => Math.round(width * (pct / 100));                   // Pourcentage de la largeur du canvas (width)
const ry = (pct) => Math.round(height * (pct / 100));                  // Pourcentage de la hauteur du canvas (height)
const rf = (pct) => Math.max(9, Math.round(Math.min(width, height) * (pct / 100))); // Taille de police fluide

// ============================================================================
// APP — RÉGLAGES GLOBAUX & PALETTE PARTAGÉE
// ============================================================================
const AppDefaultLatin    = false;         // Notation par défaut : false = Lettres (C D E), true = Latin (Do Ré Mi)
const AppFontFamily      = 'sans-serif';  // Police globale de l'application
const AppMinW            = 900;           // Largeur minimale du canvas en pixels
const AppMinH            = 580;           // Hauteur minimale du canvas en pixels

const AppCanvasBg        = '#161920';     // Couleur de fond générale de l'écran
const AppPanelBg         = '#1e2430';     // Couleur de fond des panneaux et conteneurs
const AppPanelBorder     = '#323c50';     // Couleur de bordure des panneaux
const AppPanelRadius     = 1.2;           // Rayon d'arrondi des panneaux (% de height)

const AppTextPrimary     = '#ffffff';     // Couleur du texte principal (blanc pur)
const AppTextSecondary   = '#cbd5e1';     // Couleur du texte secondaire (gris clair)
const AppTextMuted       = '#64748b';     // Couleur des textes discrets ou désactivés

const AppAccentBlue      = '#2563eb';     // Couleur d'accentuation principale (sélection active)
const AppAccentCyan      = '#38bdf8';     // Couleur d'accentuation secondaire (titres, intervalles)
const AppAccentGold      = '#fbbf24';     // Couleur dorée (degrés majeurs, cadenas actifs, repères)
const AppAccentGreen     = '#16a34a';     // Couleur verte (accord diatonique joué en temps réel)
const AppAccentOrange    = '#ea580c';     // Couleur orange (accord étranger, emprunt modal, substitution)
const AppAccentRed       = '#ef4444';     // Couleur rouge (tonique active, bouton d'effacement)

const AppHeaderX         = 2.2;           // Position X de l'en-tête (% de width)
const AppHeaderY         = 1.8;           // Position Y de l'en-tête (% de height)
const AppHeaderTitleFont = 2.9;           // Taille de police du titre principal
const AppLangBtnW        = 13.5;          // Largeur du bouton de bascule de notation (C D / Do Ré)
const AppLangBtnH        = 4.2;           // Hauteur du bouton de bascule de notation
const AppLangBtnFont     = 1.8;           // Taille de police du bouton de notation

// ============================================================================
// DG — GRILLE DES 12 DEGRÉS (DegreesGridComponent)
// ============================================================================
const DGX                = 2.2;           // Position X de la grille des degrés (% de width)
const DGY                = 8.8;           // Position Y de la grille des degrés (% de height)
const DGW                = 95.6;          // Largeur totale de la grille (% de width)
const DGH                = 16.2;          // Hauteur totale de la grille (% de height)

const DGOrderDefault     = 'fifths';      // Ordre d'affichage par défaut : 'fifths' (quintes) ou 'chromatic'
const DGSeventhsDefault  = false;         // Affichage par défaut : false = triades, true = accords de 7e

const DGHeaderH          = 3.6;           // Hauteur de la barre d'en-tête de la grille
const DGOrderBtnW        = 15.0;          // Largeur du bouton de bascule Quintes / Chromatique
const DGHarmonyBtnW      = 13.5;          // Largeur du bouton de bascule Triades / Accords 7e
const DGBtnFont          = 1.65;          // Taille de police des boutons d'option de la grille

const DGTileGap          = 0.55;          // Espacement horizontal entre les 12 tuiles d'accords
const DGTileRadius       = 0.9;           // Arrondi des coins des tuiles d'accords
const DGTileMajorBg      = '#26334d';     // Fond d'une tuile d'accord diatonique majeur / dominante
const DGTileMinorBg      = '#1e293b';     // Fond d'une tuile d'accord diatonique mineur / diminué
const DGTileEmptyBg      = '#12161d';     // Fond d'un emplacement chromatique vide (hors gamme)
const DGTilePlayingBg    = '#16a34a';     // Fond d'une tuile diatonique en cours de lecture
const DGTileBorrowBg     = '#ea580c';     // Fond d'une tuile remplacée à la volée par un emprunt
const DGTileBorder       = '#334155';     // Bordure standard des tuiles
const DGTileRootBorder   = '#fa6060';     // Bordure mise en valeur de la tuile du degré I (tonique)

const DGRomanFont        = 2.6;           // Taille de police du chiffre romain (I, ii, bVII...)
const DGRomanMajorInk    = '#fbbf24';     // Couleur du chiffre romain pour un accord majeur/dominante
const DGRomanMinorInk    = '#93c5fd';     // Couleur du chiffre romain pour un accord mineur/diminué
const DGChordFont        = 1.85;          // Taille de police du nom de l'accord sous le chiffre romain
const DGChordInk         = '#e2e8f0';     // Couleur du texte du nom de l'accord
const DGHintFont         = 1.65;          // Taille de police de l'indice sur les cases vides (b2, #4...)
const DGHintInk          = '#4b5563';     // Couleur de l'indice sur les cases vides

// ============================================================================
// MW — ROUE MODALE (ModalWheelComponent)
// ============================================================================
const MWCenterX          = 16.5;          // Position X du centre de la roue (% de width)
const MWCenterY          = 59.0;          // Position Y du centre de la roue (% de height)
const MWRadius           = 23.0;          // Rayon extérieur de la roue (% de height)

const MWMidRatio         = 64;            // Rayon de séparation notes / modes (% du rayon extérieur)
const MWInnerRatio       = 37;            // Rayon du moyeu central (% du rayon extérieur)

const MWRootTileBg       = '#1e3a5f';     // Fond de la part de la tonique active (en rouge)
const MWScaleTileBg      = '#1e3a5f';     // Fond des parts appartenant à la gamme active
const MWOutTileBg        = '#11161f';     // Fond des parts hors gamme (masquées)
const MWPlayingDiatBg    = '#16a34a';     // Fond de la fondamentale d'un accord diatonique joué
const MWPlayingBorrowBg  = '#ea580c';     // Fond de la fondamentale d'un accord étranger joué
const MWModeActiveBg     = '#2563eb';     // Fond du mode actif dans l'anneau intérieur
const MWModeIdleBg       = '#182438';     // Fond des modes relatifs disponibles dans l'anneau intérieur
const MWHubBg            = '#141821';     // Fond du moyeu central (croix directionnelle + cadenas)

const MWNoteFont         = 4;           // Taille de police des noms de notes sur l'anneau extérieur
const MWNoteEnharmFont   = 1.75;          // Taille de police réduite pour les enharmonies (F#/Gb)
const MWDegreeFont       = 1.6;           // Taille de police des degrés (1, b3, 5...) au bord du cercle
const MWModeFont         = 1.55;          // Taille de police des noms de modes dans l'anneau intérieur
const MWHubTitleFont     = 1.85;          // Taille de police de la tonique + gamme au centre
const MWHubSubFont       = 1.65;          // Taille de police du mode actif au centre

const MWRelativeArcInk   = '#fbbf24';     // Couleur de l'arc reliant le mode Majeur et le Relatif mineur
const MWLockActiveInk    = '#fbbf24';     // Couleur d'un cadenas verrouillé
const MWLockIdleInk      = '#64748b';     // Couleur d'un cadenas déverrouillé
const MWFamilyBtnH       = 3.9;           // Hauteur des boutons de familles de gammes sous la roue
const MWFamilyBtnGap     = 0.35;          // Espacement entre les boutons de familles de gammes
const MWFamilyFont       = 1.55;          // Taille de police des boutons de familles de gammes

// ============================================================================
// PG — SÉQUENCEUR DE PROGRESSION (ProgressionComponent)
// ============================================================================
const PGX                = 33.0;          // Position X du séquenceur (% de width)
const PGY                = 29.0;          // Position Y du séquenceur (% de height)
const PGW                = 64.8;          // Largeur totale du séquenceur (% de width)
const PGH                = 15.5;          // Hauteur totale du séquenceur (% de height)

const PGDefaultBpm       = 100;           // Tempo par défaut au démarrage (battements par minute)
const PGMinBpm           = 40;            // Tempo minimum autorisé
const PGMaxBpm           = 240;           // Tempo maximum autorisé
const PGBpmStep          = 5;             // Incrément/décrément du BPM au clic ou au clavier (+/-)
const PGBeatsPerMeasure  = 4;             // Signature rythmique par tuile (4 temps par mesure)
const PGMaxSlots         = 8;             // Nombre maximal d'emplacements d'accords dans la timeline

const PGHeaderH          = 3.6;           // Hauteur de la barre de contrôle (Play, BPM, Capture)
const PGPlayBtnW         = 7.4;           // Largeur du bouton Play / Stop
const PGBpmBoxW          = 9.8;           // Largeur du contrôleur de tempo (- BPM +)
const PGCaptureBtnW      = 12.8;          // Largeur du bouton "+ Capturer [Espace]"
const PGClearBtnW        = 5.8;           // Largeur du bouton "Vider"
const PGHeaderFont       = 1.65;          // Taille de police des contrôles du séquenceur

const PGSlotGap          = 0.55;          // Espacement horizontal entre les tuiles de la timeline
const PGSlotRadius       = 0.9;           // Arrondi des coins des tuiles de la timeline
const PGSlotPlayingBg    = '#15803d';     // Fond de la tuile en cours de lecture
const PGSlotBorrowBg     = '#ea580c';     // Fond d'une tuile contenant un accord étranger/emprunt
const PGSlotEmptyBg      = '#11161f';     // Fond d'un emplacement vide de la timeline

const PGRomanFont        = 2.4;           // Taille de police du chiffre romain sur la timeline
const PGChordFont        = 3;           // Taille de police du nom de l'accord sur la timeline

const PGBallInk          = '#ee14d1';     // Couleur de la balle rebondissante façon karaoké
const PGBallRadius       = 2.0;           // Diamètre de la balle karaoké (% de min(width, height))
const PGBallBounceH      = 2.7;           // Hauteur maximale du rebond parabolique de la balle
const PGPlotActiveInk    = '#fbbf24';     // Couleur du plot de temps frappé par la balle
const PGProgressBarH     = 0.6;           // Épaisseur de la barre de progression générale sous les tuiles
const PGProgressBarInk   = '#38bdf8';     // Couleur de remplissage de la barre de progression générale

// ============================================================================
// PN — PIANO MIDI (PianoComponent)
// ============================================================================
const PNX                = 33.0;          // Position X du piano (% de width)
const PNY                = 51.5;          // Position Y du piano (% de height)
const PNW                = 64.8;          // Largeur totale du clavier (% de width)
const PNH                = 28.0;          // Hauteur totale du clavier (% de height)

const PNStartMidi        = 48;            // Note MIDI de départ à gauche du clavier (48 = C3)
const PNOctaves          = 3;             // Nombre d'octaves affichées
const PNBlackWidthPct    = 62;            // Largeur d'une touche noire (% d'une touche blanche)
const PNBlackHeightPct   = 60;            // Hauteur d'une touche noire (% d'une touche blanche)

const PNWhiteScaleBg     = '#f8fafc';     // Couleur d'une touche blanche appartenant à la gamme
const PNWhiteOutBg       = '#cbd5e1';     // Couleur d'une touche blanche hors gamme
const PNWhitePressedBg   = '#3b82f6';     // Couleur d'une touche blanche enfoncée
const PNBlackScaleBg     = '#1e293b';     // Couleur d'une touche noire appartenant à la gamme
const PNBlackOutBg       = '#0f172a';     // Couleur d'une touche noire hors gamme
const PNBlackPressedBg   = '#2563eb';     // Couleur d'une touche noire enfoncée

const PNRootDotInk       = '#ef4444';     // Couleur du point repère de la tonique sur les touches
const PNScaleDotInk      = '#0284c7';     // Couleur du point repère des notes de la gamme
const PNWhiteLabelFont   = 1.9;           // Taille de police des noms de notes sur touches blanches
const PNBlackLabelFont   = 1.55;          // Taille de police des noms de notes sur touches noires
const PNHoldBtnW         = 13.6;          // Largeur du bouton "Maintien (Hold)"
const PNHoldBtnH         = 3.8;           // Hauteur du bouton "Maintien (Hold)"

// ============================================================================
// HM — MONITEUR HARMONIQUE (HarmonyMonitorComponent)
// ============================================================================
const HMX                = 33.0;          // Position X du moniteur harmonique (% de width)
const HMY                = 82.0;          // Position Y du moniteur harmonique (% de height)
const HMW                = 64.8;          // Largeur totale du moniteur (% de width)
const HMH                = 14.8;          // Hauteur totale du moniteur (% de height)

const HMPanelRadius      = 1.2;           // Arrondi des coins du panneau moniteur
const HMNotesFont        = 1.85;          // Taille de police de la liste des notes jouées
const HMChordFont        = 2.3;           // Taille de police de l'accord ou intervalle détecté
const HMFunctionFont     = 1.85;          // Taille de police de la fonction harmonique (emprunt, substitution...)

const HMDiatonicInk      = '#4ade80';     // Couleur du texte pour un accord diatonique
const HMBorrowInk        = '#fb923c';     // Couleur du texte pour un accord étranger / emprunt
const HMIntervalInk      = '#38bdf8';     // Couleur du texte pour un intervalle seul (2 notes)
const HMClearBtnW        = 8.8;           // Largeur du bouton "Effacer notes"
const HMClearBtnH        = 3.9;           // Hauteur du bouton "Effacer notes"
const HMClearBtnBg       = '#ef4444';     // Couleur de fond du bouton "Effacer notes"
