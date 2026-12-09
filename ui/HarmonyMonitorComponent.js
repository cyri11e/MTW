class HarmonyMonitorComponent {
  constructor(engine) {
    this.engine = engine;
  }

  _intervalDisplay(interval) {
    const degree = interval.degree;
    const quality = interval.quality;
    const withinOctave = degree === null ? Math.abs(interval.semitones) <= 12 : Math.abs(degree) <= 8;
    const semitones = withinOctave ? ` — ${interval.semitones} demi-tons` : '';
    if (degree === null || !quality) {
      return { label: `Intervalle non reconnu${semitones}`, equivalent: null };
    }

    const absoluteDegree = Math.abs(degree);
    const simpleDegree = ((absoluteDegree - 1) % 7) + 1;
    const signedSimpleDegree = degree < 0 ? -simpleDegree : simpleDegree;
    const simpleLabel = Interval.labelFrFor(signedSimpleDegree, quality);
    const simpleName = `${signedSimpleDegree}${quality}`;
    const notation = interval.toDegree();
    const simpleNotation = notation && notation.replace(/\d+$/, String(simpleDegree));
    const format = (label, name, degreeLabel) =>
      `${label} (${name})${degreeLabel ? ` [${degreeLabel}]` : ''}`;

    if (absoluteDegree > 14) {
      return {
        label: simpleDegree === 1 && quality === 'P'
          ? `Octaves${degree < 0 ? ' descendantes' : ''}`
          : format(simpleLabel, simpleName, simpleNotation),
        equivalent: null
      };
    }

    return {
      label: `${interval.labelFr} (${interval.name})${semitones}${notation ? ` [${notation}]` : ''}`,
      equivalent: absoluteDegree > 8 ? `Équiv. : ${format(simpleLabel, simpleName, simpleNotation)}` : null
    };
  }

  draw() {
    push();
    const area = this.area;
    const x = area ? area.x : this.x ?? rx(HMX);
    const compact = area ? true : appIsCompact();
    const y = area ? area.y : ry(compact ? HMCompactY : HMY);
    const w = area ? area.w : this.width ?? rx(HMW);
    const h = ry(HMH);
    const radius = ry(HMPanelRadius);
    const padX = rx(1.5);

    // fill(AppPanelBg);
    // stroke(AppPanelBorder);
    // rect(x, y, w, h, radius);
    // noStroke();

    textAlign(LEFT, BASELINE);

    // Ligne 1 : Notes actives
    const activeNotes = Array.from(this.engine.activeNotes.values())
      .sort((a, b) => a.midi - b.midi);
    const activeLabels = activeNotes.map(n => this.engine.spellNote(n, { includeOctave: true }));
    const multipleOctaves = activeNotes.length > 2
      && activeNotes.every(n => n.midi !== null && n.pc === activeNotes[0].pc);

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
      const extraText = chord.extraNotes
        ? ` + ${chord.extraNotes.map(n => this.engine.spellNote(n)).join(', ')}` : '';
      const invText = (chord.inversion > 0 ? ` (Renv. ${chord.inversion})` : '') + extraText;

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
    } else if (interval || multipleOctaves) {
      const display = multipleOctaves ? { label: 'Octaves', equivalent: null } : this._intervalDisplay(interval);
      fill(HMIntervalInk);
      textSize(rf(HMChordFont));
      textStyle(BOLD);
      const label = formatMusicNotation(display.label);
      if (compact || display.equivalent || (interval && Math.abs(interval.degree) > 14)) fitTextToWidth(label, w - padX * 2);
      text(label, x + padX, y + h * (display.equivalent ? 0.62 : 0.66));
      if (display.equivalent) {
        textSize(rf(HMFunctionFont));
        textStyle(NORMAL);
        const equivalent = formatMusicNotation(display.equivalent);
        fitTextToWidth(equivalent, w - padX * 2);
        text(equivalent, x + padX, y + h * 0.92);
      }
    }

    pop();
  }
}
