class DegreesGridComponent {
  constructor(engine) {
    this.engine = engine;
    this.showSevenths = DGSeventhsDefault;
    this.gridOrderMode = DGOrderDefault;
    this.degreeCards = [];
    this.zoomedCard = null;
    this.compact = false;
    this.columnX = rx(PGX);
    this.columnW = rx(PGW);
  }

  _fontScale() {
    return this.compact ? this.columnW / rx(DGW) : 1;
  }

  _bounds() {
    return this.compact
      ? { x: this.columnX, y: ry(DGY), w: this.columnW, h: ry(DGH) }
      : { x: rx(DGX), y: ry(DGY), w: rx(DGW), h: ry(DGH) };
  }

  _headerLayout(x, w) {
    const gap = rx(DGTileGap);
    const harmW = rx(DGHarmonyBtnW);
    const ordW = rx(DGOrderBtnW);
    const flagW = appIsCompact() ? Math.max(rx(4.2), ry(DGHeaderH) * 1.1) : rx(4.2);
    const harmX = x + w - harmW;
    const ordX = harmX - gap - ordW;
    const flagX = ordX - gap - flagW;
    return { gap, harmW, ordW, flagW, harmX, ordX, flagX };
  }

  containsPoint(mx, my) {
    const { x, y, w, h } = this._bounds();
    const zoom = DGZoomFactor;
    const card = this.zoomedCard;
    return (mx >= x && mx <= x + w && my >= y && my <= y + h) || Boolean(card &&
      mx >= card.x - card.w * (zoom - 1) / 2 && mx <= card.x + card.w * (zoom + 1) / 2 &&
      my >= card.y - card.h * (zoom - 1) / 2 && my <= card.y + card.h * (zoom + 1) / 2);
  }

  handleMousePressed(mx, my) {
    const { x, y, w, h } = this._bounds();

    const zoom = DGZoomFactor;
    const zoomedBounds = this.zoomedCard && {
      x: this.zoomedCard.x - this.zoomedCard.w * (zoom - 1) / 2,
      y: this.zoomedCard.y - this.zoomedCard.h * (zoom - 1) / 2,
      w: this.zoomedCard.w * zoom,
      h: this.zoomedCard.h * zoom
    };
    const inGrid = mx >= x && mx <= x + w && my >= y && my <= y + h;
    const inZoomedCard = zoomedBounds &&
      mx >= zoomedBounds.x && mx <= zoomedBounds.x + zoomedBounds.w &&
      my >= zoomedBounds.y && my <= zoomedBounds.y + zoomedBounds.h;
    if (!inGrid && !inZoomedCard) return null;
    if (inZoomedCard) return { handled: true, chord: this.zoomedCard.chord, card: this.zoomedCard, zoom };

    const btnH = ry(DGHeaderH);
    const { harmW, ordW, flagW, harmX, ordX, flagX } = this._headerLayout(x, w);

    // 0. Bouton drapeau Notation (à gauche des boutons Ordre / Accords)
    if (mx >= flagX && mx <= flagX + flagW && my >= y && my <= y + btnH) {
      this.engine.setLatin(!this.engine.latin);
      return { handled: true };
    }

    // 1. Bouton Ordre : Cycle des quintes vs Chromatique
    if (mx >= ordX && mx <= ordX + ordW && my >= y && my <= y + btnH) {
      this.gridOrderMode = this.gridOrderMode === 'fifths' ? 'chromatic' : 'fifths';
      if (typeof redraw === 'function') redraw();
      return { handled: true };
    }

    // 2. Bouton Triades / Accords 7e
    if (mx >= harmX && mx <= harmX + harmW && my >= y && my <= y + btnH) {
      this.showSevenths = !this.showSevenths;
      if (typeof redraw === 'function') redraw();
      return { handled: true };
    }

    // 3. Clic sur une tuile de degré -> retourne l'accord cliqué
    for (let card of this.degreeCards) {
      if (mx >= card.x && mx <= card.x + card.w && my >= card.y && my <= card.y + card.h) {
        return { handled: true, chord: card.chord, card, zoom: 1 };
      }
    }

    return null;
  }

