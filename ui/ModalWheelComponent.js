// Mini-bouton drapeau Notation : FR (Do Ré Mi) ou EN/INT (C D E)
function drawNotationFlag(engine, flagX, flagY, flagW, flagH) {
  push();
  fill(DGTileMinorBg);
  stroke(DGTileBorder);
  strokeWeight(1);
  rect(flagX, flagY, flagW, flagH, ry(0.7));

  const fx = flagX + 6;
  const fy = flagY + 5;
  const fh = appIsCompact() ? Math.max(0, Math.min(flagH - 10, (flagW - 12) / 2.3)) : flagH - 10;
  const fw = Math.round(fh * 1.6);
  noStroke();
  if (engine.latin) {
    fill('#2563eb'); rect(fx, fy, fw / 3, fh);
    fill('#ffffff'); rect(fx + fw / 3, fy, fw / 3, fh);
    fill('#ef4444'); rect(fx + (2 * fw) / 3, fy, fw / 3, fh);
  } else {
    // Union Jack : fond bleu, diagonales blanche puis rouge, croix orthogonale blanche puis rouge
    drawingContext.save();
    drawingContext.beginPath();
    drawingContext.rect(fx, fy, fw, fh);
    drawingContext.clip();
    fill('#1e3a8a'); rect(fx, fy, fw, fh);
    noFill();
    strokeCap(SQUARE);
    stroke('#ffffff'); strokeWeight(fh * 0.22);
    line(fx, fy, fx + fw, fy + fh); line(fx + fw, fy, fx, fy + fh);
    stroke('#ef4444'); strokeWeight(fh * 0.08);
    line(fx, fy, fx + fw, fy + fh); line(fx + fw, fy, fx, fy + fh);
    stroke('#ffffff'); strokeWeight(fh * 0.36);
    line(fx + fw / 2, fy, fx + fw / 2, fy + fh); line(fx, fy + fh / 2, fx + fw, fy + fh / 2);
    stroke('#ef4444'); strokeWeight(fh * 0.2);
    line(fx + fw / 2, fy, fx + fw / 2, fy + fh); line(fx, fy + fh / 2, fx + fw, fy + fh / 2);
    drawingContext.restore();
    noStroke();
  }
  fill(AppTextSecondary);
  textSize(rf(1.35));
  textStyle(BOLD);
  textAlign(LEFT, CENTER);
  text(engine.latin ? 'Do' : 'C', fx + fw + 4, flagY + flagH / 2);
  pop();
}

class ModalWheelComponent {
  constructor(engine, { x, y, radius } = {}) {
    this.engine = engine;
    this.x = x;
    this.y = y;
    this.radius = radius;
    this.focus = false;

    this._applyRadii();
    this.familyButtons = [];
    this.familyGroups = [
      ['major', 'harmonic_minor', 'melodic_minor'],
      ['pentatonic', 'blues']
    ];
    this.familySelections = this.familyGroups.map(group => group[0]);

    this.lockRotation = false;
    this.lockRoot = false;
    this.lockMode = false;

    this.slots = Array.from({ length: 12 }, (_, slotIdx) => ({
      slotIdx,
      startAngle: -HALF_PI + (slotIdx - 0.5) * (TWO_PI / 12),
      endAngle: -HALF_PI + (slotIdx + 0.5) * (TWO_PI / 12),
      midAngle: -HALF_PI + slotIdx * (TWO_PI / 12)
    }));
  }

  _applyRadii() {
    this.fontScale = this.radius / ry(MWFontReferenceRadius);
    this.rOuter = this.radius;
    this.rMid = this.radius * (MWMidRatio / 100);
    this.rInner = this.radius * (MWInnerRatio / 100);
  }

  _rf(pct) {
    return wheelRf(pct) * this.fontScale;
  }

  static normalRadius() {
    return Math.min(ry(MWRadius), wheelRx(MWCenterX) - wheelRx(DGX),
      wheelRx(PGX) - wheelRx(MWNormalColumnGap) - wheelRx(MWCenterX));
  }

  // Mode agrandi : la roue occupe l'espace libéré à gauche de la grille des accords
  setFocus(focus) {
    this.focus = focus;
    if (focus) {
      this.radius = Math.min(ry(MWFocusRadius), wheelRx(MWFocusMaxRadiusW));
      this.x = wheelRx(DGX) + this.radius;
      this.y = ry(DGY) + ry(0.8) + this.radius;
    } else {
      this.x = wheelRx(MWCenterX);
      this.y = ry(MWCenterY);
      this.radius = ModalWheelComponent.normalRadius();
    }
    this._applyRadii();
  }

