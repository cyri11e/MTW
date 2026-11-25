let engine;
let piano;

let showSevenths = false;
let degreeCards = [];

const QUICK_SCALES = [
  { label: "Do Majeur", root: "Do", type: "major", mode: 1 },
  { label: "Sol Majeur", root: "Sol", type: "major", mode: 1 },
  { label: "Fa Majeur", root: "Fa", type: "major", mode: 1 },
  { label: "Ré Dorien", root: "Ré", type: "major", mode: 2 },
  { label: "La Mineur", root: "La", type: "major", mode: 6 },
  { label: "La Min. Harm.", root: "La", type: "harmonic_minor", mode: 1 }
];
let scaleButtons = [];

function setup() {
  createCanvas(980, 600);
  textFont('sans-serif');

  engine = new MusicEngine();

  piano = new PianoComponent(engine, {
    x: 25,
    y: 265,
    width: width - 50,
    height: 195,
    startMidi: 48,
    octaves: 3
  });

  scaleButtons = QUICK_SCALES.map((preset, i) => ({
    ...preset,
    x: 25 + i * 156,
    y: 52,
    w: 148,
    h: 30
  }));

  engine.subscribe(() => redraw());
  noLoop();
}

function draw() {
  background(22, 25, 32);

  drawHeader();
  drawChromaticDegreesGrid(); // Grille à 12 emplacements + remplacement orange à la volée
  piano.draw();
  drawHarmonyMonitor();
}

// --- 1. En-tête & Sélecteurs rapides ---
function drawHeader() {
  fill(255);
  textSize(20);
  textStyle(BOLD);
  textAlign(LEFT, BASELINE);
  text("Atelier Théorie Musicale — Grille Harmonique 12 Degrés & Piano", 25, 35);

  fill(45, 52, 68);
  stroke(90);
  rect(width - 175, 16, 150, 28, 6);
  noStroke();
  fill(230);
  textSize(12);
  textAlign(CENTER, CENTER);
  text(`Notation : ${engine.latin ? 'Latin (Do Ré)' : 'Anglais (C D)'}`, width - 100, 30);

  for (let btn of scaleButtons) {
    const isActive = engine.currentScale.type === btn.type &&
                     engine.currentScale.mode === btn.mode &&
                     engine.currentScale.root.getName({ latin: true }) === btn.root;

    fill(isActive ? '#2563eb' : '#1e293b');
    stroke(isActive ? '#60a5fa' : '#334155');
    rect(btn.x, btn.y, btn.w, btn.h, 6);

    noStroke();
    fill(255);
    textSize(12);
    text(btn.label, btn.x + btn.w / 2, btn.y + btn.h / 2);
  }
  textAlign(LEFT, BASELINE);
}

