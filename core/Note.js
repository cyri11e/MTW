class Note {
  constructor(pc, octave = null) {
    if (typeof pc !== 'number' || Number.isNaN(pc)) {
      throw new Error(`Pitch class invalide : ${pc}`);
    }
    this.pc = ((Math.round(pc) % 12) + 12) % 12;
    this.octave = octave !== null ? Math.round(octave) : null;
  }

  static fromPC(pc, octave = null) {
    return new Note(pc, octave);
  }

  static fromMidi(midi) {
    if (midi < 0 || midi > 127) throw new Error(`MIDI invalide : ${midi}`);
    return new Note(midi % 12, Math.floor(midi / 12) - 1);
  }

  static fromName(str) {
    const match = str.trim().match(/^(Do|Ré|Re|Mi|Fa|Sol|La|Si|[A-Ga-g])(bb|b|##|#)?(-?\d+)?$/i);
    if (!match) throw new Error(`Nom de note non reconnu : ${str}`);

    const letter = TheoryData.parseLetter(match[1]);
    if (!letter) throw new Error(`Lettre de note invalide : ${match[1]}`);

    const accStr = (match[2] || '').toLowerCase();
    const octave = match[3] !== undefined ? parseInt(match[3], 10) : null;

    const accMap = { 'bb': -2, 'b': -1, '': 0, '#': 1, '##': 2 };
    const pc = TheoryData.NATURAL_PC[letter] + accMap[accStr];

    return new Note(pc, octave);
  }

  get midi() {
    if (this.octave === null) return null;
    return (this.octave + 1) * 12 + this.pc;
  }

  getSpelling({ preferFlats = false, forcedNote = null } = {}) {
    const letters = TheoryData.getLetters();
    let letter, alteration;

    if (forcedNote) {
      letter = TheoryData.parseLetter(forcedNote);
      if (!letter) throw new Error(`Note forcée invalide : ${forcedNote}`);

      alteration = (this.pc - TheoryData.NATURAL_PC[letter] + 12) % 12;
      if (alteration > 6) alteration -= 12;
    } else {
      const natural = letters.find(l => TheoryData.NATURAL_PC[l] === this.pc);
      if (natural) {
        letter = natural;
        alteration = 0;
      } else if (preferFlats) {
        letter = letters.find(l => TheoryData.NATURAL_PC[l] === (this.pc + 1) % 12);
        alteration = -1;
      } else {
        letter = letters.find(l => TheoryData.NATURAL_PC[l] === (this.pc + 11) % 12);
        alteration = 1;
      }
    }

    const symbols = { '-2': 'bb', '-1': 'b', '0': '', '1': '#', '2': '##' };
    return {
      letter,
      latin: TheoryData.LATIN_NAMES[letter],
      alteration,
      accidental: symbols[alteration] ?? ''
    };
  }

  getName({ latin = false, preferFlats = false, forcedNote = null, includeOctave = true } = {}) {
    const sp = this.getSpelling({ preferFlats, forcedNote });
    const base = latin ? sp.latin : sp.letter;
    const oct = (includeOctave && this.octave !== null) ? this.octave : '';
    return `${base}${sp.accidental}${oct}`;
  }
}