  draw() {
    push();
    const { x, y, w, h } = this._bounds();

    const btnH = ry(DGHeaderH);
    const { harmW, ordW, flagW, harmX, ordX, flagX, gap } = this._headerLayout(x, w);
    const radius = ry(DGTileRadius);

    const sc = this.engine.currentScale;
    const rootName = sc.root.getName({ latin: this.engine.latin, forcedNote: sc.rootLetter });

    // Titre de la gamme active
    fill(AppAccentCyan);
    textSize(rf(DGRomanFont));
    textStyle(BOLD);
    textAlign(LEFT, CENTER);
    const title = formatMusicNotation(TheoryData.SCALES[sc.type]?.fullLabel || sc.modeLabel);
    if (appIsCompact()) textSize(Math.min(textSize(), textSize() * Math.max(0, flagX - gap - x) / textWidth(title)));
    text(title, x, y + btnH / 2);

    // Drapeau Notation + bouton Ordre
    drawNotationFlag(this.engine, flagX, y, flagW, btnH);
    fill(DGTileMinorBg);
    stroke(DGTileBorder);
    rect(ordX, y, ordW, btnH, radius);
    noStroke();
    fill(AppAccentCyan);
    textSize(rf(DGBtnFont));
    textStyle(NORMAL);
    textAlign(CENTER, CENTER);
    const orderLabel = `${appIsCompact() ? '' : '⮁ : '}${this.gridOrderMode === 'fifths' ? 'Harmonique' : 'Mélodique'}`;
    if (appIsCompact()) textSize(Math.min(textSize(), textSize() * Math.max(0, ordW - 4) / textWidth(orderLabel)));
    text(orderLabel, ordX + ordW / 2, y + btnH / 2);

    // Bouton Accords
    fill(this.showSevenths ? AppAccentBlue : DGTileMinorBg);
    stroke(this.showSevenths ? DGTileRootBorder : DGTileBorder);
    rect(harmX, y, harmW, btnH, radius);
    noStroke();
    fill(AppTextPrimary);
    textSize(rf(DGBtnFont));
    const harmonyMode = sc.type === 'pentatonic'
      ? (this.showSevenths ? '4 sons' : '3 sons')
      : (this.showSevenths ? '7ème' : 'Triades');
    const harmonyLabel = `${appIsCompact() ? '' : 'Accords : '}${harmonyMode}`;
    if (appIsCompact() || sc.type === 'pentatonic') fitTextToWidth(harmonyLabel, harmW - 4);
    text(harmonyLabel, harmX + harmW / 2, y + btnH / 2);

    // Indexation des 7 accords diatoniques
    const diatonic = this.engine.getDiatonicChords(this.showSevenths);
    const diatonicBySlot = new Map();
    for (let item of diatonic) {
      const slotIdx = (item.chord.root.pc - sc.root.pc + 12) % 12;
      diatonicBySlot.set(slotIdx, item);
    }

    // Harmonisation de l'autre famille (tétrades en mode triades et inversement)
    const otherBySlot = new Map();
    for (let item of this.engine.getDiatonicChords(!this.showSevenths)) {
      otherBySlot.set((item.chord.root.pc - sc.root.pc + 12) % 12, item);
    }

    const activeChord = this.engine.currentChord;
    const activeAnalysis = this.engine.currentChordAnalysis;

    this.degreeCards = [];
    this.zoomedCard = null;
    const cardY = y + btnH + ry(1.0);
    const cardH = h - btnH - ry(1.0);

    const slotOrder = this.gridOrderMode === 'fifths'
      ? Array.of(1, 8, 3, 10, 5, 0, 7, 2, 9, 4, 11, 6)
      : Array.of(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11);

    const slotHints = Array.of('1', 'b2', '2', 'b3', '3', '4', '#4', '5', 'b6', '6', 'b7', '7');

    textSize(rf(DGHintFont * this._fontScale()));
    const hintWidth = Math.max(...slotHints.map(hint => textWidth(formatMusicNotation(hint)))) + DGCompactHintPad;
    const referenceWidth = appReferenceWidth();
    const referenceGridW = this.compact
      ? referenceRightColumnWidth(true)
      : Math.round(referenceWidth * DGW / 100);
    const referenceGap = Math.round(referenceWidth * DGTileGap / 100);
    const targetWidth = Math.max(0, (referenceGridW - referenceGap * 11) / 12);
    const widths = appIsCompact()
      ? compactSlotWidths(w, gap, slotOrder.map(slot => !diatonicBySlot.has(slot)), hintWidth, targetWidth)
      : slotOrder.map(() => (w - gap * 11) / 12);
    const fullWidth = Math.max(...widths);
    let cx = x;
    slotOrder.forEach((slot, visualCol) => {
      const cardW = widths[visualCol];
      const cardX = cx;
      cx += cardW + gap;
      const overlayX = cardW < fullWidth
        ? Math.max(x + fullWidth * (DGZoomFactor - 1) / 2,
          Math.min(x + w - fullWidth * (DGZoomFactor + 1) / 2, cardX + (cardW - fullWidth) / 2))
        : cardX;
      let diatonicItem = diatonicBySlot.get(slot);
      const isTargetSlot = activeAnalysis && activeAnalysis.chromaticIndex === slot;

      // Accord prévu de l'autre famille (ex. tétrade jouée en mode triades) : la tuile affiche cet accord
      if (isTargetSlot && activeAnalysis.isDiatonic && (!diatonicItem || diatonicItem.chord.type !== activeChord.type ||
          diatonicItem.chord.omittedFifth !== activeChord.omittedFifth)) {
        const alt = otherBySlot.get(slot);
        if (alt && alt.chord.type === activeChord.type && alt.chord.omittedFifth === activeChord.omittedFifth) diatonicItem = alt;
      }
      // Accord diatonique non harmonisé (sus2, sus4, add9...) : la tuile affiche l'accord joué
      if (isTargetSlot && activeAnalysis.isDiatonic && (!diatonicItem || diatonicItem.chord.type !== activeChord.type ||
          diatonicItem.chord.omittedFifth !== activeChord.omittedFifth)) {
        diatonicItem = { chord: activeChord, roman: activeAnalysis.roman };
      }

      // CAS 1 : Accord ÉTRANGER / EMPRUNT en ORANGE
      if (isTargetSlot && !activeAnalysis.isDiatonic) {
        const card = {
          x: overlayX, y: cardY, w: fullWidth, h: cardH, chord: activeChord,
          roman: activeAnalysis.roman, borrowed: true
        };
        this.degreeCards.push(card);
        this.zoomedCard = card;
        if (cardW === fullWidth) this._drawChordCard(card, radius);
        return;
      }

      // CAS 2 : Accord DIATONIQUE
      if (diatonicItem) {
        const isPlaying = isTargetSlot && activeAnalysis.isDiatonic;
        const isMinor = diatonicItem.chord.type.startsWith('min') || Array.of('dim', 'm7b5', 'dim7').includes(diatonicItem.chord.type);

        const card = {
          x: isPlaying ? overlayX : cardX, y: cardY, w: isPlaying ? fullWidth : cardW, h: cardH, chord: diatonicItem.chord,
          roman: diatonicItem.roman, isPlaying, isMinor, isRoot: slot === 0
        };
        this.degreeCards.push(card);
        if (!isPlaying || cardW === fullWidth) this._drawChordCard(card, radius);
        if (isPlaying) this.zoomedCard = card;
      } else {
        fill(DGTileEmptyBg);
        stroke(DGTileBorder);
        rect(cardX, cardY, cardW, cardH, radius);
        noStroke();

        fill(DGHintInk);
        textSize(rf(DGHintFont * this._fontScale()));
        textAlign(CENTER, CENTER);
        text(formatMusicNotation(slotHints.at(slot)), cardX + cardW / 2, cardY + cardH / 2);
      }
    });

    pop();
  }

