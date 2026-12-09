class MusicEngine {
  constructor() {
    this.currentScale = Scale.fromName("Do", "major", 1);
    this.activeNotes = new Map(); // clé: midi (number) ou "pc_X", valeur: Note
    this.detectedChords = [];
    this.detectedInterval = null;
    this.listeners = new Set();
    this.latin = false; // Affichage C D E F par défaut (false = C/D/E)
    this.jazzRecognition = false; // Reconnaissance tolérante : une note en trop est ignorée
    this.dotMode = 'dot'; // Pastilles : 'dot' (défaut), 'degree' (avec degrés) ou 'none'
    this.showNotes = true; // Noms de notes affichés sur le piano et la guitare
    this.hideOutOfScale = false; // Masque les touches / notes hors gamme non jouées
  }

  static DOT_MODES = ['dot', 'degree', 'none'];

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

    if (!this.activeNotes.has(key)) {
      this.activeNotes.set(key, note);
      this._recomputeHarmony();
      this.notify('notesChanged', { action: 'on', midi: note.midi, source, velocity });
    }
  }

  noteOff(midiOrNote) {
    const note = typeof midiOrNote === 'number' ? Note.fromMidi(midiOrNote) : midiOrNote;
    const key = note.midi !== null ? note.midi : `pc_${note.pc}`;

    if (this.activeNotes.delete(key)) {
      this._recomputeHarmony();
      this.notify('notesChanged', { action: 'off', midi: note.midi });
    }
  }

  clearNotes() {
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
    return this.detectedChords.at(0) || null;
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
