class Chord {
  constructor(root, intervals, options = {}) {
    this.root = typeof root === 'string' ? Note.fromName(root) : root;

    if (options.rootLetter) {
      this.rootLetter = options.rootLetter;
    } else if (typeof root === 'string') {
      const match = root.trim().match(/^(Do|Ré|Re|Mi|Fa|Sol|La|Si|[A-Ga-g])/i);
      this.rootLetter = match ? TheoryData.parseLetter(match.at(1)) : this.root.getSpelling().letter;
    } else {
      this.rootLetter = this.root.getSpelling().letter;
    }

    this.intervals = intervals;
    this.degrees = this.intervals.map(int => int.toDegree() || '?');
    this.notes = this._buildNotes();

    const identified = options.type ? options : Chord.identifyFromIntervals(this.intervals.map(i => i.semitones));
    this.type = identified.type || 'custom';
    this.label = identified.label || 'Accord personnalisé';
    this.symbol = identified.symbol ?? '';
    this.inversion = options.inversion || 0;
    this.omittedFifth = Boolean(options.omittedFifth);
  }

  static fromName(root, type = 'maj') {
    const cleanType = TheoryData.normalize(type);
    const chordDef = TheoryData.CHORDS[cleanType];
    if (!chordDef) throw new Error(`Type d'accord inconnu : ${type}`);

    const intervals = chordDef.degrees.map(d => Interval.fromDegree(d));
    return new Chord(root, intervals, {
      type: cleanType,
      label: chordDef.label,
      symbol: chordDef.symbol
    });
  }

  static withoutFifth(root, type) {
    const chord = type === 'min11'
      ? new Chord(root, ['1', 'b3', '5', 'b7', '11'].map(degree => Interval.fromDegree(degree)), {
        type: 'min11', label: 'Mineur 11', symbol: 'm11'
      })
      : Chord.fromName(root, type);
    const intervals = chord.intervals.filter(interval => interval.toDegree() !== '5');
    if (intervals.length !== chord.intervals.length - 1 || intervals.length < 3) {
      throw new Error("Impossible d'omettre la quinte de cet accord.");
    }
    return new Chord(chord.root, intervals, {
      rootLetter: chord.rootLetter,
      type: chord.type,
      label: `${chord.label} sans quinte`,
      symbol: `${chord.symbol}no5`,
      omittedFifth: true
    });
  }

  static fromDegrees(root, degreeList) {
    const intervals = degreeList.map(d => Interval.fromDegree(d));
    return new Chord(root, intervals);
  }

  // tolerant : si rien ne correspond, ignore une note (la plus aiguë d'abord, jamais la basse)
  // et signale-la dans chord.extraNotes
  static detect(inputs, scaleContext = null, { tolerant = false } = {}) {
    if (!inputs || inputs.length < 3) return [];

    const notes = inputs.map(n => {
      if (typeof n === 'number') return Note.fromPC(n);
      if (typeof n === 'string') return Note.fromName(n);
      return n;
    });

    if (tolerant) {
      const exact = Chord.detect(notes, scaleContext);
      if (exact.length > 0) return exact;
      return Chord._detectIgnoringOneNote(notes, scaleContext);
    }

    const distinctNotes = new Set(notes.map(note => note.midi !== null ? `midi_${note.midi}` : `pc_${note.pc}`));
    if (distinctNotes.size < 3) return [];

    const bassNote = notes.reduce((lowest, curr) => {
      if (lowest.midi !== null && curr.midi !== null) return curr.midi < lowest.midi ? curr : lowest;
      return lowest;
    }, notes.at(0));

    const uniquePcs = [...new Set(notes.map(n => n.pc))];
    if (uniquePcs.length < 2) return [];

    const matches = [];

    for (const candidateRootPc of uniquePcs) {
      const targetSemis = uniquePcs
        .map(pc => (pc - candidateRootPc + 12) % 12)
        .sort((a, b) => a - b);

      for (const [type, chordDef] of Object.entries(TheoryData.CHORDS)) {
        const refIntervals = chordDef.degrees.map(d => Interval.fromDegree(d));
        const refSemis = [...new Set(refIntervals.map(i => ((i.semitones % 12) + 12) % 12))].sort((a, b) => a - b);

        if (refSemis.length === targetSemis.length && refSemis.every((v, idx) => v === targetSemis.at(idx))) {
          let rootLetter = null;
          const rootNote = Note.fromPC(candidateRootPc);
          if (scaleContext) {
            const spelled = scaleContext.spellNote(rootNote, { latin: false });
            const matchLetter = spelled.match(/^([A-G])/);
            rootLetter = matchLetter ? TheoryData.parseLetter(matchLetter.at(1)) : null;
          }

          const bassInterval = (bassNote.pc - candidateRootPc + 12) % 12;
          const inversion = Math.max(0, refSemis.indexOf(bassInterval));

          matches.push(new Chord(rootNote, refIntervals, {
            rootLetter,
            type,
            label: chordDef.label,
            symbol: chordDef.symbol,
            inversion
          }));
        }
      }
    }

    // Basse = fondamentale d'abord ; sinon l'usage (7e avant 6te, sus4 avant sus2), puis le renversement
    const rootInBass = c => (c.inversion === 0 ? 0 : 1);
    const usage = c => Chord.UNCOMMON_TYPES.has(c.type) ? 1 : 0;
    return matches.sort((a, b) =>
      rootInBass(a) - rootInBass(b) || usage(a) - usage(b) || a.inversion - b.inversion);
  }