  _focusBtnRect() {
    const s = ry(3.3);
    return { x: this.x + this.radius - s * 0.85, y: this.y - this.radius - ry(0.8), w: s, h: s };
  }

  _lockBtnRect() {
    const s = ry(3.3);
    return { x: this._focusBtnRect().x - wheelRx(0.4) - s, y: this.y - this.radius - ry(0.8), w: s, h: s };
  }

  _pcToFifthIndex(pc) {
    return (pc * 7) % 12;
  }

  _getPcAtSlot(slotIdx) {
    const offset = this.lockRotation ? 0 : this._pcToFifthIndex(this.engine.currentScale.root.pc);
    const fifthIdx = (offset + slotIdx) % 12;
    return {
      pc: (fifthIdx * 7) % 12,
      fifthIdx,
      preferFlats: fifthIdx >= 7
    };
  }

  _getModeMappingBySlot() {
    const sc = this.engine.currentScale;
    const map = new Map();
    if (sc.type === 'custom') return map;

    const scaleDef = TheoryData.SCALES[sc.type];
    const numModes = scaleDef.modes.length;
    const baseOffset = this.lockRotation ? 0 : this._pcToFifthIndex(sc.root.pc);

    sc.notes.forEach((note, degreeIdx) => {
      if (degreeIdx >= numModes) return; // Ignore les degrés sans mode associé (ex: Blues)
      const noteFifthIdx = this._pcToFifthIndex(note.pc);
      const slotIdx = (noteFifthIdx - baseOffset + 12) % 12;
      const modeIndex = (sc.mode - 1 + degreeIdx) % numModes;

      map.set(slotIdx, {
        modeIndex,
        modeNumber: modeIndex + 1,
        label: scaleDef.modes.at(modeIndex) || '',
        note
      });
    });

    return map;
  }


