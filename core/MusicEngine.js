class MusicEngine {
  constructor() {
    this.currentScale = Scale.fromName("Do", "major", 1);
    this.activeNotes = new Map(); // clé: midi (number) ou "pc_X", valeur: Note
    this.detectedChords = [];
    this.detectedInterval = null;
    this._gridChord = null;
    this.listeners = new Set();
    this.latin = false; // Affichage C D E F par défaut (false = C/D/E)
    this.jazzRecognition = false; // Reconnaissance tolérante : une note en trop est ignorée
    this.dotMode = 'dot'; // Pastilles : 'dot' (défaut), 'degree' (avec degrés) ou 'none'
    this.showNotes = true; // Noms de notes affichés sur le piano et la guitare
    this.hideOutOfScale = false; // Masque les touches / notes hors gamme non jouées
    this.chordLabels = 'off'; // Fonction des notes de l'accord reconnu : 'off', 'degree' ou 'mixed'
  }

  static DOT_MODES = ['dot', 'degree', 'none'];
  static CHORD_LABEL_MODES = ['off', 'mixed', 'degree'];
  // Écriture hybride calquée sur le symbole d'accord : m3, Δ7, 7 (♭7), °7 ; d5 pour la quinte des accords diminués (m7♭5 garde ♭5)
  static MIXED_CHORD_LABELS = { b3: 'm3', 7: 'Δ7', b7: '7', bb7: '°7' };

  setChordLabels(mode) {
    if (!MusicEngine.CHORD_LABEL_MODES.includes(mode)) throw new Error(`Mode d'affichage d'accord invalide : ${mode}`);
    this.chordLabels = mode;
    this.notify('settingsChanged');
  }

  cycleChordLabels() {
    const modes = MusicEngine.CHORD_LABEL_MODES;
    this.setChordLabels(modes[(modes.indexOf(this.chordLabels) + 1) % modes.length]);
  }

  // Fonction de chaque note de l'accord reconnu (pc -> libellé), vide si désactivé ou sans accord
  get chordToneLabels() {
    const chord = this.currentChord;
    const labels = new Map();
    if (this.chordLabels === 'off' || !chord) return labels;
    const hasThird = chord.degrees.some(d => d === '3' || d === 'b3');
    const hasSeventh = chord.degrees.some(d => ['6', '7', 'b7', 'bb7'].includes(d));
    // Hybride : 2 / 4 deviennent sus2 / sus4 sans tierce, sinon add9 / add11 ; 9 / 11 seuls = add sans septième
    const hybrid = (degree) => {
      if (degree === '2') return hasThird ? 'add9' : 'sus2';
      if (degree === '4') return hasThird ? 'add11' : 'sus4';
      if (degree === '9' && !hasSeventh) return 'add9';
      if (degree === '11' && !hasSeventh) return 'add11';
      if (degree === 'b5' && (chord.type === 'dim' || chord.type === 'dim7')) return 'd5';
      return MusicEngine.MIXED_CHORD_LABELS[degree] ?? degree;
    };
    chord.notes.forEach((note, i) => {
      const degree = chord.degrees[i];
      labels.set(note.pc, this.chordLabels === 'mixed' ? hybrid(degree) : degree);
    });
    return labels;
  }

  get degreeMode() { return this.dotMode === 'degree'; }

  setDotMode(mode) {
    if (!MusicEngine.DOT_MODES.includes(mode)) throw new Error(`Mode de pastilles invalide : ${mode}`);
    this.dotMode = mode;
    this.notify('settingsChanged');
  }

  cycleDotMode() {
    const modes = MusicEngine.DOT_MODES;
    this.setDotMode(modes[(modes.indexOf(this.dotMode) + 1) % modes.length]);
  }

  setShowNotes(enabled) {
    this.showNotes = Boolean(enabled);
    this.notify('settingsChanged');
  }

  setHideOutOfScale(enabled) {
    this.hideOutOfScale = Boolean(enabled);
    this.notify('settingsChanged');
  }

  setJazzRecognition(enabled) {
    this.jazzRecognition = Boolean(enabled);
    this._recomputeHarmony();
    this.notify('settingsChanged');
  }

  // =========================================================================
  // ABONNEMENT DES COMPOSANTS UI (Piano, Tonnetz, Cycle des quintes...)
  // =========================================================================

  subscribe(callback) {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  notify(eventType = 'update', details = null) {
    this.listeners.forEach(fn => fn(this, eventType, details));
  }

  // =========================================================================
  // GESTION DE LA GAMME ACTIVE & PARAMÈTRES
  // =========================================================================

  setScale(root, type = 'major', mode = 1) {
    this.currentScale = Scale.fromName(root, type, mode);
    this._recomputeHarmony();
    this.notify('scaleChanged');
  }

  setCustomScale(scaleInstance) {
    this.currentScale = scaleInstance;
    this._recomputeHarmony();
    this.notify('scaleChanged');
  }

  setLatin(useLatin) {
    this.latin = Boolean(useLatin);
    this.notify('settingsChanged');
  }
  // Analyse contextuelle de l'accord joué dans la gamme active
  get currentChordAnalysis() {
    if (!this.currentChord) return null;
    return this.currentScale.analyzeChord(this.currentChord);
  }

  // =========================================================================
  // GESTION DES NOTES JOUÉES (Clavier MIDI, clic Piano, clic Tonnetz...)
  // =========================================================================

  noteOn(midiOrNote, { source = 'app', velocity = 100 } = {}) {
    const note = typeof midiOrNote === 'number' ? Note.fromMidi(midiOrNote) : midiOrNote;
    const key = note.midi !== null ? note.midi : `pc_${note.pc}`;
    const hadGridChord = this._gridChord !== null;
    this._gridChord = null;

    if (!this.activeNotes.has(key)) {
      this.activeNotes.set(key, note);
      this._recomputeHarmony();
      this.notify('notesChanged', { action: 'on', midi: note.midi, source, velocity });
    } else if (hadGridChord) {
      this.notify('harmonyChanged');
    }
  }

  noteOff(midiOrNote) {
    const note = typeof midiOrNote === 'number' ? Note.fromMidi(midiOrNote) : midiOrNote;
    const key = note.midi !== null ? note.midi : `pc_${note.pc}`;

    if (this.activeNotes.delete(key)) {
      this._gridChord = null;
      this._recomputeHarmony();
      this.notify('notesChanged', { action: 'off', midi: note.midi });
    }
  }

  clearNotes() {
    this._gridChord = null;
    if (this.activeNotes.size > 0) {
      this.activeNotes.clear();
      this.clearEpoch = (this.clearEpoch || 0) + 1;
      this.detectedChords = [];
      this.detectedInterval = null;
      this.notify('notesChanged', { action: 'clear' });
    }
  }

  // =========================================================================
  // ANALYSE HARMONIQUE (Accords & Intervalles)
  // =========================================================================

  selectGridChord(chord) {
    this._gridChord = new Chord(chord.root, chord.intervals, {
      rootLetter: chord.rootLetter,
      type: chord.type,
      label: chord.label,
      symbol: chord.symbol,
      omittedFifth: chord.omittedFifth,
      inversion: chord.inversion
    });
    this.notify('harmonyChanged');
  }

  _recomputeHarmony() {
    const notesList = Array.from(this.activeNotes.values());
    this.detectedChords = Chord.detect(notesList, this.currentScale, { tolerant: this.jazzRecognition });
    this.detectedInterval = null;

    // Si exactement 2 notes sont jouées, mesure l'intervalle entre la basse et l'aiguë
    if (notesList.length === 2) {
      const sorted = notesList.sort((a, b) => (a.midi ?? a.pc) - (b.midi ?? b.pc));
      const lowNote = sorted.at(0);
      const highNote = sorted.at(1);

      const lowName = this.currentScale.spellNote(lowNote, { latin: false, includeOctave: true });
      const highName = this.currentScale.spellNote(highNote, { latin: false, includeOctave: true });

      this.detectedInterval = Interval.between(lowName, highName);
    }
  }

  // Accord principal détecté (null si moins de 3 notes distinctes ou accord inconnu)
  get currentChord() {
    return this._gridChord || this.detectedChords.at(0) || null;
  }

  // Intervalle détecté (uniquement si 2 notes distinctes sont jouées)
  get currentInterval() {
    return this.detectedInterval;
  }

  // =========================================================================
  // ÉTIQUETAGE INTELLIGENT (Source unique pour tous les composants UI)
  // =========================================================================

  /**
   * 1. Priorité à l'accord actif (ex: A - C# - E -> Do# même en Do Majeur)
   * 2. Sinon la gamme active (notes de la gamme + hors gamme b2, b3, #4, b6, b7)
   */
  spellNote(noteOrMidi, { includeOctave = false, direction = null } = {}) {
    const note = typeof noteOrMidi === 'number' ? Note.fromMidi(noteOrMidi) : noteOrMidi;

    if (this.currentChord && this.currentChord.notes.some(n => n.pc === note.pc)) {
      return this.currentChord.spellNote(note, { latin: this.latin, includeOctave });
    }

    return this.currentScale.spellNote(note, { latin: this.latin, includeOctave, direction });
  }
    // Retourne les degrés harmonisés de la gamme active (triades ou 7e)
  getDiatonicChords(includeSevenths = false) {
    return this.currentScale.harmonize(includeSevenths);
  }

}
