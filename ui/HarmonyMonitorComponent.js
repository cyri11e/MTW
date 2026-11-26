class HarmonyMonitorComponent {
  constructor(engine) {
    this.engine = engine;
  }

  handleMousePressed(mx, my) {
    const x = rx(HMX);
    const y = ry(HMY);
    const w = rx(HMW);
    const btnW = rx(HMClearBtnW);
    const btnH = ry(HMClearBtnH);
    const pad = rx(1.2);

    const btnX = x + w - btnW - pad;
    const btnY = y + ry(1.8);

    if (mx >= btnX && mx <= btnX + btnW && my >= btnY && my <= btnY + btnH) {
      this.engine.clearNotes();
      return true;
    }
    return false;
  }

  draw() {
    push();
    const x = rx(HMX);
    const y = ry(HMY);
    const w = rx(HMW);
    const h = ry(HMH);
    const radius = ry(HMPanelRadius);
    const padX = rx(1.5);

    fill(AppPanelBg);
    stroke(AppPanelBorder);
    rect(x, y, w, h, radius);
    noStroke();

    // Bouton Effacer notes
    const btnW = rx(HMClearBtnW);
    const btnH = ry(HMClearBtnH);
    const btnX = x + w - btnW - rx(1.2);
    const btnY = y + ry(1.8);

    fill(HMClearBtnBg);
    rect(btnX, btnY, btnW, btnH, radius);
    fill(AppTextPrimary);
    textSize(rf(1.65));
    textAlign(CENTER, CENTER);
    text("Effacer notes", btnX + btnW / 2, btnY + btnH / 2);
    textAlign(LEFT, BASELINE);

    // Ligne 1 : Notes actives
    const activeLabels = Array.from(this.engine.activeNotes.values())
      .sort((a, b) => a.midi - b.midi)
      .map(n => this.engine.spellNote(n, { includeOctave: true }));

    fill(AppTextSecondary);
    textSize(rf(HMNotesFont));
    text(`Notes (${activeLabels.length}) : ${activeLabels.length > 0 ? activeLabels.join(' , ') : 'Aucune'}`, x + padX, y + h * 0.29);

    // Ligne 2 & 3 : Accord / Intervalle & Fonction harmonique
    const chord = this.engine.currentChord;
    const analysis = this.engine.currentChordAnalysis;
    const interval = this.engine.currentInterval;

    if (chord && analysis) {
      const chordName = chord.getFullName({ latin: this.engine.latin });
      const invText = chord.inversion > 0 ? ` (Renv. ${chord.inversion})` : '';

      fill(analysis.isDiatonic ? HMDiatonicInk : HMBorrowInk);
      textSize(rf(HMChordFont));
      textStyle(BOLD);
      text(`[ ${analysis.roman} ]  ${chordName} — ${chord.label}${invText}`, x + padX, y + h * 0.60);

      fill(analysis.isDiatonic ? '#86efac' : '#fdba74');
      textSize(rf(HMFunctionFont));
      textStyle(NORMAL);
      text(`${analysis.functionName}   |   Degrés : [${chord.degrees.join(', ')}]`, x + padX, y + h * 0.84);
    } else if (interval) {
      fill(HMIntervalInk);
      textSize(rf(HMChordFont));
      textStyle(BOLD);
      text(`${interval.labelFr} (${interval.name}) — ${interval.semitones} demi-tons [${interval.toDegree()}]`, x + padX, y + h * 0.66);
    } else {
      fill(AppTextMuted);
      textSize(rf(HMFunctionFont));
      textStyle(ITALIC);
      text("Glissez un degré dans la timeline ou appuyez sur Espace / Sustain après avoir joué un accord...", x + padX, y + h * 0.66);
    }

    pop();
  }
}