  handleMousePressed(mx, my, button = LEFT) {
    const isRightClick = (button === RIGHT || button === 'right' || button === 2);
    const sc = this.engine.currentScale;

    // 0. Bouton d'agrandissement de la roue
    const fb = this._focusBtnRect();
    if (!isRightClick && mx >= fb.x && mx <= fb.x + fb.w && my >= fb.y && my <= fb.y + fb.h) {
      this.setFocus(!this.focus);
      if (typeof redraw === 'function') redraw();
      return true;
    }

    // 1. Bouton cadenas de rotation
    const lb = this._lockBtnRect();
    if (!isRightClick && mx >= lb.x && mx <= lb.x + lb.w && my >= lb.y && my <= lb.y + lb.h) {
      this.lockRotation = !this.lockRotation;
      if (typeof redraw === 'function') redraw();
      return true;
    }

    // 2. Boutons cycliques de familles de gammes
    if (!isRightClick) {
      for (let btn of this.familyButtons) {
        if (mx >= btn.x && mx <= btn.x + btn.w && my >= btn.y && my <= btn.y + btn.h) {
          if (this.lockMode) return true;
          const currentIndex = btn.keys.indexOf(sc.type);
          const key = currentIndex < 0 ? btn.key : btn.keys[(currentIndex + 1) % btn.keys.length];
          const rootName = sc.root.getName({ latin: false, forcedNote: sc.rootLetter });
          this.familySelections[btn.groupIndex] = key;
          this.engine.setScale(rootName, key, 1);
          return true;
        }
      }
    }

    const dx = mx - this.x;
    const dy = my - this.y;
    const dist = Math.hypot(dx, dy);

    if (dist > this.rOuter) return false;

    // 3. Moyeu central (cadenas, flèches, tonique, mode) : zones de clic = géométrie dessinée
    if (dist < this.rInner && !isRightClick) {
      const hub = this._hubLayout();
      const inBox = (cx, cy, hw, hh) => Math.abs(mx - cx) <= hw && Math.abs(my - cy) <= hh;
      const targetType = sc.type === 'custom' ? 'major' : sc.type;
      const maxModes = TheoryData.SCALES[targetType].degrees.length;
      const currentMode = sc.type === 'custom' ? 1 : sc.mode;
      const rootName = () => sc.root.getName({ latin: false, forcedNote: sc.rootLetter });
      const arrowHalf = hub.arrowHalf;

      for (const dir of [-1, 1]) {
        if (!inBox(hub.sideX(dir), hub.rootY, arrowHalf, arrowHalf)) continue;
        if (!this.lockRoot) {
          const newRootPc = (sc.root.pc + dir + 12) % 12;
          const newRootName = Note.fromPC(newRootPc).getName({ latin: false, preferFlats: dir < 0 });
          this.engine.setScale(newRootName, targetType, currentMode);
        }
        return true;
      }

      for (const [arrowY, modeDelta] of [[hub.upY, 1], [hub.downY, -1]]) {
        if (!inBox(this.x, arrowY, arrowHalf, arrowHalf)) continue;
        if (!this.lockMode) {
          const nextMode = ((currentMode - 1 + modeDelta + maxModes) % maxModes) + 1;
          this.engine.setScale(rootName(), targetType, nextMode);
        }
        return true;
      }

      if (inBox(hub.rowX, hub.rootY, hub.rowHalfW, hub.rowHalfH)) {
        this.lockRoot = !this.lockRoot;
        if (typeof redraw === 'function') redraw();
        return true;
      }
      if (inBox(hub.rowX, hub.modeY, hub.rowHalfW, hub.rowHalfH)) {
        this.lockMode = !this.lockMode;
        if (typeof redraw === 'function') redraw();
        return true;
      }
      return true;
    }

    let angle = Math.atan2(dy, dx) + HALF_PI + (TWO_PI / 24);
    angle = ((angle % TWO_PI) + TWO_PI) % TWO_PI;
    const slotIdx = Math.floor(angle / (TWO_PI / 12));
    const slotInfo = this._getPcAtSlot(slotIdx);

    // 4. Anneau extérieur (Notes)
    if (dist >= this.rMid) {
      if (isRightClick) {
        if (!this.lockMode) this._toggleNoteInScale(slotInfo.pc);
        return true;
      }
      if (this.lockRoot) return true;

      const modeMap = this._getModeMappingBySlot();
      if (!this.lockMode && modeMap.has(slotIdx)) {
        const target = modeMap.get(slotIdx);
        const newRootName = target.note.getName({ latin: false, forcedNote: target.note.forcedNote });
        this.engine.setScale(newRootName, sc.type, target.modeNumber);
        return true;
      }

      const newRootName = Note.fromPC(slotInfo.pc).getName({ latin: false, preferFlats: slotInfo.preferFlats });
      const targetType = sc.type === 'custom' ? 'major' : sc.type;
      const targetMode = sc.type === 'custom' ? 1 : sc.mode;
      this.engine.setScale(newRootName, targetType, targetMode);
      return true;
    }

    // 5. Anneau intérieur (Modes)
    if (!isRightClick && !this.lockMode) {
      const modeMap = this._getModeMappingBySlot();
      if (modeMap.has(slotIdx)) {
        const target = modeMap.get(slotIdx);
        const rootName = sc.root.getName({ latin: false, forcedNote: sc.rootLetter });
        this.engine.setScale(rootName, sc.type, target.modeNumber);
        return true;
      }
    }

    return false;
  }

  _toggleNoteInScale(targetPc) {
    const sc = this.engine.currentScale;
    if (targetPc === sc.root.pc) return;

    const currentPcs = sc.notes.map(n => n.pc);
    const idx = currentPcs.indexOf(targetPc);
    if (idx !== -1) currentPcs.splice(idx, 1);
    else currentPcs.push(targetPc);

    const sortedPcs = currentPcs.sort((a, b) => ((a - sc.root.pc + 12) % 12) - ((b - sc.root.pc + 12) % 12));
    const rootName = sc.root.getName({ latin: false, forcedNote: sc.rootLetter });
    const intervals = sortedPcs.map(pc => new Interval((pc - sc.root.pc + 12) % 12, null));
    const updatedScale = new Scale(rootName, intervals, { rootLetter: sc.rootLetter });

    if (updatedScale.type !== 'custom') {
      this.engine.setScale(rootName, updatedScale.type, updatedScale.mode);
    } else {
      this.engine.setCustomScale(updatedScale);
    }
  }
  _drawPadlock(cx, cy, isLocked, activeColor = MWLockActiveInk) {
    const s = Math.max(1, wheelRf(1.0) / 10);
    drawPadlock(cx, cy, isLocked, s, activeColor);
  }

