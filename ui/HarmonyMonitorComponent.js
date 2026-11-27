class HarmonyMonitorComponent {
  constructor(engine) {
    this.engine = engine;
  }

  draw() {
    push();
    const x = rx(HMX);
    const y = ry(HMY);
    const w = rx(HMW);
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
      text(formatMusicNotation(`Notes (${activeLabels.length}) : ${activeLabels.join(' , ')}`), x + padX, y + h * 0.29);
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
      text(formatMusicNotation(`[ ${analysis.roman} ]  ${chordName} — ${chord.label}${invText}`), x + padX, y + h * 0.60);

      fill(analysis.isDiatonic ? '#86efac' : '#fdba74');
      textSize(rf(HMFunctionFont));
      textStyle(NORMAL);
      text(formatMusicNotation(`${analysis.functionName}   |   Degrés : [${chord.degrees.join(', ')}]`), x + padX, y + h * 0.84);
    } else if (interval) {
      fill(HMIntervalInk);
      textSize(rf(HMChordFont));
      textStyle(BOLD);
      text(formatMusicNotation(`${interval.labelFr} (${interval.name}) — ${interval.semitones} demi-tons [${interval.toDegree()}]`), x + padX, y + h * 0.66);
    }

    pop();
  }
}
