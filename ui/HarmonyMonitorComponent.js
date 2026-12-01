class HarmonyMonitorComponent {
  constructor(engine) {
    this.engine = engine;
  }

  draw() {
    push();
    const x = this.x ?? rx(HMX);
    const compact = appIsCompact();
    const y = ry(compact ? HMCompactY : HMY);
    const w = this.width ?? rx(HMW);
    const h = ry(HMH);
    const radius = ry(HMPanelRadius);
    const padX = rx(1.5);

    // fill(AppPanelBg);
    // stroke(AppPanelBorder);
    // rect(x, y, w, h, radius);
    // noStroke();

    textAlign(LEFT, BASELINE);

    // Ligne 1 : Notes actives
    const activeLabels = Array.from(this.engine.activeNotes.values())
      .sort((a, b) => a.midi - b.midi)
      .map(n => this.engine.spellNote(n, { includeOctave: true }));

    if (activeLabels.length > 0) {
      fill(AppTextSecondary);
      textSize(rf(HMNotesFont));
      const label = formatMusicNotation(`${activeLabels.join(' , ')}`);
      if (compact) textSize(Math.min(textSize(), textSize() * Math.max(0, w - padX * 2) / textWidth(label)));
      text(label, x + padX, y + h * (compact ? 0.18 : 0.29));
    }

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
      const label = formatMusicNotation(`[ ${analysis.roman} ]  ${chordName} — ${chord.label}${invText}`);
      if (compact) textSize(Math.min(textSize(), textSize() * Math.max(0, w - padX * 2) / textWidth(label)));
      text(label, x + padX, y + h * (compact ? 0.46 : 0.60));

      fill(analysis.isDiatonic ? '#86efac' : '#fdba74');
      textSize(rf(HMFunctionFont));
      textStyle(NORMAL);
      const functionLabel = formatMusicNotation(compact ? analysis.functionName : `${analysis.functionName}   |   Degrés : [${chord.degrees.join(', ')}]`);
      if (compact) textSize(Math.min(textSize(), textSize() * Math.max(0, w - padX * 2) / textWidth(functionLabel)));
      text(functionLabel, x + padX, y + h * (compact ? 0.70 : 0.84));
      if (compact) {
        const degrees = formatMusicNotation(`Degrés : [${chord.degrees.join(', ')}]`);
        fitTextToWidth(degrees, w - padX * 2);
        text(degrees, x + padX, y + h * 0.94);
      }
    } else if (interval) {
      fill(HMIntervalInk);
      textSize(rf(HMChordFont));
      textStyle(BOLD);
      const label = formatMusicNotation(`${interval.labelFr} (${interval.name}) — ${interval.semitones} demi-tons [${interval.toDegree()}]`);
      if (compact) textSize(Math.min(textSize(), textSize() * Math.max(0, w - padX * 2) / textWidth(label)));
      text(label, x + padX, y + h * 0.66);
    }

    pop();
  }
}