// --- 2. Grille chromatique à 12 emplacements (7 diatoniques + 5 libres + remplacement orange) ---
function drawChromaticDegreesGrid() {
  const barY = 102;
  const sc = engine.currentScale;
  const rootName = sc.root.getName({ latin: engine.latin, forcedNote: sc.rootLetter });

  fill('#38bdf8');
  textSize(14);
  textStyle(BOLD);
  textAlign(LEFT, CENTER);
  text(`${rootName} ${sc.modeLabel} (${sc.getSignature().label}) — Grille chromatique (7 diatoniques + 5 emplacements emprunts) :`, 25, barY + 12);

  // Bouton Triades / Accords 7e
  fill(showSevenths ? '#2563eb' : '#1e293b');
  stroke(showSevenths ? '#60a5fa' : '#475569');
  rect(width - 175, barY, 150, 24, 5);
  noStroke();
  fill(255);
  textSize(11);
  textStyle(NORMAL);
  textAlign(CENTER, CENTER);
  text(`Harmonie : ${showSevenths ? 'Accords 7e' : 'Triades (3 sons)'}`, width - 100, barY + 12);

  // Récupère les 7 accords diatoniques et les indexe par leur écart en demi-tons (0..11)
  const diatonic = engine.getDiatonicChords(showSevenths);
  const diatonicBySlot = new Map();
  for (let item of diatonic) {
    const slotIdx = (item.chord.root.pc - sc.root.pc + 12) % 12;
    diatonicBySlot.set(slotIdx, item);
  }

  // Vérifie si un accord est actuellement joué sur le piano
  const activeChord = engine.currentChord;
  const activeAnalysis = engine.currentChordAnalysis;

  degreeCards = [];
  const pad = 6;
  const cardW = (width - 50 - pad * 11) / 12;
  const cardY = barY + 32;
  const cardH = 74;

  const slotHints = Array.of('1', 'b2', '2', 'b3', '3', '4', '#4', '5', 'b6', '6', 'b7', '7');

  for (let slot = 0; slot < 12; slot++) {
    const cx = 25 + slot * (cardW + pad);
    const diatonicItem = diatonicBySlot.get(slot);

    // Est-ce que l'accord joué tombe sur cet emplacement ?
    const isTargetSlot = activeAnalysis && activeAnalysis.chromaticIndex === slot;

    // CAS 1 : L'accord joué est un EMPRUNT / SUBSTITUTION sur cet emplacement (remplacement à la volée en ORANGE !)
    if (isTargetSlot && !activeAnalysis.isDiatonic) {
      const chordName = activeChord.getFullName({ latin: engine.latin });

      fill('#ea580c'); // Fond ORANGE vif pour faire ressortir l'emprunt / substitution
      stroke('#fdba74');
      rect(cx, cardY, cardW, cardH, 6);
      noStroke();

      // Badge "Emprunt"
      fill('#ffedd5');
      textSize(9);
      textStyle(BOLD);
      textAlign(CENTER, CENTER);
      text("EMPRUNT", cx + cardW / 2, cardY + 12);

      // Chiffre romain de l'emprunt (ex: VI, iv, bVII, bII7...)
      fill(255);
      textSize(17);
      text(activeAnalysis.roman, cx + cardW / 2, cardY + 34);

      // Nom de l'accord
      fill('#fff7ed');
      textSize(12);
      textStyle(NORMAL);
      text(chordName, cx + cardW / 2, cardY + 56);

      // Si une carte diatonique existait dessous, on garde sa référence cliquable
      if (diatonicItem) {
        degreeCards.push({ x: cx, y: cardY, w: cardW, h: cardH, item: diatonicItem });
      }
      continue;
    }

    // CAS 2 : Emplacement occupé par un accord DIATONIQUE de la gamme
    if (diatonicItem) {
      const chordName = diatonicItem.chord.getFullName({ latin: engine.latin });
      const isPlaying = isTargetSlot && activeAnalysis.isDiatonic;
      const isMinor = Array.of('min', 'dim', 'min7', 'm7b5', 'dim7').includes(diatonicItem.chord.type);

      degreeCards.push({ x: cx, y: cardY, w: cardW, h: cardH, item: diatonicItem });

      if (isPlaying) {
        fill('#16a34a'); // Vert vif si accord diatonique joué
        stroke('#86efac');
      } else {
        fill(isMinor ? '#1e293b' : '#26334d');
        stroke(isMinor ? '#334155' : '#475569');
      }
      rect(cx, cardY, cardW, cardH, 6);
      noStroke();

      // Chiffre romain
      fill(isPlaying ? 255 : (isMinor ? '#93c5fd' : '#fbbf24'));
      textSize(17);
      textStyle(BOLD);
      textAlign(CENTER, CENTER);
      text(diatonicItem.roman, cx + cardW / 2, cardY + 26);

      // Nom de l'accord
      fill(isPlaying ? 255 : 215);
      textSize(12);
      textStyle(NORMAL);
      text(chordName, cx + cardW / 2, cardY + 52);
    }
    // CAS 3 : Emplacement chromatique libre (en attente d'un emprunt comme bII, bIII, #iv°, bVI, bVII)
    else {
      fill(18, 22, 29);
      stroke(40, 48, 62);
      rect(cx, cardY, cardW, cardH, 6);
      noStroke();

      fill(75, 85, 105);
      textSize(11);
      textAlign(CENTER, CENTER);
      text(slotHints.at(slot), cx + cardW / 2, cardY + cardH / 2);
    }
  }
}