  _drawChordCard(card, radius) {
    const { x, y, w, h, chord } = card;
    const chordName = chord.getFullName({ latin: this.engine.latin });
    const roman = formatMusicNotation(card.roman);

    if (card.borrowed) {
      fill(DGTileBorrowBg);
      stroke('#fdba74');
      rect(x, y, w, h, radius);
      noStroke();

      fill('#ffedd5');
      textSize(rf(1.3 * this._fontScale()));
      textStyle(NORMAL);
      textAlign(CENTER, CENTER);
      text("EMPRUNT", x + w / 2, y + h * 0.12);

      fill(AppTextPrimary);
      textSize(romanTextSize(roman, DGRomanFont * this._fontScale()));
      textStyle(BOLD);
      if (appIsCompact() || this.engine.currentScale.type === 'pentatonic') fitTextToWidth(roman, w - 4);
      drawRomanText(roman, x + w / 2, y + h * 0.48);

      fill(DGChordInk);
      textSize(rf(DGChordFont * this._fontScale()));
      textStyle(NORMAL);
      if (appIsCompact() || this.engine.currentScale.type === 'pentatonic') fitTextToWidth(formatMusicNotation(chordName), w - 4);
      text(formatMusicNotation(chordName), x + w / 2, y + h * 0.78);
      return;
    }

    fill(card.isPlaying ? DGTilePlayingBg : (card.isMinor ? DGTileMinorBg : DGTileMajorBg));
    stroke(card.isPlaying ? '#86efac' : (card.isRoot ? DGTileRootBorder : DGTileBorder));
    rect(x, y, w, h, radius);
    noStroke();

    fill(card.isPlaying ? AppTextPrimary : (card.isMinor ? DGRomanMinorInk : DGRomanMajorInk));
    textSize(romanTextSize(roman, DGRomanFont * this._fontScale()));
    textStyle(BOLD);
    textAlign(CENTER, CENTER);
    if (appIsCompact()) fitTextToWidth(roman, w - 4);
    drawRomanText(roman, x + w / 2, y + h * 0.36);

    fill(card.isPlaying ? AppTextPrimary : DGChordInk);
    textSize(rf(DGChordFont * this._fontScale()));
    textStyle(NORMAL);
    if (appIsCompact()) fitTextToWidth(formatMusicNotation(chordName), w - 4);
    text(formatMusicNotation(chordName), x + w / 2, y + h * 0.70);
  }

  drawZoomedCard() {
    if (!this.zoomedCard) return;

    const zoom = DGZoomFactor;
    const { x, y, w, h } = this.zoomedCard;
    const radius = ry(DGTileRadius);

    push();
    translate(x + w / 2, y + h / 2);
    scale(zoom);
    translate(-(x + w / 2), -(y + h / 2));
    this._drawChordCard(this.zoomedCard, radius);
    pop();
  }
}
