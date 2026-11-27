class CircleOfFifthsComponent {
  /**
   * @param {MusicEngine} engine - La source de vérité
   * @param {object} config - { x, y, radius } (x, y = centre du cercle)
   */
  constructor(engine, { x = 185, y = 415, radius = 155 } = {}) {
    this.engine = engine;
    this.x = x;
    this.y = y;
    this.radius = radius;

    // Proportions des anneaux
    this.rOuter = radius;
    this.rMid = radius * 0.68;
    this.rInner = radius * 0.36;

    // Les 12 pas du cycle des quintes (0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5)
    // avec le choix enharmonique canonique (preferFlats) pour chaque position
    this.steps = Array.from({ length: 12 }, (_, i) => {
      const majPc = (i * 7) % 12;
      const minPc = (majPc + 9) % 12; // Relative mineure (-3 demi-tons)
      // Positions 6 à 11 (F#/Gb jusqu'à F) : bémols à partir de 7 (Db), dièses jusqu'à 6 (F#)
      const preferFlats = i >= 7;
      return {
        index: i,
        majPc,
        minPc,
        preferFlats,
        // Angle centré en haut (-PI/2 = Do majeur)
        startAngle: -HALF_PI + (i - 0.5) * (TWO_PI / 12),
        endAngle: -HALF_PI + (i + 0.5) * (TWO_PI / 12),
        midAngle: -HALF_PI + i * (TWO_PI / 12)
      };
    });
  }

  // =========================================================================
  // INTERACTION SOURIS (Clic sur Majeur ou Relative Mineure)
  // =========================================================================

  handleMousePressed(mx, my) {
    const dx = mx - this.x;
    const dy = my - this.y;
    const dist = Math.hypot(dx, dy);

    // Clic au centre -> bascule entre Majeur et Mineur naturel de la tonique en cours
    if (dist < this.rInner) {
      const sc = this.engine.currentScale;
      const rootName = sc.root.getName({ latin: false, forcedNote: sc.rootLetter });
      const nextMode = sc.mode === 1 ? 6 : 1;
      this.engine.setScale(rootName, 'major', nextMode);
      return true;
    }

    // Hors du cercle
    if (dist > this.rOuter) return false;

    // Calcul de l'angle normalisé par rapport à la case du haut (Do = 0)
    let angle = Math.atan2(dy, dx) + HALF_PI + (TWO_PI / 24);
    angle = ((angle % TWO_PI) + TWO_PI) % TWO_PI;
    const stepIndex = Math.floor(angle / (TWO_PI / 12));
    const step = this.steps.at(stepIndex);

    // Anneau extérieur -> Tonalité Majeure (mode 1)
    if (dist >= this.rMid) {
      const rootNote = Note.fromPC(step.majPc);
      const rootName = rootNote.getName({ latin: false, preferFlats: step.preferFlats });
      this.engine.setScale(rootName, 'major', 1);
      return true;
    }
    // Anneau intérieur -> Relative Mineure (mode 6 = Éolien)
    else {
      const rootNote = Note.fromPC(step.minPc);
      const rootName = rootNote.getName({ latin: false, preferFlats: step.preferFlats });
      this.engine.setScale(rootName, 'major', 6);
      return true;
    }
  }

  // =========================================================================
  // RENDU GRAPHIQUE P5.JS
  // =========================================================================

  draw() {
    push();

    const sc = this.engine.currentScale;
    const activeChord = this.engine.currentChord;
    const activeAnalysis = this.engine.currentChordAnalysis;

    // Récupère les accords diatoniques de la gamme active pour éclairer le voisinage harmonique
    const diatonic = this.engine.getDiatonicChords(false);
    const diatonicMajPcs = new Set(
      diatonic.filter(d => d.chord.type === 'maj').map(d => d.chord.root.pc)
    );
    const diatonicMinPcs = new Set(
      diatonic.filter(d => Array.of('min', 'dim').includes(d.chord.type)).map(d => d.chord.root.pc)
    );

    // 1. Dessin des 12 parts (Anneau extérieur Majeur + Anneau intérieur Mineur)
    for (let step of this.steps) {
      const isMajRoot = sc.root.pc === step.majPc && sc.degrees.includes('3');
      const isMinRoot = sc.root.pc === step.minPc && sc.degrees.includes('b3');

      const isMajDiatonic = diatonicMajPcs.has(step.majPc);
      const isMinDiatonic = diatonicMinPcs.has(step.minPc);

      const isMajPlaying = activeChord && activeChord.root.pc === step.majPc && Array.of('maj', 'dom7', 'maj7', 'aug').includes(activeChord.type);
      const isMinPlaying = activeChord && activeChord.root.pc === step.minPc && Array.of('min', 'min7', 'dim', 'dim7', 'm7b5').includes(activeChord.type);

      // --- Part Extérieure (Majeur) ---
      if (isMajPlaying) {
        fill(activeAnalysis?.isDiatonic ? '#16a34a' : '#ea580c');
      } else if (isMajRoot) {
        fill('#2563eb');
      } else if (isMajDiatonic) {
        fill('#263859');
      } else {
        fill('#18202c');
      }
      stroke(35, 45, 62);
      strokeWeight(1.5);
      arc(this.x, this.y, this.rOuter * 2, this.rOuter * 2, step.startAngle, step.endAngle, PIE);

      // --- Part Intérieure (Mineur relatif) ---
      if (isMinPlaying) {
        fill(activeAnalysis?.isDiatonic ? '#16a34a' : '#ea580c');
      } else if (isMinRoot) {
        fill('#2563eb');
      } else if (isMinDiatonic) {
        fill('#1e2c45');
      } else {
        fill('#121822');
      }
      arc(this.x, this.y, this.rMid * 2, this.rMid * 2, step.startAngle, step.endAngle, PIE);

      // --- Textes des noms de tonalités ---
      noStroke();
      textAlign(CENTER, CENTER);

      // Texte Majeur (anneau externe)
      const rTextMaj = (this.rOuter + this.rMid) / 2;
      const mx = this.x + Math.cos(step.midAngle) * rTextMaj;
      const my = this.y + Math.sin(step.midAngle) * rTextMaj;

      let majLabel = Note.fromPC(step.majPc).getName({ latin: this.engine.latin, preferFlats: step.preferFlats });
      // Cas canonique F# / Gb en bas du cercle (index 6)
      if (step.index === 6) {
        majLabel = this.engine.latin ? 'Fa#/Solb' : 'F#/Gb';
      }

      fill(isMajRoot || isMajPlaying ? 255 : (isMajDiatonic ? '#fbbf24' : 165));
      textSize(step.index === 6 ? 10 : 13);
      textStyle(isMajRoot || isMajDiatonic ? BOLD : NORMAL);
      text(formatMusicNotation(majLabel), mx, my);

      // Texte Mineur (anneau interne)
      const rTextMin = (this.rMid + this.rInner) / 2;
      const nx = this.x + Math.cos(step.midAngle) * rTextMin;
      const ny = this.y + Math.sin(step.midAngle) * rTextMin;

      const minLabel = Note.fromPC(step.minPc).getName({ latin: this.engine.latin, preferFlats: step.preferFlats }) + 'm';
      fill(isMinRoot || isMinPlaying ? 255 : (isMinDiatonic ? '#93c5fd' : 130));
      textSize(10);
      textStyle(isMinRoot || isMinDiatonic ? BOLD : NORMAL);
      text(formatMusicNotation(minLabel), nx, ny);
    }

    // 2. Moyeu central (Armure & Tonalité active)
    fill(22, 26, 35);
    stroke('#475569');
    strokeWeight(2);
    circle(this.x, this.y, this.rInner * 2);
    noStroke();

    const rootName = sc.root.getName({ latin: this.engine.latin, forcedNote: sc.rootLetter });
    const sig = sc.getSignature().label;

    fill(255);
    textSize(15);
    textStyle(BOLD);
    textAlign(CENTER, CENTER);
    text(formatMusicNotation(rootName), this.x, this.y - 16);

    fill('#38bdf8');
    textSize(10);
    textStyle(NORMAL);
    text(formatMusicNotation(sc.modeLabel.split(' ').at(0)), this.x, this.y + 1);

    fill('#fbbf24');
    textSize(11);
    textStyle(BOLD);
    text(formatMusicNotation(`Armure : ${sig}`), this.x, this.y + 18);

    pop();
  }
}