  // Géométrie du moyeu, partagée par le dessin et les zones de clic
  _hubLayout() {
    const r = this.rInner;
    return {
      rootY: this.y - r * 0.38,
      upY: this.y,
      modeY: this.y + r * 0.4,
      downY: this.y + r * 0.8,
      lockX: this.x - r * 0.42,
      textX: this.x + r * 0.08,
      textW: r * 0.8,
      rowX: this.x - r * 0.06,
      rowHalfW: r * 0.56,
      rowHalfH: r * 0.17,
      arrowHalf: r * 0.18,
      sideX: dir => this.x + dir * r * 0.76
    };
  }

  _fitHubText(str, size, maxWidth) {
    textSize(size);
    textStyle(NORMAL);
    const w = textWidth(str);
    if (w > maxWidth) textSize(size * maxWidth / w);
  }

  draw() {
    push();

    const sc = this.engine.currentScale;
    const activeChord = this.engine.currentChord;
    const activeAnalysis = this.engine.currentChordAnalysis;
    const modeMap = this._getModeMappingBySlot();
    const soundingPcs = new Set(Array.from(this.engine.activeNotes.keys())
      .filter(k => typeof k === 'number')
      .map(k => k % 12));

    // Bouton agrandir / réduire (icône double carré / petit rectangle)
    const fb = this._focusBtnRect();
    fill(this.focus ? AppAccentBlue : DGTileMinorBg);
    stroke(this.focus ? DGTileRootBorder : DGTileBorder);
    strokeWeight(1);
    rect(fb.x, fb.y, fb.w, fb.h);
    noFill();
    stroke(AppTextPrimary);
    strokeWeight(1.5);
    const ic = Math.min(fb.w, fb.h) * 0.32;
    const icx = fb.x + fb.w / 2;
    const icy = fb.y + fb.h / 2;
    if (this.focus) {
      rect(icx - ic * 0.8, icy - ic * 0.4, ic * 1.6, ic * 0.8);
    } else {
      rect(icx - ic * 0.5, icy - ic * 0.2, ic, ic);
      rect(icx - ic * 0.2, icy - ic * 0.5, ic, ic);
    }

    // Bouton cadenas de rotation du cadran
    const lb = this._lockBtnRect();
    fill(this.lockRotation ? '#78350f' : DGTileMinorBg);
    stroke(this.lockRotation ? MWLockActiveInk : DGTileBorder);
    strokeWeight(1);
    rect(lb.x, lb.y, lb.w, lb.h);
    this._drawPadlock(lb.x + lb.w / 2, lb.y + lb.h / 2, this.lockRotation, MWLockActiveInk);
    noStroke();

    // 1. ANNEAU EXTÉRIEUR & 2. ANNEAU INTÉRIEUR
    for (let slot of this.slots) {
      const slotInfo = this._getPcAtSlot(slot.slotIdx);
      const inScaleNote = sc.notes.find(n => n.pc === slotInfo.pc);
      const isRoot = slotInfo.pc === sc.root.pc;
      const isPlayingChordRoot = activeChord && activeChord.root.pc === slotInfo.pc;
      const isSounding = !activeChord && soundingPcs.has(slotInfo.pc);

      if (isPlayingChordRoot) {
        fill(activeAnalysis?.isDiatonic ? MWPlayingDiatBg : MWPlayingBorrowBg);
      } else if (isSounding) {
        fill(inScaleNote ? '#e0f2fe' : '#cbd5e1');
      } else if (inScaleNote) {
        fill(MWScaleTileBg);
      } else {
        fill(MWOutTileBg);
      }

      stroke(inScaleNote ? AppAccentCyan : '#263042');
      strokeWeight(inScaleNote ? 1.8 : 1);
      arc(this.x, this.y, this.rOuter * 2, this.rOuter * 2, slot.startAngle, slot.endAngle, PIE);

      if (modeMap.has(slot.slotIdx)) {
        const modeEntry = modeMap.get(slot.slotIdx);
        const isCurrentMode = isRoot;

        fill(isCurrentMode ? MWModeActiveBg : MWModeIdleBg);
        stroke(isCurrentMode ? DGTileRootBorder : DGTileBorder);
        strokeWeight(isCurrentMode ? 1.8 : 1.2);
        arc(this.x, this.y, this.rMid * 2, this.rMid * 2, slot.startAngle, slot.endAngle, PIE);

        noStroke();
        const rMode = (this.rMid + this.rInner) / 2;
        const mx = this.x + Math.cos(slot.midAngle) * rMode;
        const my = this.y + Math.sin(slot.midAngle) * rMode;

        fill(isCurrentMode ? AppTextPrimary : (this.lockMode ? AppTextMuted : DGRomanMinorInk));
        textSize(this._rf(MWModeFont));
        textStyle(isCurrentMode ? BOLD : NORMAL);
        textLeading(this._rf(MWModeFont) * 1.1);
        rectMode(CENTER);
        textAlign(CENTER, CENTER);
        text(formatMusicNotation(TheoryData.shortMode(modeEntry.label)), mx, my, (this.rMid - this.rInner) * 1.35, (this.rMid - this.rInner) * 0.85);
        rectMode(CORNER);
      } else {
        fill(15, 18, 25);
        noStroke();
        arc(this.x, this.y, this.rMid * 2, this.rMid * 2, slot.startAngle, slot.endAngle, PIE);
      }

      noStroke();
      textAlign(CENTER, CENTER);
      const rText = (this.rOuter + this.rMid) / 2 - ry(0.8);
      const tx = this.x + Math.cos(slot.midAngle) * rText;
      const ty = this.y + Math.sin(slot.midAngle) * rText;

      let label;
      if (inScaleNote) {
        label = inScaleNote.getName({ latin: this.engine.latin, forcedNote: inScaleNote.forcedNote });
      } else {
        label = Note.fromPC(slotInfo.pc).getName({ latin: this.engine.latin, preferFlats: slotInfo.preferFlats });
        if (slotInfo.fifthIdx === 6) label = this.engine.latin ? 'Fa#/Solb' : 'F#/Gb';
      }

      fill(isPlayingChordRoot ? AppTextPrimary : (isSounding ? '#0f172a' : (inScaleNote ? '#e0f2fe' : AppTextMuted)));
      textSize(label.length > 4 ? this._rf(MWNoteEnharmFont) : this._rf(MWNoteFont));
      textStyle(isRoot || inScaleNote ? NORMAL : NORMAL);
      text(formatMusicNotation(label), tx, ty);

      if (inScaleNote) {
        const degIdx = sc.notes.indexOf(inScaleNote);
        const degLabel = sc.degrees.at(degIdx);
        const rDeg = this.rOuter - ry(1.2);
        const dx = this.x + Math.cos(slot.midAngle) * rDeg;
        const dy = this.y + Math.sin(slot.midAngle) * rDeg;
        textSize(this._rf(MWDegreeFont));
        textStyle(NORMAL);
        if (isRoot) {
          fill(AppAccentRed);
          circle(dx, dy, this._rf(MWDegreeFont) * 1.6);
        }
        fill(isRoot ? AppTextPrimary : (isSounding ? '#0369a1' : '#7dd3fc'));
        text(formatMusicNotation(degLabel), dx, dy);
      }
    }
    // Arc doré entre relatif majeur et relatif mineur
    this._drawRelativeArc(modeMap);

    // 3. MOYEU CENTRAL
    fill(MWHubBg);
    stroke('#475569');
    strokeWeight(2);
    circle(this.x, this.y, this.rInner * 2);
    noStroke();

    const rootName = sc.root.getName({ latin: this.engine.latin, forcedNote: sc.rootLetter });
    const modeLabel = sc.type === 'custom' ? 'Libre' : sc.modeLabel;
    const hub = this._hubLayout();

    textAlign(CENTER, CENTER);
    textStyle(NORMAL);

    // Flèches Haut / Bas (Modes)
    fill(this.lockMode ? 65 : AppAccentCyan);
    textSize(this._rf(1.8));
    text('▲', this.x, hub.upY);
    text('▼', this.x, hub.downY);

    // Flèches Gauche / Droite (Tonique), à hauteur de la tonique
    fill(this.lockRoot ? 65 : AppAccentGold);
    text('◀', hub.sideX(-1), hub.rootY);
    text('▶', hub.sideX(1), hub.rootY);

    // Tonique (grande) : cadenas devant, nom centré
    this._drawPadlock(hub.lockX, hub.rootY, this.lockRoot, MWLockActiveInk);
    fill(this.lockRoot ? MWLockActiveInk : AppTextPrimary);
    this._fitHubText(formatMusicNotation(rootName), this._rf(MWHubTitleFont) * 1.7, hub.textW);
    text(formatMusicNotation(rootName), hub.textX, hub.rootY);

    // Mode : cadenas devant, nom centré
    this._drawPadlock(hub.lockX, hub.modeY, this.lockMode, AppAccentCyan);
    fill(this.lockMode ? AppAccentCyan : DGRomanMinorInk);
    this._fitHubText(formatMusicNotation(modeLabel), this._rf(MWHubSubFont), hub.textW);
    text(formatMusicNotation(modeLabel), hub.textX, hub.modeY);
    // 4. SÉLECTEUR DE GAMMES PRÊTES À L'EMPLOI
    this._drawFamilySelector();

    fill(AppTextMuted);
    textSize(wheelRf(1.45));
    textStyle(NORMAL);
    textAlign(CENTER, CENTER);
    text("Clic centre : verrouiller Tonique / Mode  •  Clic droit : +/- Note", this.x, this.y + this.radius + ry(MWHintOffset));

    pop();
  }

