class DegreesGridComponent {
  constructor(engine) {
    this.engine = engine;
    this.showSevenths = DGSeventhsDefault;
    this.gridOrderMode = DGOrderDefault;
    this.degreeCards = [];
  }

  handleMousePressed(mx, my) {
    const x = rx(DGX);
    const y = ry(DGY);
    const w = rx(DGW);
    const h = ry(DGH);

    if (mx < x || mx > x + w || my < y || my > y + h) return null;

    const btnH = ry(DGHeaderH);
    const harmW = rx(DGHarmonyBtnW);
    const ordW = rx(DGOrderBtnW);
    const gap = rx(DGTileGap);

    // 1. Bouton Ordre : Cycle des quintes vs Chromatique
    const ordX = x + w - harmW - gap - ordW;
    if (mx >= ordX && mx <= ordX + ordW && my >= y && my <= y + btnH) {
      this.gridOrderMode = this.gridOrderMode === 'fifths' ? 'chromatic' : 'fifths';
      if (typeof redraw === 'function') redraw();
      return { handled: true };
    }

    // 2. Bouton Triades / Accords 7e
    const harmX = x + w - harmW;
    if (mx >= harmX && mx <= harmX + harmW && my >= y && my <= y + btnH) {
      this.showSevenths = !this.showSevenths;
      if (typeof redraw === 'function') redraw();
      return { handled: true };
    }

    // 3. Clic sur une tuile de degré -> retourne l'accord cliqué
    for (let card of this.degreeCards) {
      if (mx >= card.x && mx <= card.x + card.w && my >= card.y && my <= card.y + card.h) {
        return { handled: true, chord: card.chord };
      }
    }

    return null;
  }

  draw() {
    push();
    const x = rx(DGX);
    const y = ry(DGY);
    const w = rx(DGW);
    const h = ry(DGH);

    const btnH = ry(DGHeaderH);
    const harmW = rx(DGHarmonyBtnW);
    const ordW = rx(DGOrderBtnW);
    const gap = rx(DGTileGap);
    const radius = ry(DGTileRadius);

    const sc = this.engine.currentScale;
    const rootName = sc.root.getName({ latin: this.engine.latin, forcedNote: sc.rootLetter });

    // Titre de la gamme active
    fill(AppAccentCyan);
    textSize(rf(DGRomanFont));
    textStyle(BOLD);
    textAlign(LEFT, CENTER);
    text(`${rootName} ${sc.modeLabel}`, x, y + btnH / 2);

    // Bouton Ordre
    const ordX = x + w - harmW - gap - ordW;
    fill(DGTileMinorBg);
    stroke(DGTileBorder);
    rect(ordX, y, ordW, btnH, radius);
    noStroke();
    fill(AppAccentCyan);
    textSize(rf(DGBtnFont));
    textStyle(NORMAL);
    textAlign(CENTER, CENTER);
    text(`Ordre : ${this.gridOrderMode === 'fifths' ? 'Quintes' : 'Chromatique'}`, ordX + ordW / 2, y + btnH / 2);

    // Bouton Harmonie
    const harmX = x + w - harmW;
    fill(this.showSevenths ? AppAccentBlue : DGTileMinorBg);
    stroke(this.showSevenths ? DGTileRootBorder : DGTileBorder);
    rect(harmX, y, harmW, btnH, radius);
    noStroke();
    fill(AppTextPrimary);
    textSize(rf(DGBtnFont));
    text(`Harmonie : ${this.showSevenths ? 'Accords 7e' : 'Triades'}`, harmX + harmW / 2, y + btnH / 2);

    // Indexation des 7 accords diatoniques
    const diatonic = this.engine.getDiatonicChords(this.showSevenths);
    const diatonicBySlot = new Map();
    for (let item of diatonic) {
      const slotIdx = (item.chord.root.pc - sc.root.pc + 12) % 12;
      diatonicBySlot.set(slotIdx, item);
    }

    const activeChord = this.engine.currentChord;
    const activeAnalysis = this.engine.currentChordAnalysis;

    this.degreeCards = [];
    const cardW = (w - gap * 11) / 12;
    const cardY = y + btnH + ry(1.0);
    const cardH = h - btnH - ry(1.0);

    const slotOrder = this.gridOrderMode === 'fifths'
      ? Array.of(1, 8, 3, 10, 5, 0, 7, 2, 9, 4, 11, 6)
      : Array.of(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11);

    const slotHints = Array.of('1', 'b2', '2', 'b3', '3', '4', '#4', '5', 'b6', '6', 'b7', '7');

    slotOrder.forEach((slot, visualCol) => {
      const cx = x + visualCol * (cardW + gap);
      const diatonicItem = diatonicBySlot.get(slot);
      const isTargetSlot = activeAnalysis && activeAnalysis.chromaticIndex === slot;

      // CAS 1 : Accord ÉTRANGER / EMPRUNT en ORANGE
      if (isTargetSlot && !activeAnalysis.isDiatonic) {
        const chordName = activeChord.getFullName({ latin: this.engine.latin });

        fill(DGTileBorrowBg);
        stroke('#fdba74');
        rect(cx, cardY, cardW, cardH, radius);
        noStroke();

        fill('#ffedd5');
        textSize(rf(1.3));
        textStyle(BOLD);
        textAlign(CENTER, CENTER);
        text("EMPRUNT", cx + cardW / 2, cardY + cardH * 0.16);

        fill(AppTextPrimary);
        textSize(rf(DGRomanFont));
        text(activeAnalysis.roman, cx + cardW / 2, cardY + cardH * 0.48);

        fill(DGChordInk);
        textSize(rf(DGChordFont));
        textStyle(NORMAL);
        text(chordName, cx + cardW / 2, cardY + cardH * 0.78);

        this.degreeCards.push({ x: cx, y: cardY, w: cardW, h: cardH, chord: activeChord });
        return;
      }

      // CAS 2 : Accord DIATONIQUE
      if (diatonicItem) {
        const chordName = diatonicItem.chord.getFullName({ latin: this.engine.latin });
        const isPlaying = isTargetSlot && activeAnalysis.isDiatonic;
        const isMinor = Array.of('min', 'dim', 'min7', 'm7b5', 'dim7').includes(diatonicItem.chord.type);

        this.degreeCards.push({ x: cx, y: cardY, w: cardW, h: cardH, chord: diatonicItem.chord });

        fill(isPlaying ? DGTilePlayingBg : (isMinor ? DGTileMinorBg : DGTileMajorBg));
        stroke(isPlaying ? '#86efac' : (slot === 0 ? DGTileRootBorder : DGTileBorder));
        rect(cx, cardY, cardW, cardH, radius);
        noStroke();

        fill(isPlaying ? AppTextPrimary : (isMinor ? DGRomanMinorInk : DGRomanMajorInk));
        textSize(rf(DGRomanFont));
        textStyle(BOLD);
        textAlign(CENTER, CENTER);
        text(diatonicItem.roman, cx + cardW / 2, cardY + cardH * 0.36);

        fill(isPlaying ? AppTextPrimary : DGChordInk);
        textSize(rf(DGChordFont));
        textStyle(NORMAL);
        text(chordName, cx + cardW / 2, cardY + cardH * 0.70);
      } else {
        fill(DGTileEmptyBg);
        stroke(DGTileBorder);
        rect(cx, cardY, cardW, cardH, radius);
        noStroke();

        fill(DGHintInk);
        textSize(rf(DGHintFont));
        textAlign(CENTER, CENTER);
        text(slotHints.at(slot), cx + cardW / 2, cardY + cardH / 2);
      }
    });

    pop();
  }
}