// --- 3. Moniteur d'analyse harmonique (avec nom de la substitution / emprunt) ---
function drawHarmonyMonitor() {
  const monY = 480;
  fill(30, 36, 48);
  stroke(50, 60, 80);
  rect(25, monY, width - 50, 95, 8);
  noStroke();

  fill('#ef4444');
  rect(width - 145, monY + 15, 100, 28, 6);
  fill(255);
  textSize(12);
  textAlign(CENTER, CENTER);
  text("Effacer notes", width - 95, monY + 29);
  textAlign(LEFT, BASELINE);

  const activeLabels = Array.from(engine.activeNotes.values())
    .sort((a, b) => a.midi - b.midi)
    .map(n => engine.spellNote(n, { includeOctave: true }));

  fill(200);
  textSize(13);
  text(`Notes jouées (${activeLabels.length}) :  ${activeLabels.length > 0 ? activeLabels.join('  ,  ') : 'Aucune'}`, 45, monY + 30);

  const chord = engine.currentChord;
  const interval = engine.currentInterval;

  if (chord) {
    const analysis = engine.currentChordAnalysis;
    const chordName = chord.getFullName({ latin: engine.latin });
    const invText = chord.inversion > 0 ? ` (Renversement ${chord.inversion})` : ' (État fondamental)';

    fill(analysis.isDiatonic ? '#4ade80' : '#fb923c');
    textSize(16);
    textStyle(BOLD);
    text(`Accord :  [ ${analysis.roman} ]  ${chordName} — ${chord.label}${invText}`, 45, monY + 60);

    // Affiche le nom théorique précis de la fonction / substitution
    fill(analysis.isDiatonic ? '#86efac' : '#fdba74');
    textSize(13);
    textStyle(NORMAL);
    text(`Fonction harmonique :  ${analysis.functionName}   |   Degrés de l'accord : [${chord.degrees.join(', ')}]`, 45, monY + 82);
  } else if (interval) {
    fill('#38bdf8');
    textSize(16);
    textStyle(BOLD);
    text(`Intervalle détecté :  ${interval.labelFr} (${interval.name})   |   ${interval.semitones} demi-tons   |   Degré : [${interval.toDegree()}]`, 45, monY + 65);
  } else {
    fill(120);
    textSize(14);
    textStyle(ITALIC);
    text("Analyse :  Jouez un accord étranger (ex: La Maj, Fa min, Réb7, Sib Maj en Do Majeur) pour voir le remplacement orange...", 45, monY + 65);
  }
  textStyle(NORMAL);
}

// --- Gestion des clics & clavier ---
function mousePressed() {
  if (mouseX >= width - 175 && mouseX <= width - 25 && mouseY >= 16 && mouseY <= 44) {
    engine.setLatin(!engine.latin);
    return;
  }

  if (mouseX >= width - 175 && mouseX <= width - 25 && mouseY >= 102 && mouseY <= 126) {
    showSevenths = !showSevenths;
    redraw();
    return;
  }

  for (let btn of scaleButtons) {
    if (mouseX >= btn.x && mouseX <= btn.x + btn.w && mouseY >= btn.y && mouseY <= btn.y + btn.h) {
      engine.setScale(btn.root, btn.type, btn.mode);
      return;
    }
  }

  for (let card of degreeCards) {
    if (mouseX >= card.x && mouseX <= card.x + card.w && mouseY >= card.y && mouseY <= card.y + card.h) {
      engine.clearNotes();
      piano.holdMode = true;

      let baseOctave = 4;
      let prevMidi = -1;
      for (let note of card.item.chord.notes) {
        let midi = (baseOctave + 1) * 12 + note.pc;
        if (midi <= prevMidi) midi += 12;
        prevMidi = midi;
        engine.noteOn(midi);
      }
      return;
    }
  }

  if (mouseX >= width - 145 && mouseX <= width - 45 && mouseY >= 495 && mouseY <= 523) {
    engine.clearNotes();
    return;
  }

  piano.handleMousePressed(mouseX, mouseY);
}

function mouseDragged() {
  piano.handleMouseDragged(mouseX, mouseY);
}

function mouseReleased() {
piano.handleMouseReleased();
}
function keyPressed() {
piano.handleKeyPressed(key);
}
function keyReleased() {
piano.handleKeyReleased(key);
}