  _drawRelativeArc(modeMap) {
    const sc = this.engine.currentScale;
    if (sc.type === 'custom') return;

    const maxModes = TheoryData.SCALES[sc.type].degrees.length;
    if (maxModes < 5) return;
    const minorModeNum = maxModes === 7 ? 6 : 5;

    let slotMaj = null;
    let slotMin = null;

    for (const [slotIdx, entry] of modeMap.entries()) {
      if (entry.modeNumber === 1) slotMaj = this.slots.at(slotIdx);
      if (entry.modeNumber === minorModeNum) slotMin = this.slots.at(slotIdx);
    }

    if (!slotMaj || !slotMin) return;

    const rArc = this.rInner + 3.5;
    let startA = slotMaj.midAngle;
    let endA = slotMin.midAngle;
    if (endA < startA) endA += TWO_PI;

    noFill();
    stroke(MWRelativeArcInk);
    strokeWeight(2);
    arc(this.x, this.y, rArc * 2, rArc * 2, startA, endA);

    fill(MWRelativeArcInk);
    noStroke();
    circle(this.x + Math.cos(startA) * rArc, this.y + Math.sin(startA) * rArc, 4.5);
    circle(this.x + Math.cos(endA) * rArc, this.y + Math.sin(endA) * rArc, 4.5);
  }

