class Interval {
  constructor(semitones, degree = null) {
    if (typeof semitones !== 'number' || Number.isNaN(semitones)) {
      throw new Error(`Nombre de demi-tons invalide : ${semitones}`);
    }
    this.semitones = Math.round(semitones);
    this.degree = degree !== null ? Math.round(degree) : null;
  }

  // --- Référence naturelle d'un degré (1->0, 2->2, 3->4, 4->5, 5->7, 6->9, 7->11, 8->12) ---
  static getNaturalSemitones(degree) {
    const letters = TheoryData.getLetters();
    const absDeg = Math.abs(degree);
    const octaves = Math.floor((absDeg - 1) / 7);
    const simpleIndex = (absDeg - 1) % 7;
    const baseSemis = TheoryData.NATURAL_PC[letters[simpleIndex]] + octaves * 12;
    return degree < 0 ? -baseSemis : baseSemis;
  }

  // --- Parseur souple : accepte "3M", "M3", "3m", "m3", "-5P", "P5", "4A", "A4"... ---
  static fromName(name) {
    const clean = name.trim();
    const match = clean.match(/^(-)?(?:(\d+)(dd|d|m|P|M|A|AA)|(dd|d|m|P|M|A|AA)(\d+))$/);
    if (!match) throw new Error(`Format d'intervalle invalide : ${name}`);

    const sign = match[1] ? -1 : 1;
    const degree = parseInt(match[2] || match[5], 10) * sign;
    const quality = match[3] || match[4];

    if (degree === 0) throw new Error("Le degré 0 n'existe pas en solfège");

    const absDeg = Math.abs(degree);
    const simpleDeg = ((absDeg - 1) % 7) + 1;
    const isPerfectFamily = [1, 4, 5].includes(simpleDeg);

    let diff;
    if (isPerfectFamily) {
      const map = { dd: -2, d: -1, P: 0, A: 1, AA: 2 };
      if (!(quality in map)) throw new Error(`Qualité '${quality}' impossible pour un degré ${degree}`);
      diff = map[quality];
    } else {
      const map = { dd: -3, d: -2, m: -1, M: 0, A: 1, AA: 2 };
      if (!(quality in map)) throw new Error(`Qualité '${quality}' impossible pour un degré ${degree}`);
      diff = map[quality];
    }

    const baseSemis = Interval.getNaturalSemitones(absDeg);
    const totalSemis = (baseSemis + diff) * sign;

    return new Interval(totalSemis, degree);
  }