  static _detectIgnoringOneNote(notes, scaleContext) {
    const keyOf = n => (n.midi ?? n.pc);
    const bass = notes.reduce((low, n) => (keyOf(n) < keyOf(low) ? n : low), notes[0]);
    const candidates = [...notes]
      .filter(n => n.pc !== bass.pc)
      .sort((a, b) => keyOf(b) - keyOf(a));
    for (const extra of candidates) {
      const rest = notes.filter(n => n.pc !== extra.pc);
      const matches = Chord.detect(rest, scaleContext);
      if (matches.length > 0) {
        matches.forEach(c => { c.extraNotes = [extra]; });
        return matches;
      }
    }
    return [];
  }

  static UNCOMMON_TYPES = new Set(['maj6', 'min6', 'sus2', 'sus4add9']);

  static identifyFromIntervals(semitonesList) {
    const target = [...new Set(semitonesList.map(s => ((s % 12) + 12) % 12))].sort((a, b) => a - b);
    for (const [type, chordDef] of Object.entries(TheoryData.CHORDS)) {
      const ref = [...new Set(chordDef.degrees.map(d => ((Interval.fromDegree(d).semitones % 12) + 12) % 12))].sort((a, b) => a - b);
      if (ref.length === target.length && ref.every((v, i) => v === target.at(i))) {
        return { type, label: chordDef.label, symbol: chordDef.symbol };
      }
    }
    return { type: 'custom', label: 'Accord personnalisé', symbol: '' };
  }

  _buildNotes() {
    return this.intervals.map(interval => {
      const { note, forcedNote } = interval.transpose(this.root, { forcedNote: this.rootLetter });
      note.forcedNote = forcedNote;
      return note;
    });
  }

  spellNote(noteOrPc, { latin = true, includeOctave = false } = {}) {
    const note = typeof noteOrPc === 'number' ? Note.fromPC(noteOrPc) : noteOrPc;
    const inChord = this.notes.find(n => n.pc === note.pc);

    if (inChord) {
      return note.getName({
        latin,
        forcedNote: inChord.forcedNote,
        includeOctave
      });
    }
    return note.getName({ latin, includeOctave });
  }

  getNoteNames({ latin = true, includeOctave = false } = {}) {
    return this.notes.map(n => this.spellNote(n, { latin, includeOctave }));
  }

  getFullName({ latin = true } = {}) {
    const rootName = this.root.getName({ latin, forcedNote: this.rootLetter, includeOctave: false });
    return `${rootName}${this.symbol}`;
  }

  get bassNote() {
    if (!this.inversion) return this.notes[0];
    const mod = interval => ((interval.semitones % 12) + 12) % 12;
    const target = [...new Set(this.intervals.map(mod))].sort((a, b) => a - b)[this.inversion];
    return this.notes[this.intervals.findIndex(interval => mod(interval) === target)] || this.notes[0];
  }

  // Nom avec renversement en accord / slash : C/E
  // bassMidi : voicing réel (tuiles du séquenceur), sinon le renversement détecté
  getSlashName({ latin = true, bassMidi = null } = {}) {
    const name = this.getFullName({ latin });
    let bass = this.inversion > 0 ? this.bassNote : null;
    if (bassMidi !== null) {
      const found = this.notes.find(n => n.pc === ((bassMidi % 12) + 12) % 12);
      bass = found && found.pc !== this.root.pc ? found : null;
    }
    return bass ? `${name}/${this.spellNote(bass, { latin })}` : name;
  }
}