  // Boutons de familles dans les coins libres sous le cercle
  _drawFamilySelector() {
    const btnH = ry(MWFamilyBtnH);
    const top = this.y + this.radius - btnH;
    const dy = Math.max(0, top - this.y);
    const half = dy >= this.radius ? 0 : Math.sqrt(this.radius * this.radius - dy * dy);
    const btnW = Math.max(0, this.radius - half - wheelRx(MWFamilyBtnMargin));
    this.familyButtons = [];
    this.familyGroups.forEach((keys, groupIndex) => {
      const currentType = this.engine.currentScale.type;
      if (keys.includes(currentType)) this.familySelections[groupIndex] = currentType;
      const key = this.familySelections[groupIndex];
      const isSelected = currentType === key;
      const bx = groupIndex === 0 ? this.x - this.radius : this.x + this.radius - btnW;

      fill(isSelected ? MWModeActiveBg : MWModeIdleBg);
      stroke(isSelected ? DGTileRootBorder : DGTileBorder);
      strokeWeight(1);
      rect(bx, top, btnW, btnH, ry(0.6));

      noStroke();
      fill(this.lockMode ? AppTextMuted : (isSelected ? AppTextPrimary : AppTextSecondary));
      textStyle(isSelected ? BOLD : NORMAL);
      const label = TheoryData.SCALES[key].shortLabel || TheoryData.SCALES[key].label;
      const baseSize = wheelRf(MWFamilyFont);
      textSize(baseSize);
      textSize(Math.min(baseSize, baseSize * Math.max(0, btnW - wheelRx(MWFamilyBtnMargin)) / textWidth(label)));
      textAlign(CENTER, CENTER);
      text(label, bx + btnW / 2, top + btnH / 2);

      this.familyButtons.push({ groupIndex, keys, key, x: bx, y: top, w: btnW, h: btnH });
    });
  }
}