  // --- Création depuis un degré altéré ("1", "b3", "#4", "b7", "9"...) ---
  static fromDegree(degStr) {
    const match = String(degStr).trim().match(/^(bb|b|##|#)?(\d+)$/);
    if (!match) throw new Error(`Degré invalide : ${degStr}`);

    const accStr = match[1] || '';
    const degree = parseInt(match[2], 10);
    if (degree === 0) throw new Error("Le degré 0 n'existe pas");

    const accMap = { 'bb': -2, 'b': -1, '': 0, '#': 1, '##': 2 };
    const semitones = Interval.getNaturalSemitones(degree) + accMap[accStr];
    return new Interval(semitones, degree);
  }

  // --- Mesure entre deux degrés ("1" et "b3" -> 3m) ---
  static betweenDegrees(degA, degB) {
    const intA = Interval.fromDegree(degA);
    const intB = Interval.fromDegree(degB);

    const semitones = (intB.semitones - intA.semitones + 12) % 12;
    const degree = ((intB.degree - intA.degree + 7) % 7) + 1;

    return new Interval(semitones, degree);
  }

  // --- Mesure entre deux Notes (ou deux noms en string) ---
  static between(noteA, noteB, optionsA = {}, optionsB = {}) {
    const letters = TheoryData.getLetters();
    const nA = typeof noteA === 'string' ? Note.fromName(noteA) : noteA;
    const nB = typeof noteB === 'string' ? Note.fromName(noteB) : noteB;

    const semitones = (nA.midi !== null && nB.midi !== null)
      ? nB.midi - nA.midi
      : (nB.pc - nA.pc + 12) % 12;

    const matchA = typeof noteA === 'string' ? noteA.trim().match(/^(Do|Ré|Re|Mi|Fa|Sol|La|Si|[A-Ga-g])/i) : null;
    const matchB = typeof noteB === 'string' ? noteB.trim().match(/^(Do|Ré|Re|Mi|Fa|Sol|La|Si|[A-Ga-g])/i) : null;

    const optA = matchA ? { forcedNote: matchA[1] } : optionsA;
    const optB = matchB ? { forcedNote: matchB[1] } : optionsB;

    const idxA = letters.indexOf(nA.getSpelling(optA).letter);
    const idxB = letters.indexOf(nB.getSpelling(optB).letter);

    let degree = ((idxB - idxA + 7) % 7) + 1;
    if (semitones >= 0 && nA.midi !== null && nB.midi !== null) {
      const octaves = Math.max(0, Math.round((semitones - Interval.getNaturalSemitones(degree)) / 12));
      degree += octaves * 7;
    }

    return new Interval(semitones, degree);
  }

  // --- Déduit la qualité ('P', 'M', 'm', 'd', 'A', 'dd', 'AA') ---
  get quality() {
    if (this.degree === null) return null;

    const absDeg = Math.abs(this.degree);
    const absSemis = Math.abs(this.semitones);
    const simpleDeg = ((absDeg - 1) % 7) + 1;
    const isPerfectFamily = [1, 4, 5].includes(simpleDeg);

    const expectedSemis = Interval.getNaturalSemitones(absDeg);
    const diff = absSemis - expectedSemis;

    if (isPerfectFamily) {
      return { '-2': 'dd', '-1': 'd', '0': 'P', '1': 'A', '2': 'AA' }[diff] || null;
    }
    return { '-3': 'dd', '-2': 'd', '-1': 'm', '0': 'M', '1': 'A', '2': 'AA' }[diff] || null;
  }

  // --- Code court standard ("3M", "3m", "5P", "4A") ---
  get name() {
    const q = this.quality;
    return q ? `${this.degree}${q}` : null;
  }

  // --- Nom complet dynamique en français ("Tierce Majeure", "Quinte juste"...) ---
  get labelFr() {
    return Interval.labelFrFor(this.degree, this.quality);
  }

  static labelFrFor(degree, quality) {
    if (degree === null || !quality) return null;

    const absDeg = Math.abs(degree);

    const degreeNames = {
      1: ['Unisson', 'M'],
      2: ['Seconde', 'F'],
      3: ['Tierce', 'F'],
      4: ['Quarte', 'F'],
      5: ['Quinte', 'F'],
      6: ['Sixte', 'F'],
      7: ['Septième', 'F'],
      8: ['Octave', 'F'],
      9: ['Neuvième', 'F'],
      10: ['Dixième', 'F'],
      11: ['Onzième', 'F'],
      12: ['Douzième', 'F'],
      13: ['Treizième', 'F'],
      14: ['Quatorzième', 'F'],
      15: ['Quinzième', 'F']
    };

    const entry = degreeNames[absDeg] || [`${absDeg}e`, 'F'];
    const [degLabel, gender] = entry;
    const isFem = gender === 'F';

    const qualityLabels = {
      dd: isFem ? 'doublement diminuée' : 'doublement diminué',
      d:  isFem ? 'diminuée' : 'diminué',
      m:  isFem ? 'mineure' : 'mineur',
      P:  'juste',
      M:  isFem ? 'Majeure' : 'Majeur',
      A:  isFem ? 'augmentée' : 'augmenté',
      AA: isFem ? 'doublement augmentée' : 'doublement augmenté'
    };

    const dir = degree < 0 ? ' descendante' : '';
    return `${degLabel} ${qualityLabels[quality]}${dir}`;
  }

  // --- Convertit en écriture degré ("3m" -> "b3") ---
  toDegree() {
    if (this.degree === null) return null;
    const expectedSemis = Interval.getNaturalSemitones(Math.abs(this.degree));
    const diff = Math.abs(this.semitones) - expectedSemis;

    const symbols = { '-2': 'bb', '-1': 'b', '0': '', '1': '#', '2': '##' };
    const acc = symbols[diff];
    return acc !== undefined ? `${acc}${Math.abs(this.degree)}` : null;
  }

  // --- Applique l'intervalle à une Note ---
  transpose(note, sourceSpellingOptions = {}) {
    const letters = TheoryData.getLetters();
    const targetNote = note.midi !== null
      ? Note.fromMidi(note.midi + this.semitones)
      : Note.fromPC(note.pc + this.semitones);

    let forcedNote = null;
    if (this.degree !== null) {
      const startLetter = note.getSpelling(sourceSpellingOptions).letter;
      const startIndex = letters.indexOf(startLetter);
      const stepOffset = this.degree >= 1 ? this.degree - 1 : this.degree + 1;
      const targetIndex = (((startIndex + stepOffset) % 7) + 7) % 7;
      forcedNote = letters[targetIndex];
    }

    return { note: targetNote, forcedNote };
  }
}
