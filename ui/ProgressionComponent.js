class ProgressionComponent {
  constructor(engine, { x, y, width, height, maxSlots = PGMaxSlots, countInBeats = 0 } = {}) {
    this.engine = engine;
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.maxSlots = Math.max(PGMinSlots, Math.min(PGMaxSlots, Math.floor(maxSlots)));
    this.slotOffset = 0;

    this.sections = ['Intro', 'Couplet', 'Refrain'].map(name => ({
      name, repeat: 1, steps: [], slotCount: PGMinSlots
    }));
    this.sectionIndex = 0;
    this.sectionOffset = 0;
    this.sectionRects = [];
    this.sectionRows = [];
    this.slotRects = [];
    this.slotExpandRect = null;
    this.slotScrollRects = [];

    this.bpm = PGDefaultBpm;
    this.beatsPerChord = PGBeatsPerMeasure;
    this.countInBeats = Math.max(0, Math.floor(countInBeats));
    this.countInBeat = 0;
    this._activeCountInBeats = 0;
    this.isPlaying = false;
    this.playAll = false;
    this.currentStepIndex = -1;
    this._sectionPass = 0;
    this.measureStartTime = 0;
    this.maximized = false;
    this._stepBeats = PGBeatsPerMeasure;
    this._stepBeatIndex = 0;
    this._beatsLeft = 0;
    this._timerId = null;
    this._countInTimer = null;
    this._offbeatTimer = null;
    this._offbeatPlayed = false;
    this._staccatoTimer = null;
    this._staccatoRelease = null;
    this._heldNotes = new Set();
    this._heldNoteDegrees = new Map();
    this._heldStep = null;
    this._heldEpoch = 0;
    this._pendingNotes = new Map();
    this._recentOffs = new Map();
    this._pendingDrums = new Set();
    this.humanizerEnabled = false;
    this.humanizerAmount = 10;
    this.defaultRhythm = [...PGDefaultRhythm];
    this.defaultOffbeats = Array(PGBeatsPerMeasure).fill('hold');
    this.defaultAccents = Array(PGBeatsPerMeasure * 2).fill(false);
    this.defaultArpeggios = Array(PGBeatsPerMeasure * 2).fill(false);
    this.defaultNotePattern = this._defaultNotePattern();
    this.defaultNoteStates = null;
    this.defaultNoteTiming = [];
    this.defaultNoteMuted = Array(PGNoteDegrees.length).fill(false);
    this.rhythmPreview = false;
    this._previewStep = null;
    this.selectedStep = null;
    this.selectedSilence = null;
    this.drumPattern = this._defaultDrumPattern();
    this.baseDrumPattern = this._copyDrumPattern(this.drumPattern);
    this.allDrumDefaults = null;
    this.drumBpm = null;
    this.drumPreview = false;
    this._playbackBpm = null;
    this._drumBeatIndex = 0;

    this.draggedPayload = null;
    this._sectionDragScroll = null;
    this.sustainCaptureEnabled = true;
    this.title = '';
    this._savedSequence = null;
    this.statusHint = "Glissez un degré ci-dessus ou appuyez sur Espace / Sustain";
  }

  get steps() {
    return this.sections[this.sectionIndex].steps;
  }

  _slotCount() {
    const section = this.sections[this.sectionIndex];
    return Math.min(this.maxSlots, Math.max(PGMinSlots, section.slotCount || PGMinSlots, this.steps.length + 1));
  }

  _allSlotsFilled() {
    return this.steps.length >= this._slotCount()
      && this.steps.slice(0, this._slotCount()).every(Boolean);
  }

  _timelineItemCount() {
    return this.isPlaying && this.steps.length >= PGVisibleSlots
      ? this.steps.length : this._slotCount();
  }

  _pinLastSlot() {
    return !this.isPlaying && this.steps.length < this.maxSlots
      && this._slotCount() > PGVisibleSlots;
  }

  _visibleSlotIndexes() {
    const pinned = this._pinLastSlot();
    const count = this._timelineItemCount() - (pinned ? 1 : 0);
    const visible = Math.max(0, Math.min(PGVisibleSlots - (pinned ? 1 : 0), count - this.slotOffset));
    const indexes = Array.from({ length: visible }, (_, i) => this.slotOffset + i);
    if (pinned) indexes.push(this._slotCount() - 1);
    return indexes;
  }

  _visibleSlotCount() {
    return this._visibleSlotIndexes().length;
  }

  _maxSlotOffset() {
    return Math.max(0, this._timelineItemCount() - PGVisibleSlots);
  }

  _ensureSlotVisible(index) {
    if (this._pinLastSlot() && index === this._slotCount() - 1) return;
    const visible = PGVisibleSlots - (this._pinLastSlot() ? 1 : 0);
    if (index < this.slotOffset) this.slotOffset = index;
    else if (index >= this.slotOffset + visible) this.slotOffset = index - visible + 1;
    this.slotOffset = Math.max(0, Math.min(this._maxSlotOffset(), this.slotOffset));
  }

  _expandSlots() {
    if (this._slotCount() >= this.maxSlots) return false;
    this.sections[this.sectionIndex].slotCount = this._slotCount() + 1;
    this._ensureSlotVisible(this._slotCount() - 1);
    if (typeof redraw === 'function') redraw();
    return true;
  }

  _scrollTimeline(direction) {
    const offset = Math.max(0, Math.min(this._maxSlotOffset(), this.slotOffset + direction));
    if (offset === this.slotOffset) return false;
    this.slotOffset = offset;
    if (typeof redraw === 'function') redraw();
    return true;
  }

  _hasSequenceContent() {
    return this.sections.some(section => section.steps.some(Boolean));
  }

  set steps(steps) {
    this.sections[this.sectionIndex].steps = steps;
  }

  selectSection(index, stopPlayback = true) {
    if (index < 0 || index >= this.sections.length) return;
    if (stopPlayback && this.isPlaying) this.stop();
    if (this.sectionIndex !== index) this.selectedSilence = null;
    this.sectionIndex = index;
    this.slotOffset = Math.min(this.slotOffset, this._maxSlotOffset());
    this.sectionOffset = Math.max(0, Math.min(this.sectionOffset, index));
    if (index >= this.sectionOffset + PGSectionVisible) {
      this.sectionOffset = index - PGSectionVisible + 1;
    }
    if (stopPlayback || !this.isPlaying || this.draggedPayload?.source !== 'section') {
      this._stopSectionDragScroll();
      this.draggedPayload = null;
    }
    if (typeof redraw === 'function') redraw();
  }

  addSection() {
    let number = this.sections.length + 1;
    while (this.sections.some(section => section.name === `Section ${number}`)) number++;
    const defaultName = `Section ${number}`;
    const input = window.prompt('Nom de la section :', defaultName);
    if (input === null) return;
    const name = input.trim();
    if (!name) {
      window.alert('Le nom de la section est obligatoire.');
      return;
    }
    this.sections.push({ name, repeat: 1, steps: [], slotCount: PGMinSlots });
    this.selectSection(this.sections.length - 1);
  }

  deleteSection(index) {
    if (this.sections.length === 1) {
      window.alert('La séquence doit conserver au moins une section.');
      return;
    }
    const section = this.sections[index];
    if ((section.steps.length || section.drumDefaults || section.drumMeasures?.some(Boolean)) &&
        !window.confirm(`Supprimer la section « ${section.name} » et son contenu ?`)) return;
    if (this.isPlaying) this.stop();
    this.sections.splice(index, 1);
    this.selectedSilence = null;
    if (index < this.sectionIndex) this.sectionIndex--;
    else if (index === this.sectionIndex) this.sectionIndex = Math.min(index, this.sections.length - 1);
    this.sectionOffset = Math.min(this.sectionOffset, Math.max(0, this.sections.length - PGSectionVisible));
    this.selectSection(this.sectionIndex, false);
  }

  captureFromSustain() {
    if (this.sustainCaptureEnabled) this.captureCurrentChord();
  }

  captureCurrentChord(targetIndex = null) {
    const chord = this.engine.currentChord;
    const analysis = this.engine.currentChordAnalysis;
    if (!chord || !analysis) {
      this.statusHint = "Jouez d'abord un accord (3+ notes) avant de capturer !";
      if (typeof redraw === 'function') redraw();
      return false;
    }

    let midiNotes = Array.from(this.engine.activeNotes.keys())
      .filter(k => typeof k === 'number')
      .sort((a, b) => a - b);

    if (midiNotes.length === 0) {
      midiNotes = this._buildDefaultVoicing(chord);
    }

    const entry = { chord, analysis: { ...analysis }, midiNotes };
    if (typeof this.getFretboardState === 'function') entry.fretboard = this.getFretboardState();

    if (!this._placeEntry(entry, targetIndex)) return false;
    this.statusHint = "Clic gauche : écouter  •  Clic droit ou glisser dehors : supprimer";
    if (typeof redraw === 'function') redraw();
    return true;
  }

  addChordObject(chord, targetIndex = null, insert = false, midiNotes = null) {
    const analysis = this.engine.currentScale.analyzeChord(chord);
    const entry = { chord, analysis, midiNotes: midiNotes?.length ? [...midiNotes] : this._buildDefaultVoicing(chord) };
    if (midiNotes?.length && typeof this.getFretboardState === 'function') entry.fretboard = this.getFretboardState();

    if (!this._placeEntry(entry, targetIndex, insert)) return false;

    this.statusHint = "Clic gauche : écouter  •  Clic droit ou glisser dehors : supprimer";
    if (typeof redraw === 'function') redraw();
    return true;
  }

  // Place l'accord dans l'emplacement voulu (même vide, avec des silences avant) ; sans cible : premier trou ou fin
  _placeEntry(entry, targetIndex = null, insert = false) {
    if (!entry.rhythm) entry.rhythm = [...this.defaultRhythm];
    if (!entry.offbeats) entry.offbeats = [...this.defaultOffbeats];
    if (!entry.accents) entry.accents = [...this.defaultAccents];
    if (!entry.arpeggios && this.defaultArpeggios.some(Boolean)) entry.arpeggios = [...this.defaultArpeggios];
    if (!entry.notePattern) entry.notePattern = this.defaultNotePattern.map(row => [...row]);
    if (!entry.noteStates && this.defaultNoteStates) {
      entry.noteStates = this.defaultNoteStates.map(row => [...row]);
    }
    if (!entry.noteTiming && this.defaultNoteTiming.length) {
      entry.noteTiming = this.defaultNoteTiming.map(timing => ({ ...timing }));
    }
    if (!entry.noteMuted && this.defaultNoteMuted.some(Boolean)) {
      entry.noteMuted = [...this.defaultNoteMuted];
    }
    let idx = targetIndex;
    if (idx === null || idx < 0) {
      const hole = this.steps.findIndex(s => !s);
      idx = hole >= 0 ? hole : this.steps.length;
    }
    if (idx >= this.maxSlots || (insert && this.steps.length >= this.maxSlots)) {
      this.statusHint = `La séquence est limitée à ${this.maxSlots} tuiles.`;
      if (typeof redraw === 'function') redraw();
      return false;
    }
    while (this.steps.length < idx) this.steps.push(null);
    if (insert) {
      this.steps.splice(idx, 0, entry);
      if (this.selectedSilence?.sectionIndex === this.sectionIndex && this.selectedSilence.stepIndex >= idx) {
        this.selectedSilence.stepIndex++;
      }
      const measures = this.sections[this.sectionIndex].drumMeasures;
      if (measures && idx < measures.length) {
        measures.splice(idx, 0, null);
        measures.length = Math.min(measures.length, this.maxSlots);
      }
      if (this.isPlaying && this.currentStepIndex >= idx) this.currentStepIndex++;
    } else this.steps[idx] = entry;
    this.sections[this.sectionIndex].slotCount = Math.min(
      this.maxSlots, Math.max(this._slotCount(), idx + 1)
    );
    this._ensureSlotVisible(idx);
    return true;
  }

  _trimTrailingGaps() {
    while (this.steps.length > 0 && !this.steps[this.steps.length - 1]) this.steps.pop();
    const measures = this.sections[this.sectionIndex].drumMeasures;
    if (measures && measures.length > this.steps.length) measures.length = this.steps.length;
    this.slotOffset = Math.min(this.slotOffset, this._maxSlotOffset());
  }

  _buildDefaultVoicing(chord) {
    let baseOctave = 4;
    let prevMidi = -1;
    return chord.notes.map(note => {
      let midi = (baseOctave + 1) * 12 + note.pc;
      if (midi <= prevMidi) midi += 12;
      prevMidi = midi;
      return midi;
    });
  }

  removeStep(index) {
    if (index >= 0 && index < this.steps.length) {
      this.steps[index] = null;
      this._trimTrailingGaps();
      if (this.steps.length === 0 && this.isPlaying) this.stop();
      if (typeof redraw === 'function') redraw();
    }
  }

  clear() {
    this.stop();
    this.steps = [];
    delete this.sections[this.sectionIndex].drumMeasures;
    this.selectedSilence = null;
    this.sections[this.sectionIndex].slotCount = PGMinSlots;
    this.slotOffset = 0;
    this.statusHint = "Glissez un degré ci-dessus ou appuyez sur Espace / Sustain";
    if (typeof redraw === 'function') redraw();
  }

  togglePlay(all = false) {
    if (this.isPlaying && this.playAll === all) this.stop();
    else this.play(all);
  }

  play(all = false, previewStep = null) {
    const first = all ? this.sections.findIndex(section => section.steps.length > 0) : this.sectionIndex;
    if (!previewStep && (first < 0 || this.sections[first].steps.length === 0)) {
      if (this.isPlaying) this.stop();
      this.statusHint = "Ajoutez au moins 1 accord dans la timeline avant de lancer PLAY !";
      if (typeof redraw === 'function') redraw();
      return;
    }

    if (this.isPlaying) this.stop();
    if (this._timerId !== null) clearInterval(this._timerId);
    if (this._countInTimer !== null) clearTimeout(this._countInTimer);
    this._timerId = null;
    this._countInTimer = null;
    this._cancelOffbeat();
    this._cancelStaccato();
    this._cancelPendingNotes();
    this._cancelPendingDrums();
    this.engine.clearNotes();
    this._heldNotes.clear();
    this._heldNoteDegrees.clear();
    this._heldStep = null;

    if (!previewStep) this.selectSection(first, false);
    this._previewStep = previewStep;
    this.isPlaying = true;
    this.slotOffset = Math.min(this.slotOffset, this._maxSlotOffset());
    this.playAll = all;
    this.currentStepIndex = -1;
    this._sectionPass = 0;
    this._drumBeatIndex = 0;
    this._playbackBpm = this.drumPreview ? this.drumBpm : null;
    this.countInBeat = 0;
    this._activeCountInBeats = this.countInBeats;
    if (!previewStep && this.countInBeats > 0) {
      this.countInBeat = 1;
      this._scheduleCountIn();
      if (typeof loop === 'function') loop();
      if (typeof redraw === 'function') redraw();
      return;
    }

    this._beginPlayback();
  }

  playRhythmPreview(includeSevenths = false) {
    if (this.isPlaying) this.stop();
    const location = this.selectedStepLocation();
    let step = location && this.sections[location.sectionIndex].steps[location.stepIndex];
    if (!step) {
      const tonic = this.engine.getDiatonicChords(includeSevenths).find(item => item.degreeNumber === 1);
      if (!tonic) {
        this.statusHint = "Impossible de trouver l'accord tonique de la gamme.";
        if (typeof redraw === 'function') redraw();
        return false;
      }
      step = { chord: tonic.chord, midiNotes: this._buildDefaultVoicing(tonic.chord) };
    }
    this.rhythmPreview = true;
    this.play(false, step);
    return this.isPlaying;
  }

  playDrumPreview() {
    if (this.isPlaying) this.stop();
    this.drumPreview = true;
    this.play(false, { beats: PGBeatsPerMeasure });
    return this.isPlaying;
  }

  _scheduleCountIn() {
    this._countInTimer = setTimeout(() => {
      this._countInTimer = null;
      if (!this.isPlaying) return;
      if (this.countInBeat >= this._activeCountInBeats) {
        this.countInBeat = 0;
        this._beginPlayback();
      } else {
        this.countInBeat++;
        this._scheduleCountIn();
        if (typeof redraw === 'function') redraw();
      }
    }, this._beatMs());
  }

  _beginPlayback() {
    this._triggerNextMeasure();
    if (this.isPlaying) this._triggerDrumStep(false);
    this._scheduleOffbeat();
    if (this.isPlaying && typeof this.onBeat === 'function') this.onBeat();

    if (this.isPlaying) this._timerId = setInterval(() => this._onBeat(), this._beatMs());

    if (typeof loop === 'function') loop();
  }

  stop() {
    this.isPlaying = false;
    this.rhythmPreview = false;
    this.drumPreview = false;
    this._playbackBpm = null;
    this._previewStep = null;
    this.slotOffset = Math.min(this.slotOffset, this._maxSlotOffset());
    this.countInBeat = 0;
    this.currentStepIndex = -1;
    this._sectionPass = 0;
    if (this._timerId !== null) {
      clearInterval(this._timerId);
      this._timerId = null;
    }
    if (this._countInTimer !== null) {
      clearTimeout(this._countInTimer);
      this._countInTimer = null;
    }
    this._cancelStaccato();
    this._cancelOffbeat();
    this._cancelPendingNotes();
    this._cancelPendingDrums();
    if (typeof this.onPlaybackStop === 'function') this.onPlaybackStop();
    this.engine.clearNotes();
    this._heldNotes.clear();
    this._heldNoteDegrees.clear();
    this._heldStep = null;
    if (typeof noLoop === 'function') noLoop();
    if (typeof redraw === 'function') redraw();
  }

  setBpm(newBpm) {
    this.bpm = Math.max(PGMinBpm, Math.min(PGMaxBpm, Math.round(newBpm)));
    if (this.isPlaying) {
      if (this._countInTimer !== null) {
        clearTimeout(this._countInTimer);
        this._scheduleCountIn();
        if (typeof redraw === 'function') redraw();
        return;
      }
      clearInterval(this._timerId);
      if (this._offbeatTimer !== null) {
        this._cancelOffbeat();
        this._scheduleOffbeat();
      }
      this.measureStartTime = millis();
      this._timerId = setInterval(() => this._onBeat(), this._beatMs());
    }
    if (typeof redraw === 'function') redraw();
  }

  _beatMs() {
    return (60 / (this._playbackBpm ?? this.bpm)) * 1000;
  }

  setHumanizer(enabled, amount) {
    if (typeof enabled !== 'boolean' || !Number.isInteger(amount) || amount < 0 || amount > 25) {
      throw new Error('Paramètres Humanizer invalides.');
    }
    this.humanizerEnabled = enabled;
    this.humanizerAmount = amount;
    if (typeof redraw === 'function') redraw();
  }

  _humanizedVelocity(velocity) {
    const variation = this.humanizerAmount / 100;
    return Math.max(1, Math.min(127, Math.round(velocity * (1 + (Math.random() * 2 - 1) * variation))));
  }

  _humanizedDelay() {
    return Math.random() * this._beatMs() * this.humanizerAmount / 100;
  }

  _cancelPendingNotes(midi = null) {
    if (midi === null) {
      for (const timer of this._recentOffs.values()) clearTimeout(timer);
      this._recentOffs.clear();
    }
    for (const [note, timers] of this._pendingNotes) {
      if (midi !== null && note !== midi) continue;
      if (timers.start !== null) clearTimeout(timers.start);
      if (timers.end !== null) clearTimeout(timers.end);
      this._pendingNotes.delete(note);
    }
  }

  _cancelPendingDrums() {
    for (const timer of this._pendingDrums) clearTimeout(timer);
    this._pendingDrums.clear();
  }

  // Durée d'une tuile en temps (4 par défaut = une mesure)
  _stepLength(step) {
    return step && PGBeatLevels.includes(step.beats) ? step.beats : PGBeatsPerMeasure;
  }

  _stepRhythm(step) {
    return step && step.rhythm ? step.rhythm : PGDefaultRhythm;
  }

  _stepOffbeats(step) {
    return step && step.offbeats ? step.offbeats : Array(PGBeatsPerMeasure).fill('hold');
  }

  _stepAccents(step) {
    return step && step.accents ? step.accents : Array(PGBeatsPerMeasure * 2).fill(false);
  }

  _stepArpeggios(step) {
    return step && step.arpeggios ? step.arpeggios : Array(PGBeatsPerMeasure * 2).fill(false);
  }

  _defaultNotePattern() {
    return PGNoteDegrees.map(() => Array(PGBeatsPerMeasure * 2).fill(true));
  }

  _stepNotePattern(step) {
    return step && step.notePattern ? step.notePattern : this._defaultNotePattern();
  }

  _rhythmState(rhythm, offbeats, subdivision) {
    return (subdivision % 2 ? offbeats : rhythm)[Math.floor(subdivision / 2)];
  }

  _noteStates(rhythm, offbeats, pattern) {
    return pattern.map(row => row.map((enabled, index) =>
      enabled ? this._rhythmState(rhythm, offbeats, index) : 'rest'));
  }

  defaultNoteState(degreeIndex, subdivision) {
    if (this.defaultNoteMuted[degreeIndex]) return 'rest';
    return this.defaultNoteStates
      ? this.defaultNoteStates[degreeIndex][subdivision]
      : this.defaultNotePattern[degreeIndex][subdivision]
        ? this._rhythmState(this.defaultRhythm, this.defaultOffbeats, subdivision) : 'rest';
  }

  _noteSegments(states) {
    return states.flatMap((row, degree) => {
      const segments = [];
      let segment = null;
      row.forEach((state, index) => {
        if (state === 'hit' || state === 'staccato') {
          segment = { degree, start: index, end: index, carried: false, staccato: state === 'staccato' };
          segments.push(segment);
          if (state === 'staccato') segment = null;
        } else if (state === 'hold') {
          if (index === 0) {
            segment = { degree, start: 0, end: 0, carried: true, staccato: false };
            segments.push(segment);
          } else if (segment) {
            segment.end = index;
          }
        } else {
          segment = null;
        }
      });
      return segments;
    });
  }

  _segmentsWithTiming(states, timings) {
    return this._noteSegments(states).map(segment => {
      const start = timings.find(item => item.degree === segment.degree &&
        item.index === segment.start && item.edge === 'start');
      const end = timings.find(item => item.degree === segment.degree &&
        item.index === segment.end && item.edge === 'end');
      return { ...segment, startTick: start ? start.tick : 0, endTick: end ? end.tick : segment.staccato ? 3 : 6 };
    });
  }

  defaultNoteSegments() {
    const original = this.defaultNoteStates ||
      this._noteStates(this.defaultRhythm, this.defaultOffbeats, this.defaultNotePattern);
    const states = this._mutedNoteStates(original, this.defaultNoteMuted);
    return this._segmentsWithTiming(states, this.defaultNoteTiming);
  }

  _mutedNoteStates(states, muted) {
    return muted?.some(Boolean)
      ? states.map((row, degree) => muted[degree] ? row.map(() => 'rest') : row)
      : states;
  }

  toggleDefaultNoteRow(degreeIndex) {
    if (!Number.isInteger(degreeIndex) || degreeIndex < 0 || degreeIndex >= PGNoteDegrees.length) {
      throw new Error('Ligne de note invalide');
    }
    this.defaultNoteMuted[degreeIndex] = !this.defaultNoteMuted[degreeIndex];
    if (typeof redraw === 'function') redraw();
  }

  setDefaultNoteTiming(degree, index, edge, tick) {
    if (!Number.isInteger(degree) || !Number.isInteger(index) ||
        !['start', 'end'].includes(edge) || !PGNoteTimingTicks.includes(tick)) {
      throw new Error('Réglage de segment invalide');
    }
    const segment = this.defaultNoteSegments().find(item => item.degree === degree &&
      (edge === 'start' ? !item.carried && item.start === index : item.end === index));
    if (!segment) throw new Error('Extrémité de segment invalide');
    const startTick = edge === 'start' ? tick : segment.startTick;
    const endTick = edge === 'end' ? tick : segment.endTick;
    if (segment.start * 6 + startTick > segment.end * 6 + endTick) return false;
    this.defaultNoteTiming = this.defaultNoteTiming.filter(item =>
      item.degree !== degree || item.index !== index || item.edge !== edge);
    const defaultTick = edge === 'start' ? 0 : segment.staccato ? 3 : 6;
    if (tick !== defaultTick) this.defaultNoteTiming.push({ degree, index, edge, tick });
    if (typeof redraw === 'function') redraw();
    return true;
  }

  // Déplace une extrémité de segment à une position absolue (en sixièmes de case depuis le début de la mesure),
  // en étendant ou raccourcissant la tenue sur les cases voisines. Retourne la nouvelle case de l'extrémité.
  moveDefaultNoteEdge(degree, index, edge, absTick) {
    const cells = PGBeatsPerMeasure * 2;
    if (!Number.isInteger(degree) || !Number.isInteger(index) || !['start', 'end'].includes(edge) ||
        !Number.isFinite(absTick)) {
      throw new Error('Réglage de segment invalide');
    }
    const segment = this.defaultNoteSegments().find(item => item.degree === degree &&
      (edge === 'start' ? !item.carried && item.start === index : item.end === index));
    if (!segment) throw new Error('Extrémité de segment invalide');
    const startAbs = segment.start * 6 + segment.startTick;
    const endAbs = segment.end * 6 + segment.endTick;
    const target = edge === 'start' ? Math.min(Math.max(0, absTick), endAbs) : Math.max(Math.min(cells * 6, absTick), startAbs);
    let cell = Math.min(cells - 1, Math.floor(target / 6));
    const position = target - cell * 6;
    let tick = PGNoteTimingTicks.reduce((nearest, value) =>
      Math.abs(value - position) < Math.abs(nearest - position) ? value : nearest);
    if (edge === 'end' && tick === 0 && cell - 1 >= segment.start) { cell--; tick = 6; }
    if (edge === 'start' && tick === 6 && cell + 1 <= segment.end) { cell++; tick = 0; }

    const states = (this.defaultNoteStates ||
      this._noteStates(this.defaultRhythm, this.defaultOffbeats, this.defaultNotePattern)).map(row => [...row]);
    const before = JSON.stringify([states, this.defaultNoteTiming]);
    const row = states[degree];
    if (edge === 'end') {
      if (cell > segment.end) {
        for (let i = segment.end + 1; i <= cell; i++) {
          if (row[i] !== 'rest') { cell = i - 1; tick = 6; break; }
        }
        if (cell > segment.end) {
          if (segment.staccato) row[segment.end] = 'hit';
          for (let i = segment.end + 1; i <= cell; i++) row[i] = 'hold';
        }
      } else {
        for (let i = cell + 1; i <= segment.end; i++) row[i] = 'rest';
      }
    } else if (cell < segment.start) {
      for (let i = segment.start - 1; i >= cell; i--) {
        if (row[i] !== 'rest') { cell = i + 1; tick = 0; break; }
      }
      if (cell < segment.start) {
        row[cell] = 'hit';
        for (let i = cell + 1; i <= segment.start; i++) row[i] = 'hold';
      }
    } else if (cell > segment.start) {
      for (let i = segment.start; i < cell; i++) row[i] = 'rest';
      if (row[cell] !== 'staccato') row[cell] = 'hit';
    }
    const staccato = segment.staccato && row[segment.end] === 'staccato';
    const defaultTick = edge === 'start' ? 0 : staccato && cell === segment.end ? 3 : 6;
    const oldIndex = edge === 'start' ? segment.start : segment.end;
    this.defaultNoteTiming = this.defaultNoteTiming.filter(item => item.degree !== degree || item.edge !== edge ||
      (item.index !== oldIndex && item.index !== cell));
    if (tick !== defaultTick) this.defaultNoteTiming.push({ degree, index: cell, edge, tick });
    this.defaultNoteStates = states;
    this._resetDefaultNoteStatesIfOriginal();
    this._pruneDefaultNoteTiming();
    const changed = before !== JSON.stringify([this.defaultNoteStates || this._noteStates(
      this.defaultRhythm, this.defaultOffbeats, this.defaultNotePattern), this.defaultNoteTiming]);
    if (changed && typeof redraw === 'function') redraw();
    return { index: cell, changed };
  }

  _resetDefaultNoteStatesIfOriginal() {
    const original = this._noteStates(this.defaultRhythm, this.defaultOffbeats, this.defaultNotePattern);
    if (this.defaultNoteStates.every((states, degree) =>
      states.every((state, index) => state === original[degree][index]))) {
      this.defaultNoteStates = null;
    }
  }

  _pruneNoteTiming(states, timings) {
    const segments = this._noteSegments(states);
    let kept = timings.filter(item => segments.some(segment => segment.degree === item.degree &&
      (item.edge === 'start' ? !segment.carried && segment.start === item.index : segment.end === item.index)));
    for (const segment of this._segmentsWithTiming(states, kept)) {
      if (segment.start * 6 + segment.startTick > segment.end * 6 + segment.endTick) {
        kept = kept.filter(item => item.degree !== segment.degree ||
          !((item.edge === 'start' && item.index === segment.start) ||
            (item.edge === 'end' && item.index === segment.end)));
      }
    }
    return kept;
  }

  _pruneDefaultNoteTiming() {
    const states = this.defaultNoteStates ||
      this._noteStates(this.defaultRhythm, this.defaultOffbeats, this.defaultNotePattern);
    this.defaultNoteTiming = this._pruneNoteTiming(states, this.defaultNoteTiming);
  }

  _noteActivity(rhythm, offbeats, pattern) {
    const activity = PGNoteDegrees.map(() => []);
    let held = PGNoteDegrees.map(() => rhythm[0] === 'hold');
    for (let subdivision = 0; subdivision < PGBeatsPerMeasure * 2; subdivision++) {
      const state = this._rhythmState(rhythm, offbeats, subdivision);
      const current = pattern.map((row, degree) =>
        state === 'rest' ? false : state === 'hold' ? held[degree] && row[subdivision] : row[subdivision]);
      current.forEach((value, degree) => activity[degree].push(value));
      held = state === 'staccato' ? PGNoteDegrees.map(() => false) : current;
    }
    return activity;
  }

  _previousNoteActivity(rhythm, offbeats, activity, subdivision) {
    if (subdivision === 0) return PGNoteDegrees.map(() => true);
    if (this._rhythmState(rhythm, offbeats, subdivision - 1) === 'staccato') {
      return PGNoteDegrees.map(() => false);
    }
    return activity.map(row => row[subdivision - 1]);
  }

  _normalizeRhythm(rhythm, offbeats, accents, pattern) {
    for (let subdivision = 0; subdivision < PGBeatsPerMeasure * 2; subdivision++) {
      const states = subdivision % 2 ? offbeats : rhythm;
      const beat = Math.floor(subdivision / 2);
      let state = states[beat];
      if (state === 'hold' && subdivision > 0) {
        const activity = this._noteActivity(rhythm, offbeats, pattern);
        if (!this._previousNoteActivity(rhythm, offbeats, activity, subdivision).some(Boolean)) {
          state = states[beat] = 'rest';
        }
      }
      if (state === 'rest') {
        for (const row of pattern) row[subdivision] = false;
        accents[subdivision] = false;
      }
    }
  }

  _setRhythmState(rhythm, offbeats, accents, pattern, subdivision, state) {
    const activity = this._noteActivity(rhythm, offbeats, pattern);
    const previous = this._previousNoteActivity(rhythm, offbeats, activity, subdivision);
    if (state === 'hold' && !previous.some(Boolean)) state = 'hit';
    const visible = activity.map(row => row[subdivision]);
    if (state === 'rest') {
      for (const row of pattern) row[subdivision] = false;
    } else if (!visible.some(Boolean)) {
      pattern.forEach((row, degree) => { row[subdivision] = state === 'hold' ? previous[degree] : true; });
    } else if (this._rhythmState(rhythm, offbeats, subdivision) === 'hold') {
      pattern.forEach((row, degree) => { row[subdivision] = visible[degree]; });
    }
    (subdivision % 2 ? offbeats : rhythm)[Math.floor(subdivision / 2)] = state;
    if (!['hit', 'staccato'].includes(state)) accents[subdivision] = false;
    this._normalizeRhythm(rhythm, offbeats, accents, pattern);
  }

  defaultNoteActivity() {
    return this._noteActivity(this.defaultRhythm, this.defaultOffbeats, this.defaultNotePattern);
  }

  changeDefaultNote(degreeIndex, subdivision) {
    if (!Number.isInteger(degreeIndex) || degreeIndex < 0 || degreeIndex >= PGNoteDegrees.length ||
        !Number.isInteger(subdivision) || subdivision < 0 || subdivision >= PGBeatsPerMeasure * 2) {
      throw new Error('Case de note invalide');
    }
    if (!this.defaultNoteStates) {
      this.defaultNoteStates = this._noteStates(this.defaultRhythm, this.defaultOffbeats, this.defaultNotePattern);
    }
    const row = this.defaultNoteStates[degreeIndex];
    if (this.defaultNoteMuted[degreeIndex]) {
      this.defaultNoteMuted[degreeIndex] = false;
      row[subdivision] = 'hit';
    } else {
      row[subdivision] = PGNoteStates[(PGNoteStates.indexOf(row[subdivision]) + 1) % PGNoteStates.length];
    }
    const original = this._noteStates(this.defaultRhythm, this.defaultOffbeats, this.defaultNotePattern);
    if (this.defaultNoteStates.every((states, degree) =>
      states.every((state, index) => state === original[degree][index]))) {
      this.defaultNoteStates = null;
    }
    this._pruneDefaultNoteTiming();
    if (typeof redraw === 'function') redraw();
  }

  defaultRhythmOrOffbeats(subdivision) {
    return subdivision % 2 ? this.defaultOffbeats : this.defaultRhythm;
  }

  _notesForSubdivision(step, pattern, subdivision) {
    if (pattern.every(row => row[subdivision])) return [...step.midiNotes];
    const pcs = new Set();
    step.chord.intervals.forEach((interval, index) => {
      const degree = interval.degree;
      const simple = ((Math.abs(degree) - 1) % 7) + 1;
      const row = simple === 1 ? 0
        : degree === 9 || simple === 6 || simple === 7 ? 3
          : simple === 2 || simple === 3 || simple === 4 ? 1 : 2;
      if (pattern[row][subdivision]) pcs.add(step.chord.notes[index].pc);
    });
    return step.midiNotes.filter(midi => pcs.has(midi % 12));
  }

  _defaultDrumPattern() {
    return {
      kick: Array.from({ length: PGBeatsPerMeasure * 2 }, (_, index) => index % 2 === 0),
      snare: Array(PGBeatsPerMeasure * 2).fill(false),
      hihat: Array(PGBeatsPerMeasure * 2).fill('off')
    };
  }

  _copyDrumPattern(pattern) {
    return { kick: [...pattern.kick], snare: [...pattern.snare], hihat: [...pattern.hihat] };
  }

  _copyDrumSettings(settings) {
    return { pattern: this._copyDrumPattern(settings.pattern), bpm: settings.bpm };
  }

  _moveDrumMeasure(from, to, insert) {
    const measures = this.sections[this.sectionIndex].drumMeasures;
    if (!measures) return;
    while (measures.length <= Math.max(from, to)) measures.push(null);
    if (insert) {
      const [settings] = measures.splice(from, 1);
      measures.splice(to, 0, settings);
    } else {
      [measures[from], measures[to]] = [measures[to], measures[from]];
    }
    while (measures.length && !measures[measures.length - 1]) measures.pop();
  }

  _drumSettings(sectionIndex, stepIndex) {
    const section = this.sections[sectionIndex];
    return section.drumMeasures?.[stepIndex] || section.drumDefaults ||
      this.allDrumDefaults || { pattern: this.baseDrumPattern, bpm: null };
  }

  // Sélectionne une mesure (tuile ou silence) et retourne à la sélection si la section est vide.
  _selectMeasure(sectionIndex, stepIndex) {
    this.selectSection(sectionIndex);
    const step = this.steps[stepIndex];
    this.selectedStep = step || null;
    this.selectedSilence = !step && stepIndex >= 0 && stepIndex < this.steps.length
      ? { sectionIndex, stepIndex } : null;
  }

  navigateMeasure(direction) {
    const location = this.selectedMeasureLocation();
    let sectionIndex = location ? location.sectionIndex : this.sectionIndex;
    let stepIndex = location ? location.stepIndex + direction
      : direction > 0 ? 0 : this.sections[sectionIndex].steps.length - 1;
    while (stepIndex < 0 || stepIndex >= this.sections[sectionIndex].steps.length) {
      sectionIndex += direction;
      if (sectionIndex < 0 || sectionIndex >= this.sections.length) return false;
      stepIndex = direction > 0 ? 0 : this.sections[sectionIndex].steps.length - 1;
    }
    this._selectMeasure(sectionIndex, stepIndex);
    return true;
  }

  navigateSection(direction) {
    const location = this.selectedMeasureLocation();
    const sectionIndex = (location ? location.sectionIndex : this.sectionIndex) + direction;
    if (sectionIndex < 0 || sectionIndex >= this.sections.length) return false;
    const length = this.sections[sectionIndex].steps.length;
    this._selectMeasure(sectionIndex, length ? Math.min(location ? location.stepIndex : 0, length - 1) : -1);
    return true;
  }

  selectedMeasureLocation() {
    const location = this.selectedStepLocation();
    if (location) return location;
    const selected = this.selectedSilence;
    return selected && selected.sectionIndex === this.sectionIndex &&
      selected.stepIndex < this.steps.length && !this.steps[selected.stepIndex] ? selected : null;
  }

  loadCurrentDrumSettings() {
    const location = this.isPlaying && !this._previewStep
      ? { sectionIndex: this.sectionIndex, stepIndex: this.currentStepIndex }
      : this.selectedMeasureLocation();
    if (!location || location.stepIndex < 0) return;
    const settings = this._drumSettings(location.sectionIndex, location.stepIndex);
    this.drumPattern = this._copyDrumPattern(settings.pattern);
    this.drumBpm = settings.bpm;
  }

  applyDrumSettings(scope) {
    if (this.isPlaying) {
      window.alert("Arrêtez la lecture avant d'appliquer la batterie.");
      return false;
    }
    if (this.drumBpm !== null && (!Number.isInteger(this.drumBpm) ||
        this.drumBpm < PGMinBpm || this.drumBpm > PGMaxBpm)) {
      window.alert(`Le BPM doit être compris entre ${PGMinBpm} et ${PGMaxBpm}.`);
      return false;
    }
    const settings = { pattern: this.drumPattern, bpm: this.drumBpm };
    if (scope === 'measure') {
      const location = this.selectedMeasureLocation();
      if (!location) {
        window.alert("Sélectionnez d'abord une mesure.");
        return false;
      }
      const section = this.sections[location.sectionIndex];
      if (!section.drumMeasures) section.drumMeasures = [];
      while (section.drumMeasures.length <= location.stepIndex) section.drumMeasures.push(null);
      section.drumMeasures[location.stepIndex] = this._copyDrumSettings(settings);
    } else if (scope === 'section' || scope === 'all') {
      const sections = scope === 'section' ? [this.sections[this.sectionIndex]] : this.sections;
      if (scope === 'all') {
        this.allDrumDefaults = this._copyDrumSettings(settings);
      }
      for (const section of sections) {
        section.drumDefaults = this._copyDrumSettings(settings);
        delete section.drumMeasures;
      }
    } else {
      window.alert("Portée d'application invalide.");
      return false;
    }
    if (typeof redraw === 'function') redraw();
    return true;
  }

  setDrumPreset(name) {
    if (!Object.prototype.hasOwnProperty.call(PGDrumPresets, name)) {
      throw new Error('Motif de batterie invalide');
    }
    const preset = PGDrumPresets[name];
    this.drumPattern = {
      kick: Array.from({ length: PGBeatsPerMeasure * 2 }, (_, index) => preset.kick.includes(index + 1)),
      snare: Array.from({ length: PGBeatsPerMeasure * 2 }, (_, index) => preset.snare.includes(index + 1)),
      hihat: Array.from({ length: PGBeatsPerMeasure * 2 }, (_, index) =>
        preset.hihat.includes(index + 1) ? 'closed' : 'off')
    };
    if (typeof redraw === 'function') redraw();
  }

  changeDrumStep(instrument, index) {
    if (!['kick', 'snare', 'hihat'].includes(instrument) ||
        !Number.isInteger(index) || index < 0 || index >= PGBeatsPerMeasure * 2) {
      throw new Error('Case de batterie invalide');
    }
    const row = this.drumPattern[instrument];
    if (instrument === 'hihat') {
      const states = ['off', 'closed', 'open'];
      row[index] = states[(states.indexOf(row[index]) + 1) % states.length];
    } else {
      row[index] = !row[index];
    }
    if (typeof redraw === 'function') redraw();
  }

  _triggerDrumStep(offbeat) {
    if (typeof this.onDrumStep !== 'function') return;
    const index = this._drumBeatIndex * 2 + Number(offbeat);
    const pattern = this.drumPreview || this.rhythmPreview || !this.isPlaying
      ? this.drumPattern : this._drumSettings(this.sectionIndex, this.currentStepIndex).pattern;
    const notes = [];
    if (pattern.kick[index]) notes.push(PGDrumNotes.kick);
    if (pattern.snare[index]) notes.push(PGDrumNotes.snare);
    const hihat = pattern.hihat[index];
    if (hihat !== 'off') notes.push(PGDrumNotes[hihat]);
    if (!this.humanizerEnabled || this.humanizerAmount === 0) {
      this.onDrumStep(notes, index);
      return;
    }
    for (const note of notes) {
      const velocity = this._humanizedVelocity(PGDrumVelocity);
      const timer = setTimeout(() => {
        this._pendingDrums.delete(timer);
        this.onDrumStep([note], index, velocity);
      }, this._humanizedDelay());
      this._pendingDrums.add(timer);
    }
  }

  selectedStepLocation() {
    for (let sectionIndex = 0; sectionIndex < this.sections.length; sectionIndex++) {
      const stepIndex = this.sections[sectionIndex].steps.indexOf(this.selectedStep);
      if (this.selectedStep && stepIndex !== -1) return { sectionIndex, stepIndex };
    }
    return null;
  }

  loadCurrentStepRhythm() {
    const location = !this.isPlaying && this.selectedStepLocation();
    const step = this.isPlaying
      ? this.steps[this.currentStepIndex]
      : location && this.sections[location.sectionIndex].steps[location.stepIndex];
    if (!step) return;
    this.defaultRhythm = [...this._stepRhythm(step)];
    this.defaultOffbeats = [...this._stepOffbeats(step)];
    this.defaultAccents = [...this._stepAccents(step)];
    this.defaultArpeggios = [...this._stepArpeggios(step)];
    this.defaultNotePattern = this._stepNotePattern(step).map(row => [...row]);
    this.defaultNoteStates = step.noteStates ? step.noteStates.map(row => [...row]) : null;
    this.defaultNoteTiming = (step.noteTiming || []).map(item => ({ ...item }));
    this.defaultNoteMuted = step.noteMuted ? [...step.noteMuted] : Array(PGNoteDegrees.length).fill(false);
  }

  applyRhythm(scope) {
    if (this.isPlaying) {
      window.alert("Arrêtez la lecture avant d'appliquer le rythme.");
      return false;
    }
    const location = this.selectedStepLocation();
    let targets;
    if (scope === 'measure') {
      targets = location ? [this.sections[location.sectionIndex].steps[location.stepIndex]] : [];
    } else if (scope === 'section') {
      targets = this.steps.filter(Boolean);
    } else if (scope === 'all') {
      targets = this.sections.flatMap(section => section.steps.filter(Boolean));
    } else {
      window.alert("Portée d'application invalide.");
      return false;
    }
    if (!targets.length) {
      window.alert(scope === 'measure' ? "Sélectionnez d'abord une tuile." : "Aucune tuile dans la portée choisie.");
      return false;
    }
    for (const step of targets) {
      step.rhythm = [...this.defaultRhythm];
      step.offbeats = [...this.defaultOffbeats];
      step.accents = [...this.defaultAccents];
      if (this.defaultArpeggios.some(Boolean)) step.arpeggios = [...this.defaultArpeggios];
      else delete step.arpeggios;
      step.notePattern = this.defaultNotePattern.map(row => [...row]);
      if (this.defaultNoteStates) step.noteStates = this.defaultNoteStates.map(row => [...row]);
      else delete step.noteStates;
      if (this.defaultNoteTiming.length) step.noteTiming = this.defaultNoteTiming.map(item => ({ ...item }));
      else delete step.noteTiming;
      if (this.defaultNoteMuted.some(Boolean)) step.noteMuted = [...this.defaultNoteMuted];
      else delete step.noteMuted;
    }
    if (typeof redraw === 'function') redraw();
    return true;
  }

  _nextRhythmState(state) {
    return PGRhythmStates[(PGRhythmStates.indexOf(state) + 1) % PGRhythmStates.length];
  }

  changeDefaultRhythm(index) {
    if (this.defaultNoteStates) {
      this._changeNoteStateColumn(this.defaultNoteStates, this.defaultRhythm, this.defaultOffbeats,
        this.defaultAccents, index * 2);
      this._clearInactiveArpeggios(this.defaultRhythm, this.defaultOffbeats, this.defaultArpeggios);
      this._pruneDefaultNoteTiming();
      if (typeof redraw === 'function') redraw();
      return;
    }
    this._setRhythmState(this.defaultRhythm, this.defaultOffbeats, this.defaultAccents,
      this.defaultNotePattern, index * 2, this._nextRhythmState(this.defaultRhythm[index]));
    this._clearInactiveArpeggios(this.defaultRhythm, this.defaultOffbeats, this.defaultArpeggios);
    this._pruneDefaultNoteTiming();
    if (typeof redraw === 'function') redraw();
  }

  changeDefaultOffbeat(index) {
    if (this.defaultNoteStates) {
      this._changeNoteStateColumn(this.defaultNoteStates, this.defaultRhythm, this.defaultOffbeats,
        this.defaultAccents, index * 2 + 1);
      this._clearInactiveArpeggios(this.defaultRhythm, this.defaultOffbeats, this.defaultArpeggios);
      this._pruneDefaultNoteTiming();
      if (typeof redraw === 'function') redraw();
      return;
    }
    this._setRhythmState(this.defaultRhythm, this.defaultOffbeats, this.defaultAccents,
      this.defaultNotePattern, index * 2 + 1, this._nextRhythmState(this.defaultOffbeats[index]));
    this._clearInactiveArpeggios(this.defaultRhythm, this.defaultOffbeats, this.defaultArpeggios);
    this._pruneDefaultNoteTiming();
    if (typeof redraw === 'function') redraw();
  }

  _setAccent(index, enabled) {
    if (this.defaultNoteStates) {
      if (enabled) {
        if (!this.defaultNoteStates.some(row => ['hit', 'staccato'].includes(row[index]))) {
          this.defaultNoteStates.forEach(row => { row[index] = 'hit'; });
        }
        if (!['hit', 'staccato'].includes(this._rhythmState(this.defaultRhythm, this.defaultOffbeats, index))) {
          this.defaultRhythmOrOffbeats(index)[Math.floor(index / 2)] = 'hit';
        }
      }
      this.defaultAccents[index] = enabled;
      return;
    }
    if (enabled && !['hit', 'staccato'].includes(this._rhythmState(this.defaultRhythm, this.defaultOffbeats, index))) {
      this._setRhythmState(this.defaultRhythm, this.defaultOffbeats, this.defaultAccents,
        this.defaultNotePattern, index, 'hit');
    }
    this.defaultAccents[index] = enabled;
  }

  setAccents(accents) {
    this.defaultAccents = [...accents];
    this.defaultArpeggios.fill(false);
    this.defaultRhythm = Array.from({ length: PGBeatsPerMeasure }, (_, beat) =>
      accents[beat * 2] ? 'hit' : 'hold');
    this.defaultOffbeats = Array.from({ length: PGBeatsPerMeasure }, (_, beat) =>
      accents[beat * 2 + 1] ? 'hit' : 'hold');
    this.defaultNotePattern = this._defaultNotePattern();
    this.defaultNoteStates = null;
    this.defaultNoteTiming = [];
    this.defaultNoteMuted.fill(false);
    if (typeof redraw === 'function') redraw();
  }

  _chordPlayingPresetStates(preset, isolatedDegree) {
    if (!['pompe', 'short', 'inverse'].includes(preset) ||
        !Number.isInteger(isolatedDegree) || isolatedDegree < 0 || isolatedDegree >= PGNoteDegrees.length) {
      throw new Error('Motif d’accord invalide');
    }
    return PGNoteDegrees.map((_, degree) =>
      Array.from({ length: PGBeatsPerMeasure * 2 }, (_, index) => {
        const isolatedTurn = Boolean(index % 2) !== (preset === 'inverse');
        const attacks = (degree === isolatedDegree) === isolatedTurn;
        return attacks ? (preset === 'short' ? 'staccato' : 'hit')
          : (preset === 'short' ? 'rest' : 'hold');
      }));
  }

  chordPlayingPresetDegree(preset) {
    if (!this.defaultNoteStates || this.defaultNoteMuted.some(Boolean) || this.defaultNoteTiming.length) return -1;
    return PGNoteDegrees.findIndex((_, degree) =>
      this._chordPlayingPresetStates(preset, degree).every((row, i) =>
        row.every((state, j) => this.defaultNoteStates[i][j] === state)));
  }

  setChordPlayingPreset(preset) {
    const degree = (this.chordPlayingPresetDegree(preset) + 1) % PGNoteDegrees.length;
    const states = this._chordPlayingPresetStates(preset, degree);
    this.defaultRhythm.fill('hit');
    this.defaultOffbeats.fill('hit');
    this.defaultNotePattern = this._defaultNotePattern();
    this.defaultNoteStates = states;
    this.defaultNoteTiming = [];
    this.defaultNoteMuted.fill(false);
    if (typeof redraw === 'function') redraw();
  }

  toggleAccent(index) {
    if (!Number.isInteger(index) || index < 0 || index >= PGBeatsPerMeasure * 2) {
      throw new Error('Accent invalide');
    }
    if (this.defaultAccents[index]) {
      this._setAccent(index, false);
      this.defaultArpeggios[index] = true;
    } else if (this.defaultArpeggios[index]) {
      this.defaultArpeggios[index] = false;
    } else {
      this._setAccent(index, true);
    }
    this._pruneDefaultNoteTiming();
    if (typeof redraw === 'function') redraw();
  }

  _clearInactiveArpeggios(rhythm, offbeats, arpeggios) {
    if (!arpeggios) return;
    arpeggios.forEach((enabled, index) => {
      if (enabled && !['hit', 'staccato'].includes(this._rhythmState(rhythm, offbeats, index))) {
        arpeggios[index] = false;
      }
    });
  }

  changeStepRhythm(index, beat) {
    const step = this.steps[index];
    if (!step || this.isPlaying || !this.maximized) return;
    if (!step.rhythm) step.rhythm = [...PGDefaultRhythm];
    if (!step.offbeats) step.offbeats = [...this._stepOffbeats(step)];
    if (!step.accents) step.accents = [...this._stepAccents(step)];
    if (!step.notePattern) step.notePattern = this._defaultNotePattern();
    if (step.noteStates) {
      this._changeNoteStateColumn(step.noteStates, step.rhythm, step.offbeats, step.accents, beat * 2);
      this._clearInactiveArpeggios(step.rhythm, step.offbeats, step.arpeggios);
      if (step.noteTiming) step.noteTiming = this._pruneNoteTiming(step.noteStates, step.noteTiming);
      if (typeof redraw === 'function') redraw();
      return;
    }
    this._setRhythmState(step.rhythm, step.offbeats, step.accents, step.notePattern,
      beat * 2, this._nextRhythmState(step.rhythm[beat]));
    this._clearInactiveArpeggios(step.rhythm, step.offbeats, step.arpeggios);
    if (step.noteTiming) {
      step.noteTiming = this._pruneNoteTiming(this._noteStates(step.rhythm, step.offbeats, step.notePattern), step.noteTiming);
    }
    if (typeof redraw === 'function') redraw();
  }

  _changeNoteStateColumn(noteStates, rhythm, offbeats, accents, subdivision) {
    const states = noteStates.map(row => row[subdivision]);
    const state = states.every(value => value === states[0]) ? this._nextRhythmState(states[0]) : 'hit';
    noteStates.forEach(row => { row[subdivision] = state; });
    (subdivision % 2 ? offbeats : rhythm)[Math.floor(subdivision / 2)] = state;
    if (!['hit', 'staccato'].includes(state)) accents[subdivision] = false;
  }

  _cancelStaccato(release = false) {
    if (this._staccatoTimer === null) return;
    clearTimeout(this._staccatoTimer);
    this._staccatoTimer = null;
    const releaseNotes = this._staccatoRelease;
    this._staccatoRelease = null;
    if (release && releaseNotes) releaseNotes();
  }

  _noteDegreesForStep(step) {
    const degrees = new Map();
    for (let degree = 0; degree < PGNoteDegrees.length; degree++) {
      const pattern = PGNoteDegrees.map((_, row) => Array(PGBeatsPerMeasure * 2).fill(row === degree));
      for (const midi of this._notesForSubdivision(step, pattern, 0)) degrees.set(midi, degree);
    }
    for (const midi of step.midiNotes) {
      if (!degrees.has(midi)) degrees.set(midi, -1);
    }
    return degrees;
  }

  _playIndividualNotes(step, noteStates, subdivision, accents) {
    if (this._heldEpoch !== (this.engine.clearEpoch || 0)) {
      this._cancelPendingNotes();
      this._heldNotes.clear();
      this._heldNoteDegrees.clear();
      this._heldStep = null;
    }
    if (this._heldStep && this._heldNoteDegrees.size === 0) {
      const degrees = this._noteDegreesForStep(this._heldStep);
      for (const midi of this._heldNotes) this._heldNoteDegrees.set(midi, degrees.get(midi));
    }

    const degrees = this._noteDegreesForStep(step);
    const attacks = new Map([...degrees].filter(([, degree]) => degree < 0
      ? noteStates.every(row => ['hit', 'staccato'].includes(row[subdivision]))
      : ['hit', 'staccato'].includes(noteStates[degree][subdivision])));
    const retriggered = new Set([...attacks.keys()].filter(midi =>
      (this._heldNotes.has(midi) && this.engine.activeNotes.has(midi)) || this._recentOffs.has(midi)));
    for (const midi of this._heldNotes) {
      const degree = this._heldNoteDegrees.get(midi);
      const held = degree < 0
        ? noteStates.every(row => row[subdivision] === 'hold')
        : noteStates[degree][subdivision] === 'hold';
      if (!held || attacks.has(midi)) {
        this._cancelPendingNotes(midi);
        this.engine.noteOff(midi);
        this._heldNotes.delete(midi);
        this._heldNoteDegrees.delete(midi);
      }
    }

    this._heldStep = step;
    this._heldEpoch = this.engine.clearEpoch || 0;
    const epoch = this._heldEpoch;
    const velocity = accents[subdivision] ? PGAccentVelocity : PGNoteVelocity;
    const humanized = this.humanizerEnabled && this.humanizerAmount > 0;
    const staccatoNotes = [];
    let maxStaccatoDelay = 0;
    for (const [midi, degree] of attacks) {
      const staccato = noteStates[degree < 0 ? 0 : degree][subdivision] === 'staccato';
      const noteVelocity = humanized ? this._humanizedVelocity(velocity) : velocity;
      const delay = Math.max(retriggered.has(midi) ? PGRetriggerGapMs : 0,
        humanized ? this._humanizedDelay() : 0);
      this._heldNotes.add(midi);
      this._heldNoteDegrees.set(midi, degree);
      if (staccato) {
        staccatoNotes.push(midi);
        maxStaccatoDelay = Math.max(maxStaccatoDelay, delay);
      }
      if (delay === 0) {
        this.engine.noteOn(midi, { velocity: noteVelocity });
        continue;
      }
      const timers = { start: null, end: null };
      timers.start = setTimeout(() => {
        timers.start = null;
        if (epoch !== (this.engine.clearEpoch || 0) || !this._heldNotes.has(midi)) {
          this._pendingNotes.delete(midi);
          return;
        }
        this.engine.noteOn(midi, { velocity: noteVelocity });
        if (staccato) {
          timers.end = setTimeout(() => {
            timers.end = null;
            if (epoch === (this.engine.clearEpoch || 0)) this.engine.noteOff(midi);
            this._heldNotes.delete(midi);
            this._heldNoteDegrees.delete(midi);
            this._pendingNotes.delete(midi);
          }, this._beatMs() * PGStaccatoFraction);
        } else {
          this._pendingNotes.delete(midi);
        }
      }, delay);
      this._pendingNotes.set(midi, timers);
    }
    if (staccatoNotes.length) {
      this._staccatoRelease = () => {
        if ((this.engine.clearEpoch || 0) !== epoch) return;
        for (const midi of staccatoNotes) {
          if (!this._heldNotes.has(midi)) continue;
          this._cancelPendingNotes(midi);
          this.engine.noteOff(midi);
          this._heldNotes.delete(midi);
          this._heldNoteDegrees.delete(midi);
        }
      };
      this._staccatoTimer = setTimeout(() => {
        this._staccatoTimer = null;
        const releaseNotes = this._staccatoRelease;
        this._staccatoRelease = null;
        if (releaseNotes) releaseNotes();
      }, this._beatMs() * PGStaccatoFraction + maxStaccatoDelay);
    }
    this._scheduleEarlyReleases(noteStates, subdivision);
  }

  // Une note tenue qui sera réattaquée à la subdivision suivante est relâchée un peu avant :
  // l'attaque reste pile sur le temps et la note a le temps de s'éteindre (comme un doigt qui se lève).
  _scheduleEarlyReleases(states, subdivision) {
    const next = subdivision + 1;
    if (next >= PGBeatsPerMeasure * 2) return;
    // Après un contretemps, la subdivision suivante est dans le temps suivant : seulement si la tuile continue
    if (subdivision % 2 === 1 && !(this._beatsLeft > 0)) return;
    const cellMs = this._beatMs() / 2;
    const gap = Math.min(PGRetriggerGapMs, cellMs / 4);
    const releaseMs = cellMs - gap;
    const epoch = this._heldEpoch;
    for (const midi of this._heldNotes) {
      const degree = this._heldNoteDegrees.get(midi);
      if (degree === undefined || !this.engine.activeNotes.has(midi)) continue;
      const attacked = degree < 0
        ? states.every(row => ['hit', 'staccato'].includes(row[next]))
        : ['hit', 'staccato'].includes(states[degree][next]);
      const timers = this._pendingNotes.get(midi) || { start: null, end: null };
      if (!attacked || timers.end !== null) continue;
      timers.end = setTimeout(() => {
        timers.end = null;
        if (timers.start === null) this._pendingNotes.delete(midi);
        if (epoch !== (this.engine.clearEpoch || 0) || !this._heldNotes.has(midi)) return;
        this.engine.noteOff(midi);
        this._heldNotes.delete(midi);
        this._heldNoteDegrees.delete(midi);
        // Si le temps suivant arrive avant la fin de cet intervalle (timer en retard), l'attaque sera décalée
        clearTimeout(this._recentOffs.get(midi));
        this._recentOffs.set(midi, setTimeout(() => this._recentOffs.delete(midi), gap));
      }, releaseMs);
      this._pendingNotes.set(midi, timers);
    }
  }

  _canArpeggiate(step, states, timings, subdivision) {
    const degrees = this._noteDegreesForStep(step);
    if (degrees.size < 2) return false;
    const segments = this._segmentsWithTiming(states, timings);
    let attackState = null;
    for (const degree of degrees.values()) {
      if (degree < 0 && !states.every(row => row[subdivision] === states[0][subdivision])) return false;
      const row = degree < 0 ? 0 : degree;
      const state = states[row][subdivision];
      if (!['hit', 'staccato'].includes(state) || (attackState && state !== attackState)) return false;
      attackState = state;
      const segment = segments.find(item => item.degree === row && item.start === subdivision && !item.carried);
      if (!segment || timings.some(item => item.degree === row &&
          ((item.edge === 'start' && item.index === segment.start) ||
           (item.edge === 'end' && item.index === segment.end)))) return false;
    }
    return true;
  }

  _playTimedNotes(step, states, timings, subdivision, accents, arpeggiate = false) {
    if (this._heldEpoch !== (this.engine.clearEpoch || 0)) {
      this._cancelPendingNotes();
      this._heldNotes.clear();
      this._heldNoteDegrees.clear();
      this._heldStep = null;
    }
    if (this._heldStep && this._heldNoteDegrees.size === 0) {
      const degrees = this._noteDegreesForStep(this._heldStep);
      for (const midi of this._heldNotes) this._heldNoteDegrees.set(midi, degrees.get(midi));
    }
    const segments = this._segmentsWithTiming(states, timings);
    const degrees = this._noteDegreesForStep(step);
    const attacks = new Map([...degrees].filter(([, degree]) => degree < 0
      ? states.every(row => ['hit', 'staccato'].includes(row[subdivision]))
      : ['hit', 'staccato'].includes(states[degree][subdivision])));
    const retriggered = new Set([...attacks.keys()].filter(midi =>
      (this._heldNotes.has(midi) && this.engine.activeNotes.has(midi)) || this._recentOffs.has(midi)));
    for (const midi of this._heldNotes) {
      const degree = this._heldNoteDegrees.get(midi);
      const held = degree < 0
        ? states.every(row => row[subdivision] === 'hold')
        : states[degree][subdivision] === 'hold';
      if (!held || attacks.has(midi)) {
        this._cancelPendingNotes(midi);
        this.engine.noteOff(midi);
        this._heldNotes.delete(midi);
        this._heldNoteDegrees.delete(midi);
      }
    }

    this._heldStep = step;
    this._heldEpoch = this.engine.clearEpoch || 0;
    const epoch = this._heldEpoch;
    const cellMs = this._beatMs() / 2;
    const velocity = accents[subdivision] ? PGAccentVelocity : PGNoteVelocity;
    const humanized = this.humanizerEnabled && this.humanizerAmount > 0;
    const orderedAttacks = [...attacks];
    if (arpeggiate) orderedAttacks.sort((a, b) => a[0] - b[0]);
    const available = arpeggiate && states[orderedAttacks[0][1] < 0 ? 0 : orderedAttacks[0][1]][subdivision] === 'staccato'
      ? this._beatMs() * PGStaccatoFraction : cellMs;
    const arpeggioGap = arpeggiate && retriggered.size ? Math.min(PGRetriggerGapMs, available / 4) : 0;
    const spacing = arpeggiate ? Math.min(PGArpeggioSpacingMs,
      (available - arpeggioGap) / 2 / (orderedAttacks.length - 1)) : 0;
    const sharedDelay = arpeggiate && humanized
      ? Math.min(this._humanizedDelay(), Math.max(0, available - spacing * (orderedAttacks.length - 1) - 0.001)) : 0;
    for (const [position, [midi, degree]] of orderedAttacks.entries()) {
      const row = degree < 0 ? 0 : degree;
      const segment = segments.find(item => item.degree === row && item.start === subdivision && !item.carried);
      const duration = (segment.end - segment.start + (segment.endTick - segment.startTick) / 6) * cellMs;
      if (duration <= 0) continue;
      const humanDelay = arpeggiate ? sharedDelay
        : humanized ? Math.min(this._humanizedDelay(), Math.max(0, duration - 0.001)) : 0;
      const delay = arpeggiate ? Math.max(arpeggioGap, humanDelay) + position * spacing
        : Math.max(segment.startTick * cellMs / 6 + humanDelay,
          retriggered.has(midi) ? Math.min(PGRetriggerGapMs, duration / 2) : 0);
      const noteVelocity = humanized ? this._humanizedVelocity(velocity) : velocity;
      this._heldNotes.add(midi);
      this._heldNoteDegrees.set(midi, degree);
      if (delay === 0) {
        this.engine.noteOn(midi, { velocity: noteVelocity });
      } else {
        const timers = { start: null, end: null };
        timers.start = setTimeout(() => {
          timers.start = null;
          if (epoch === (this.engine.clearEpoch || 0) && this._heldNotes.has(midi)) {
            this.engine.noteOn(midi, { velocity: noteVelocity });
          }
          if (timers.end === null) this._pendingNotes.delete(midi);
        }, delay);
        this._pendingNotes.set(midi, timers);
      }
    }

    for (const midi of this._heldNotes) {
      const degree = this._heldNoteDegrees.get(midi);
      const segment = segments.find(item => item.degree === (degree < 0 ? 0 : degree) &&
        item.start <= subdivision && item.end === subdivision);
      if (!segment || (segment.endTick === 6 && !segment.staccato)) continue;
      const timers = this._pendingNotes.get(midi) || { start: null, end: null };
      const release = () => {
        const started = timers.start === null;
        this._cancelPendingNotes(midi);
        if (epoch === (this.engine.clearEpoch || 0) && this._heldNotes.has(midi)) {
          if (started) this.engine.noteOff(midi);
          this._heldNotes.delete(midi);
          this._heldNoteDegrees.delete(midi);
        }
      };
      if (segment.endTick === 0) {
        release();
      } else {
        timers.end = setTimeout(release, segment.endTick * cellMs / 6);
        this._pendingNotes.set(midi, timers);
      }
    }
    this._scheduleEarlyReleases(states, subdivision);
  }

  _playStepBeat(step, beat, offbeat = false) {
    this._cancelStaccato(true);
    if (!step) {
      if (!offbeat) {
        this._cancelPendingNotes();
        this.engine.clearNotes();
        this._heldNotes.clear();
        this._heldNoteDegrees.clear();
        this._heldStep = null;
      }
      return;
    }
    const index = beat % PGBeatsPerMeasure;
    const preview = this.isPlaying && this.rhythmPreview;
    const subdivision = index * 2 + Number(offbeat);
    let noteStates = preview ? this.defaultNoteStates : step.noteStates;
    const noteTiming = preview ? this.defaultNoteTiming : step.noteTiming;
    const noteMuted = preview ? this.defaultNoteMuted : step.noteMuted;
    if (noteMuted?.some(Boolean)) {
      noteStates = this._mutedNoteStates(noteStates || this._noteStates(
        preview ? this.defaultRhythm : this._stepRhythm(step),
        preview ? this.defaultOffbeats : this._stepOffbeats(step),
        preview ? this.defaultNotePattern : this._stepNotePattern(step)), noteMuted);
    }
    const arpeggios = preview ? this.defaultArpeggios : this._stepArpeggios(step);
    if (arpeggios[subdivision]) {
      const states = noteStates || this._noteStates(
        preview ? this.defaultRhythm : this._stepRhythm(step),
        preview ? this.defaultOffbeats : this._stepOffbeats(step),
        preview ? this.defaultNotePattern : this._stepNotePattern(step));
      const timings = noteTiming || [];
      if (this._canArpeggiate(step, states, timings, subdivision)) {
        this._playTimedNotes(step, states, timings, subdivision,
          preview ? this.defaultAccents : this._stepAccents(step), true);
        return;
      }
    }
    if (noteTiming?.length) {
      const states = noteStates || this._noteStates(
        preview ? this.defaultRhythm : this._stepRhythm(step),
        preview ? this.defaultOffbeats : this._stepOffbeats(step),
        preview ? this.defaultNotePattern : this._stepNotePattern(step));
      this._playTimedNotes(step, states, noteTiming, subdivision,
        preview ? this.defaultAccents : this._stepAccents(step));
      return;
    }
    if (noteStates) {
      this._playIndividualNotes(step, noteStates, subdivision,
        preview ? this.defaultAccents : this._stepAccents(step));
      return;
    }
    const state = (preview
      ? (offbeat ? this.defaultOffbeats : this.defaultRhythm)
      : (offbeat ? this._stepOffbeats(step) : this._stepRhythm(step)))[index];
    const pattern = preview ? this.defaultNotePattern : this._stepNotePattern(step);
    if (state === 'hold') {
      if (this._heldStep && this._heldEpoch === (this.engine.clearEpoch || 0)) {
        const allowed = this._heldNoteDegrees.size
          ? new Set([...this._heldNoteDegrees].filter(([, degree]) => degree < 0
            ? pattern.every(row => row[subdivision]) : pattern[degree][subdivision]).map(([midi]) => midi))
          : new Set(this._notesForSubdivision(this._heldStep, pattern, subdivision));
        for (const midi of this._heldNotes) {
          if (!allowed.has(midi)) {
            this._cancelPendingNotes(midi);
            this.engine.noteOff(midi);
            this._heldNotes.delete(midi);
            this._heldNoteDegrees.delete(midi);
          }
        }
      } else {
        this._cancelPendingNotes();
        this._heldNotes.clear();
        this._heldNoteDegrees.clear();
        this._heldStep = null;
      }
      return;
    }
    this._cancelPendingNotes();
    this.engine.clearNotes();
    this._heldNotes.clear();
    this._heldNoteDegrees.clear();
    this._heldStep = null;
    if (state === 'rest') return;
    const accents = preview ? this.defaultAccents : this._stepAccents(step);
    const velocity = accents[index * 2 + Number(offbeat)] ? PGAccentVelocity : PGNoteVelocity;
    const notes = [...new Set(this._notesForSubdivision(step, pattern, index * 2 + Number(offbeat)))];
    this._heldNotes = new Set(notes);
    this._heldStep = step;
    this._heldEpoch = this.engine.clearEpoch || 0;
    const humanized = this.humanizerEnabled && this.humanizerAmount > 0;
    for (const midi of notes) {
      if (!humanized) {
        this.engine.noteOn(midi, { velocity });
        continue;
      }
      const noteVelocity = this._humanizedVelocity(velocity);
      const timers = { start: null, end: null };
      timers.start = setTimeout(() => {
        timers.start = null;
        if (this._heldEpoch !== (this.engine.clearEpoch || 0) || !this._heldNotes.has(midi)) {
          this._pendingNotes.delete(midi);
          return;
        }
        this.engine.noteOn(midi, { velocity: noteVelocity });
        if (state === 'staccato') {
          timers.end = setTimeout(() => {
            timers.end = null;
            if (this._heldEpoch === (this.engine.clearEpoch || 0)) this.engine.noteOff(midi);
            this._heldNotes.delete(midi);
            this._pendingNotes.delete(midi);
          }, this._beatMs() * PGStaccatoFraction);
        } else {
          this._pendingNotes.delete(midi);
        }
      }, this._humanizedDelay());
      this._pendingNotes.set(midi, timers);
    }
    if (state === 'staccato' && notes.length) {
      const clearEpoch = this.engine.clearEpoch || 0;
      this._staccatoRelease = () => {
        if ((this.engine.clearEpoch || 0) === clearEpoch) {
          this._cancelPendingNotes();
          for (const midi of notes) this.engine.noteOff(midi);
          this._heldNotes.clear();
          this._heldStep = null;
        }
      };
      this._staccatoTimer = setTimeout(() => {
        this._staccatoTimer = null;
        const releaseNotes = this._staccatoRelease;
        this._staccatoRelease = null;
        if (releaseNotes) releaseNotes();
      }, this._beatMs() * (PGStaccatoFraction + (humanized ? this.humanizerAmount / 100 : 0)));
    }
  }

  _cancelOffbeat() {
    if (this._offbeatTimer !== null) clearTimeout(this._offbeatTimer);
    this._offbeatTimer = null;
  }

  _scheduleOffbeat() {
    this._offbeatPlayed = false;
    if (!this.isPlaying) return;
    this._offbeatTimer = setTimeout(() => {
      this._offbeatTimer = null;
      this._offbeatPlayed = true;
      if (!this.drumPreview) this._playStepBeat(this._playingStep(), this._stepBeatIndex, true);
      this._triggerDrumStep(true);
    }, this._beatMs() / 2);
  }

  // direction +1 : ×2 (jusqu'à ×4) ; -1 : ÷2 (jusqu'à 1 temps)
  changeStepBeats(index, direction) {
    const step = this.steps[index];
    if (!step) return false;
    const level = PGBeatLevels.indexOf(this._stepLength(step)) + direction;
    if (level < 0 || level >= PGBeatLevels.length) return false;
    step.beats = PGBeatLevels[level];
    if (typeof redraw === 'function') redraw();
    return true;
  }

  _sectionRepeat(section) {
    return section.repeat ?? 1;
  }

  changeSectionRepeat(index, direction) {
    const section = this.sections[index];
    if (!section || (direction !== -1 && direction !== 1)) return false;
    const repeat = this._sectionRepeat(section);
    const next = direction > 0 ? (repeat < 2 ? 2 : 4) : (repeat > 2 ? 2 : 1);
    if (next === repeat) return false;
    section.repeat = next;
    if (typeof redraw === 'function') redraw();
    return true;
  }

  _onBeat() {
    this._cancelOffbeat();
    this.measureStartTime = millis();
    if (this._beatsLeft > 0) {
      this._beatsLeft--;
      this._stepBeatIndex++;
      if (!this.drumPreview) this._playStepBeat(this._playingStep(), this._stepBeatIndex);
    } else {
      this._triggerNextMeasure();
    }
    if (this._stepBeatIndex !== 0 || !this._resetDrumBeat) {
      this._drumBeatIndex = (this._drumBeatIndex + 1) % PGBeatsPerMeasure;
    }
    if (this.isPlaying) this._triggerDrumStep(false);
    this._scheduleOffbeat();
    if (this.isPlaying && typeof this.onBeat === 'function') this.onBeat();
  }

  // Position (en temps) dans la tuile en cours, et temps total de la tuile
  _stepPosition() {
    const elapsed = Math.max(0, millis() - (this.measureStartTime || millis()));
    const beat = Math.min(this._stepBeats - 0.001, this._stepBeatIndex + elapsed / this._beatMs());
    return { beat, total: this._stepBeats };
  }

  // Facteur de taille des textes et repères des tuiles en mode agrandi
  _fontK() {
    return this.maximized ? PGMaxFontScale : 1;
  }

  _beatButtonRects(slot) {
    const k = this._fontK();
    const w = Math.min(rf(PGBeatBtnW) * k, slot.w * 0.32);
    const h = Math.min(rf(PGBeatBtnH) * k, slot.h * 0.3);
    const y = slot.y + slot.h - h - 1;
    return {
      less: { x: slot.x + 1, y, w, h },
      more: { x: slot.x + slot.w - w - 1, y, w, h }
    };
  }

  _bpmWidth() {
    push();
    textStyle(BOLD);
    textSize(rf(PGHeaderFont));
    const digits = String(PGMaxBpm).length;
    const labelWidth = Math.max(...Array.from({ length: 10 }, (_, n) =>
      textWidth(`${String(n).repeat(digits)} BPM`)));
    // p5 ignore les espaces en fin de chaîne dans textWidth.
    const spaceWidth = textWidth('M M') - textWidth('MM');
    const signWidth = Math.max(textWidth('−'), textWidth('+'));
    const w = 2 * signWidth + labelWidth + 2 * spaceWidth
      + rf(PGHeaderFont) * PGBpmBoxPadding;
    pop();
    return w;
  }

  _bpmZones(x, w) {
    const zoneW = w / (2 * PGBpmClickSteps.length);
    return PGBpmClickSteps.flatMap((step, index) => [
      { x: x + w / 2 - (index + 1) * zoneW, w: zoneW, step: -step },
      { x: x + w / 2 + index * zoneW, w: zoneW, step }
    ]);
  }

  _headerLayout() {
    const gap = rx(PGSlotGap);
    const playW = rx(PGPlayBtnW);
    const bpmW = this._bpmWidth();
    const capW = rx(PGCaptureBtnW);
    const iconW = rx(PGIconBtnW);
    const clrW = rx(PGClearBtnW);
    const required = playW * 2 + bpmW + capW + iconW * 3 + clrW + gap * 7;
    const scale = appIsCompact() ? Math.min(1, this.width / required) : 1;
    return {
      scale, gap: gap * scale, playW: playW * scale, bpmW: bpmW * scale,
      capW: capW * scale, iconW: iconW * scale, clrW: clrW * scale
    };
  }

  handleMouseWheel(mx, my, delta) {
    const slotY = this.y + ry(PGHeaderH) + ry(1.0);
    if (this._timelineItemCount() <= PGVisibleSlots || mx < this.x || mx > this.x + this.width ||
        my < slotY || my > this.y + this.height || delta === 0) return false;
    this._scrollTimeline(Math.sign(delta));
    return true;
  }

  _triggerNextMeasure() {
    if (this._previewStep) {
      this.currentStepIndex = -1;
      this.measureStartTime = millis();
      this._stepBeats = this._stepLength(this._previewStep);
      this._stepBeatIndex = 0;
      this._beatsLeft = this._stepBeats - 1;
      this._resetDrumBeat = false;
      if (!this.drumPreview) this._playStepBeat(this._previewStep, 0);
      return;
    }
    if (this.steps.length === 0) {
      this.stop();
      return;
    }

    if (this.currentStepIndex + 1 >= this.steps.length) {
      this._sectionPass++;
      if (this._sectionPass >= this._sectionRepeat(this.sections[this.sectionIndex])) {
        this._sectionPass = 0;
        if (this.playAll) {
          let next = this.sectionIndex;
          do {
            next = (next + 1) % this.sections.length;
          } while (next !== this.sectionIndex && this.sections[next].steps.length === 0);
          this.selectSection(next, false);
        }
      }
      this.currentStepIndex = -1;
    }
    this.currentStepIndex = (this.currentStepIndex + 1) % this.steps.length;
    this._ensureSlotVisible(this.currentStepIndex);
    this.measureStartTime = millis();
    const section = this.sections[this.sectionIndex];
    const settings = this._drumSettings(this.sectionIndex, this.currentStepIndex);
    this._resetDrumBeat = Boolean(section.drumDefaults || section.drumMeasures?.[this.currentStepIndex] || this.allDrumDefaults);
    if (this._resetDrumBeat) this._drumBeatIndex = 0;
    const previousBpm = this._beatMs();
    this._playbackBpm = settings.bpm;
    if (this._timerId !== null && this._beatMs() !== previousBpm) {
      clearInterval(this._timerId);
      this._timerId = setInterval(() => this._onBeat(), this._beatMs());
    }

    const step = this.steps.at(this.currentStepIndex);
    this._stepBeats = this._stepLength(step);
    this._stepBeatIndex = 0;
    this._beatsLeft = this._stepBeats - 1;
    if (step && step.fretboard && typeof this.applyFretboardState === 'function') this.applyFretboardState(step.fretboard);
    this._playStepBeat(step, 0);
  }

  _playingStep() {
    return this._previewStep || this.steps.at(this.currentStepIndex);
  }
  startExternalDrag(chord, card, zoom, startX, startY, midiNotes = null) {
    const analysis = this.engine.currentScale.analyzeChord(chord);
    this.draggedPayload = {
      source: 'grid', chord, analysis, card: { ...card }, zoom, startX, startY, moved: false, midiNotes
    };
  }

  containsPoint(mx, my) {
    return this.sectionRects.some(r => mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h) ||
      (mx >= this.x && mx <= this.x + this.width && my >= this.y - 6 && my <= this.y + this.height + 6);
  }

  clearSelection() {
    if (!this.selectedStep && !this.selectedSilence) return;
    this.selectedStep = null;
    this.selectedSilence = null;
    if (typeof redraw === 'function') redraw();
  }

  handleMousePressed(mx, my, button = LEFT) {
    const onSectionScroll = this.sectionRects.some(r =>
      (r.action === 'up' || r.action === 'down') &&
      mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h);
    if (!onSectionScroll && (mx < this.x || mx > this.x + this.width || my < this.y - 6 || my > this.y + this.height + 6)) {
      return false;
    }

    const isRightClick = (button === RIGHT || button === 'right' || button === 2);
    const hy = this.y;
    const headerH = ry(PGHeaderH);
    const { playW, bpmW, capW, clrW, gap } = this._headerLayout();

    // 1. Lecture de la section ou de toutes les sections
    if (!isRightClick && mx >= this.x && mx <= this.x + playW && my >= hy - 2 && my <= hy + headerH + 2) {
      this.togglePlay(false);
      return true;
    }
    const playAllX = this.x + playW + gap;
    if (!isRightClick && mx >= playAllX && mx <= playAllX + playW && my >= hy - 2 && my <= hy + headerH + 2) {
      this.togglePlay(true);
      return true;
    }

    // 2. Contrôleur BPM
    const bpmX = playAllX + playW + gap;
    if (!isRightClick && mx >= bpmX && mx <= bpmX + bpmW && my >= hy - 2 && my <= hy + headerH + 2) {
      const zone = this._bpmZones(bpmX, bpmW).find(z => mx >= z.x && mx <= z.x + z.w);
      if (zone) this.setBpm(this.bpm + zone.step);
      return true;
    }

    // 3. Capture de l'accord ou réglage de la pédale
    const capX = bpmX + bpmW + gap;
    if (!isRightClick && mx >= capX && mx <= capX + capW && my >= hy - 2 && my <= hy + headerH + 2) {
      if (this.engine.currentChord) {
        this.captureCurrentChord();
      } else {
        this.sustainCaptureEnabled = !this.sustainCaptureEnabled;
        this.statusHint = this.sustainCaptureEnabled
          ? 'Capture par pédale activée'
          : 'Capture par pédale désactivée';
        if (typeof redraw === 'function') redraw();
      }
      return true;
    }

    // 3b. Boutons Enregistrer / Charger
    const icons = this._iconButtonRects();
    for (const [key, r] of [['load', icons.load], ['save', icons.save]]) {
      if (!isRightClick && mx >= r.x && mx <= r.x + r.w && my >= hy - 2 && my <= hy + headerH + 2) {
        if (key === 'save') {
          if (this._hasSequenceContent()) this.saveSequence();
        }
        else this.loadSequence();
        return true;
      }
    }

    // 4. Bouton "Vider"
    const expand = this._expandBtnRect();
    if (!isRightClick && mx >= expand.x && mx <= expand.x + expand.w && my >= hy - 2 && my <= hy + headerH + 2) {
      this.toggleMaximized();
      return true;
    }
    const clrX = this.x + this.width - clrW;
    if (!isRightClick && mx >= clrX && mx <= clrX + clrW && my >= hy - 2 && my <= hy + headerH + 2) {
      this.clear();
      return true;
    }

    if (!isRightClick) {
      for (const r of [...this.sectionRects].reverse()) {
        if (mx < r.x || mx > r.x + r.w || my < r.y || my > r.y + r.h) continue;
        if (r.action === 'select' && this.maximized) {
          const row = this.sectionRows.find(row => row.index === r.index);
          this.draggedPayload = {
            source: 'section', fromIndex: r.index, startX: mx, startY: my,
            moved: false, width: row.w, height: row.h
          };
        } else if (r.action === 'select') this.selectSection(r.index);
        else if (r.action === 'delete') this.deleteSection(r.index);
        else if (r.action === 'add') this.addSection();
        else if (r.action === 'repeatLess' || r.action === 'repeatMore') {
          this.changeSectionRepeat(r.index, r.action === 'repeatLess' ? -1 : 1);
        }
        else if (r.action === 'up' || r.action === 'down') {
          const change = r.action === 'up' ? -1 : 1;
          this.sectionOffset = Math.max(0, Math.min(this.sections.length - PGSectionVisible, this.sectionOffset + change));
          if (typeof redraw === 'function') redraw();
        }
        return true;
      }
    }

    if (!isRightClick) {
      const scroll = this.slotScrollRects.find(r =>
        mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h);
      if (scroll) {
        this._scrollTimeline(scroll.direction);
        return true;
      }
    }

    if (!isRightClick && this.slotExpandRect &&
        mx >= this.slotExpandRect.x && mx <= this.slotExpandRect.x + this.slotExpandRect.w &&
        my >= this.slotExpandRect.y && my <= this.slotExpandRect.y + this.slotExpandRect.h) {
      this._expandSlots();
      return true;
    }

    // 5. Interaction sur les tuiles de la timeline
    for (let slot of this.slotRects) {
      if (mx >= slot.x && mx <= slot.x + slot.w && my >= slot.y && my <= slot.y + slot.h) {
        if (slot.index < this.steps.length && this.steps[slot.index]) {
          if (!isRightClick) {
            this.selectedStep = this.steps[slot.index];
            this.selectedSilence = null;
            if (typeof redraw === 'function') redraw();
            if (this.maximized && !this.isPlaying) {
              const beat = this._rhythmHit(slot, mx, my);
              if (beat !== null) {
                this.changeStepRhythm(slot.index, beat);
                return true;
              }
            }
            const btns = this._beatButtonRects(slot);
            for (const [key, direction] of [['less', -1], ['more', 1]]) {
              const r = btns[key];
              if (mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h) {
                this.changeStepBeats(slot.index, direction);
                return true;
              }
            }
          }
          if (isRightClick) {
            this.removeStep(slot.index);
            return true;
          }

          const step = this.steps.at(slot.index);
          this.engine.clearNotes();
          if (step.fretboard && typeof this.applyFretboardState === 'function') this.applyFretboardState(step.fretboard);
          for (let midi of step.midiNotes) this.engine.noteOn(midi);
          if (this.engine.currentScale.type === 'pentatonic') this.engine.selectGridChord(step.chord);

          this.draggedPayload = {
            source: 'progression',
            chord: step.chord,
            analysis: step.analysis,
            fromIndex: slot.index,
            startX: mx,
            startY: my,
            moved: false,
            width: slot.w,
            height: slot.h,
            step
          };
          return true;
        }
        if (!isRightClick && !this.isPlaying && slot.index < this.steps.length) {
          this.selectedStep = null;
          this.selectedSilence = { sectionIndex: this.sectionIndex, stepIndex: slot.index };
          if (typeof redraw === 'function') redraw();
          return true;
        }
      }
    }

    return false;
  }

  _dragDeletes(mx, my) {
    const drag = this.draggedPayload;
    return drag && drag.source === 'progression'
      && Math.hypot(mx - drag.startX, my - drag.startY) >= PGDragThreshold
      && (mx < this.x || mx > this.x + this.width || my < this.y || my > this.y + this.height);
  }

  handleMouseDragged(mx, my) {
    const drag = this.draggedPayload;
    if (drag && Math.hypot(mx - drag.startX, my - drag.startY) >= PGDragThreshold) drag.moved = true;
    if (!drag || drag.source !== 'section' || !drag.moved) return;
    const scroll = this.sectionRects.find(r => (r.action === 'up' || r.action === 'down') &&
      mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h);
    const direction = scroll ? (scroll.action === 'up' ? -1 : 1) : 0;
    if (this._sectionDragScroll?.direction === direction) return;
    this._stopSectionDragScroll();
    if (direction) {
      const advance = () => {
        const next = Math.max(0, Math.min(this.sections.length - PGSectionVisible, this.sectionOffset + direction));
        if (next === this.sectionOffset) return;
        this.sectionOffset = next;
        if (typeof redraw === 'function') redraw();
      };
      advance();
      this._sectionDragScroll = { direction, timer: setInterval(advance, PGSectionDragScrollMs) };
    }
  }

  _stopSectionDragScroll() {
    if (this._sectionDragScroll) clearInterval(this._sectionDragScroll.timer);
    this._sectionDragScroll = null;
  }

  _sectionDragTarget(mx, my) {
    const drag = this.draggedPayload;
    if (!drag || drag.source !== 'section' || !drag.moved) return null;
    return this.sectionRows.find(row => row.index !== drag.fromIndex &&
      mx >= row.x && mx <= row.x + row.w && my >= row.y && my <= row.y + row.h) || null;
  }

  _copySection(from, to) {
    const source = this.sections[from];
    const target = this.sections[to];
    if (!source || !target || from === to) return false;
    if ((target.steps.some(Boolean) || target.drumDefaults || target.drumMeasures?.some(Boolean)) &&
        !window.confirm(`Remplacer le contenu de la section « ${target.name} » ?`)) return false;
    const steps = source.steps.map(step => step && ({
      ...step,
      chord: this._deserializeChord(this._serializeChord(step.chord)),
      analysis: { ...step.analysis },
      midiNotes: [...step.midiNotes],
      rhythm: [...this._stepRhythm(step)],
      offbeats: [...this._stepOffbeats(step)],
      accents: [...this._stepAccents(step)],
      ...(step.arpeggios?.some(Boolean) ? { arpeggios: [...step.arpeggios] } : {}),
      notePattern: this._stepNotePattern(step).map(row => [...row]),
      ...(step.noteStates ? { noteStates: step.noteStates.map(row => [...row]) } : {}),
      ...(step.noteTiming ? { noteTiming: step.noteTiming.map(item => ({ ...item })) } : {}),
      ...(step.noteMuted ? { noteMuted: [...step.noteMuted] } : {}),
      ...(step.fretboard ? { fretboard: { ...step.fretboard } } : {})
    }));
    if (this.isPlaying && this.sectionIndex === to) this.stop();
    target.steps = steps;
    if (this.selectedSilence?.sectionIndex === to) this.selectedSilence = null;
    if (source.drumDefaults) target.drumDefaults = this._copyDrumSettings(source.drumDefaults);
    else delete target.drumDefaults;
    if (source.drumMeasures) {
      target.drumMeasures = source.drumMeasures.map(settings => settings && this._copyDrumSettings(settings));
    } else delete target.drumMeasures;
    target.slotCount = Math.min(
      this.maxSlots, Math.max(source.slotCount || PGMinSlots, steps.length)
    );
    target.repeat = this._sectionRepeat(source);
    if (this.sectionIndex === to) this.slotOffset = Math.min(this.slotOffset, this._maxSlotOffset());
    if (typeof redraw === 'function') redraw();
    return true;
  }

  _dragTarget(mx, my) {
    const drag = this.draggedPayload;
    if (!drag || drag.source === 'section' || !drag.moved) return null;
    for (let i = 0; i < this.slotRects.length; i++) {
      const slot = this.slotRects[i];
      if (my < slot.y || my > slot.y + slot.h) continue;
      const next = this.slotRects[i + 1];
      if (next && mx > slot.x + slot.w && mx < next.x) {
        return { ...slot, mode: 'insert', index: slot.index + 1, lineX: (slot.x + slot.w + next.x) / 2 };
      }
      if (mx < slot.x || mx > slot.x + slot.w) continue;
      const fraction = (mx - slot.x) / slot.w;
      if (fraction < 1 / 6) {
        return { ...slot, mode: 'insert', index: slot.index, lineX: slot.x };
      }
      if (fraction > 5 / 6) {
        return { ...slot, mode: 'insert', index: slot.index + 1, lineX: slot.x + slot.w };
      }
      if (drag.source === 'progression' && slot.index === drag.fromIndex) return null;
      return { ...slot, mode: 'replace' };
    }
    return null;
  }

  handleMouseReleased(mx, my) {
    if (!this.draggedPayload) return false;

    this._stopSectionDragScroll();
    if (this.draggedPayload.source === 'section') {
      const drag = this.draggedPayload;
      const target = this._sectionDragTarget(mx, my);
      this.draggedPayload = null;
      if (target) this._copySection(drag.fromIndex, target.index);
      else if (!drag.moved && this.sectionRows.some(row => row.index === drag.fromIndex &&
        mx >= row.x && mx <= row.x + row.w && my >= row.y && my <= row.y + row.h)) {
        this.selectSection(drag.fromIndex);
      }
      if (typeof redraw === 'function') redraw();
      return true;
    }

    if (this._dragDeletes(mx, my)) {
      const index = this.draggedPayload.fromIndex;
      this.draggedPayload = null;
      this.removeStep(index);
      return true;
    }

    if (this.slotExpandRect && mx >= this.slotExpandRect.x && mx <= this.slotExpandRect.x + this.slotExpandRect.w &&
        my >= this.slotExpandRect.y && my <= this.slotExpandRect.y + this.slotExpandRect.h) {
      if (this.draggedPayload.source === 'grid') {
        this.addChordObject(this.draggedPayload.chord, null, false, this.draggedPayload.midiNotes);
      } else if (this.draggedPayload.source === 'progression') {
        const from = this.draggedPayload.fromIndex;
        const [step] = this.steps.splice(from, 1);
        this.steps.push(step);
        this._moveDrumMeasure(from, this.steps.length - 1, true);
        if (this.isPlaying && this.currentStepIndex === from) this.currentStepIndex = this.steps.length - 1;
        else if (this.isPlaying && this.currentStepIndex > from) this.currentStepIndex--;
        this.slotOffset = Math.min(this.slotOffset, this._maxSlotOffset());
      }
      this.draggedPayload = null;
      if (typeof redraw === 'function') redraw();
      return true;
    }

    const target = this._dragTarget(mx, my);
    if (target) {
      const drag = this.draggedPayload;
      if (drag.source === 'grid') {
        this.addChordObject(drag.chord, target.index, target.mode === 'insert', drag.midiNotes);
      } else if (target.mode === 'insert') {
        const [step] = this.steps.splice(drag.fromIndex, 1);
        const index = Math.min(this.steps.length, target.index - (drag.fromIndex < target.index ? 1 : 0));
        this.steps.splice(index, 0, step);
        this._moveDrumMeasure(drag.fromIndex, index, true);
        if (this.isPlaying && this.currentStepIndex === drag.fromIndex) this.currentStepIndex = index;
        else if (this.isPlaying && this.currentStepIndex >= 0) {
          if (drag.fromIndex < this.currentStepIndex) this.currentStepIndex--;
          if (index <= this.currentStepIndex) this.currentStepIndex++;
        }
        this._ensureSlotVisible(index);
      } else {
        const moved = this.steps[drag.fromIndex];
        const displaced = this.steps[target.index] || null;
        this.steps[drag.fromIndex] = displaced;
        while (this.steps.length <= target.index) this.steps.push(null);
        this.steps[target.index] = moved;
        this._moveDrumMeasure(drag.fromIndex, target.index, false);
        if (this.isPlaying && this.currentStepIndex === drag.fromIndex) this.currentStepIndex = target.index;
        else if (this.isPlaying && this.currentStepIndex === target.index && displaced) this.currentStepIndex = drag.fromIndex;
        this._trimTrailingGaps();
      }
      this.draggedPayload = null;
      if (typeof redraw === 'function') redraw();
      return true;
    }

    this.draggedPayload = null;
    if (typeof redraw === 'function') redraw();
    return false;
  }
  // --- Sauvegarde / chargement JSON ---
  _serializeChord(chord) {
    return {
      root: chord.root.getName({ latin: false, forcedNote: chord.rootLetter, includeOctave: false }),
      degrees: chord.degrees,
      inversion: chord.inversion || 0,
      ...(chord.omittedFifth ? { omittedFifthType: chord.type } : {})
    };
  }

  _deserializeChord(data) {
    const intervals = data.degrees.map(d => Interval.fromDegree(d));
    if (data.omittedFifthType !== undefined) {
      const chord = Chord.withoutFifth(data.root, data.omittedFifthType);
      const inversion = data.inversion ?? 0;
      if (!Number.isInteger(inversion) || inversion < 0 || inversion >= chord.notes.length ||
          chord.degrees.join(',') !== data.degrees.join(',')) {
        throw new Error('accord sans quinte invalide');
      }
      chord.inversion = inversion;
      return chord;
    }
    return new Chord(data.root, intervals, { inversion: data.inversion || 0 });
  }

  _sequenceData(title = this.title) {
    const sc = this.engine.currentScale;
    return {
      version: 2,
      title,
      bpm: this.bpm,
      rhythmSettings: {
        rhythm: [...this.defaultRhythm],
        offbeats: [...this.defaultOffbeats],
        accents: [...this.defaultAccents],
        ...(this.defaultArpeggios.some(Boolean) ? { arpeggios: [...this.defaultArpeggios] } : {}),
        notePattern: this.defaultNotePattern.map(row => [...row]),
        ...(this.defaultNoteStates ? { noteStates: this.defaultNoteStates.map(row => [...row]) } : {}),
        ...(this.defaultNoteTiming.length ? { noteTiming: this.defaultNoteTiming.map(item => ({ ...item })) } : {}),
        ...(this.defaultNoteMuted.some(Boolean) ? { noteMuted: [...this.defaultNoteMuted] } : {})
      },
      drumPattern: {
        kick: [...this.drumPattern.kick],
        snare: [...this.drumPattern.snare],
        hihat: [...this.drumPattern.hihat]
      },
      baseDrumPattern: this._copyDrumPattern(this.baseDrumPattern),
      ...(this.allDrumDefaults ? { allDrumDefaults: this._copyDrumSettings(this.allDrumDefaults) } : {}),
      drumBpm: this.drumBpm,
      humanizer: { enabled: this.humanizerEnabled, amount: this.humanizerAmount },
      scale: {
        root: sc.root.getName({ latin: false, forcedNote: sc.rootLetter, includeOctave: false }),
        type: sc.type,
        mode: sc.mode
      },
      sectionIndex: this.sectionIndex,
      sections: this.sections.map(section => ({
        name: section.name,
        repeat: this._sectionRepeat(section),
        slotCount: Math.min(this.maxSlots,
          Math.max(PGMinSlots, section.slotCount || PGMinSlots, section.steps.length)),
        ...(section.drumDefaults ? { drumDefaults: this._copyDrumSettings(section.drumDefaults) } : {}),
        ...(section.drumMeasures?.some(Boolean)
          ? { drumMeasures: section.drumMeasures.map(settings => settings && this._copyDrumSettings(settings)) } : {}),
        steps: section.steps.map(step => step && {
          chord: this._serializeChord(step.chord),
          midiNotes: step.midiNotes,
          fretboard: step.fretboard || null,
          beats: this._stepLength(step),
          rhythm: [...this._stepRhythm(step)],
          offbeats: [...this._stepOffbeats(step)],
          accents: [...this._stepAccents(step)],
          ...(step.arpeggios?.some(Boolean) ? { arpeggios: [...step.arpeggios] } : {}),
          notePattern: this._stepNotePattern(step).map(row => [...row]),
          ...(step.noteStates ? { noteStates: step.noteStates.map(row => [...row]) } : {}),
          ...(step.noteTiming?.length ? { noteTiming: step.noteTiming.map(item => ({ ...item })) } : {}),
          ...(step.noteMuted?.some(Boolean) ? { noteMuted: [...step.noteMuted] } : {})
        })
      }))
    };
  }

  _sequenceSnapshot() {
    const { sectionIndex, ...content } = this._sequenceData();
    return JSON.stringify(content);
  }

  _isSequenceModified() {
    return this._savedSequence !== null && this._sequenceSnapshot() !== this._savedSequence;
  }

  saveSequence() {
    if (!this._hasSequenceContent()) return;
    const input = window.prompt('Titre de la séquence :', this.title || '');
    if (input === null) return;
    const title = input.trim();
    if (!title) {
      window.alert("Titre obligatoire pour enregistrer la séquence");
      return;
    }

    const data = this._sequenceData(title);

    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[\\/:*?"<>|]+/g, '_')}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    this.title = title;
    this._savedSequence = this._sequenceSnapshot();
    if (typeof redraw === 'function') redraw();
  }

  loadSequence() {
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = 'application/json,.json';
    picker.onchange = () => {
      const file = picker.files && picker.files[0];
      if (!file) return;
      file.text().then(text => this._applySequence(JSON.parse(text))).catch(err => {
        window.alert(`Fichier invalide : ${err.message}`);
      });
    };
    picker.click();
  }

  _validateRhythm(rhythm, offbeats, accents) {
    if (!Array.isArray(rhythm) || rhythm.length !== PGBeatsPerMeasure ||
        rhythm.some(state => !PGRhythmStates.includes(state)) ||
        !Array.isArray(offbeats) || offbeats.length !== PGBeatsPerMeasure ||
        offbeats.some(state => !PGRhythmStates.includes(state)) ||
        !Array.isArray(accents) || accents.length !== PGBeatsPerMeasure * 2 ||
        accents.some(accent => typeof accent !== 'boolean') ||
        accents.some((accent, index) => accent &&
          !['hit', 'staccato'].includes((index % 2 ? offbeats : rhythm)[Math.floor(index / 2)]))) {
      throw new Error('rythme ou accents invalides');
    }
  }

  _validateNotePattern(pattern) {
    if (!Array.isArray(pattern) || pattern.length !== PGNoteDegrees.length ||
        !Array.from({ length: PGNoteDegrees.length }, (_, index) => {
          const row = pattern[index];
          return Array.isArray(row) && row.length === PGBeatsPerMeasure * 2 &&
            Array.from({ length: PGBeatsPerMeasure * 2 }, (_, column) => typeof row[column] === 'boolean').every(Boolean);
        }).every(Boolean)) {
      throw new Error('motif de notes invalide');
    }
  }

  _validateArpeggios(arpeggios, rhythm, offbeats, accents) {
    if (!Array.isArray(arpeggios) || arpeggios.length !== PGBeatsPerMeasure * 2 ||
        !Array.from({ length: PGBeatsPerMeasure * 2 }, (_, index) =>
          typeof arpeggios[index] === 'boolean' && (!arpeggios[index] ||
            (!accents[index] && ['hit', 'staccato'].includes(this._rhythmState(rhythm, offbeats, index))))).every(Boolean)) {
      throw new Error('arpeggiato invalide');
    }
  }

  _validateNoteStates(states) {
    if (!Array.isArray(states) || states.length !== PGNoteDegrees.length ||
        !Array.from({ length: PGNoteDegrees.length }, (_, index) => {
          const row = states[index];
          return Array.isArray(row) && row.length === PGBeatsPerMeasure * 2 &&
            Array.from({ length: PGBeatsPerMeasure * 2 }, (_, column) => PGNoteStates.includes(row[column])).every(Boolean);
        }).every(Boolean)) {
      throw new Error('états de notes invalides');
    }
  }

  _validateNoteMuted(muted) {
    if (!Array.isArray(muted) || muted.length !== PGNoteDegrees.length ||
        !Array.from({ length: PGNoteDegrees.length }, (_, index) => typeof muted[index] === 'boolean').every(Boolean)) {
      throw new Error('lignes de notes invalides');
    }
  }

  _validateNoteTiming(timings, states) {
    if (!Array.isArray(timings) || timings.some(item =>
      !item || !Number.isInteger(item.degree) || item.degree < 0 || item.degree >= PGNoteDegrees.length ||
      !Number.isInteger(item.index) || item.index < 0 || item.index >= PGBeatsPerMeasure * 2 ||
      !['start', 'end'].includes(item.edge) || !PGNoteTimingTicks.includes(item.tick))) {
      throw new Error('réglage de segment invalide');
    }
    const keys = timings.map(item => `${item.degree}:${item.index}:${item.edge}`);
    if (new Set(keys).size !== keys.length || this._pruneNoteTiming(states, timings).length !== timings.length) {
      throw new Error('extrémités de segment invalides');
    }
  }

  _validateDrumPattern(pattern) {
    if (!pattern || typeof pattern !== 'object' ||
        !['kick', 'snare', 'hihat'].every(key => Array.isArray(pattern[key]) && pattern[key].length === PGBeatsPerMeasure * 2) ||
        pattern.kick.some(value => typeof value !== 'boolean') ||
        pattern.snare.some(value => typeof value !== 'boolean') ||
        pattern.hihat.some(value => !['off', 'closed', 'open'].includes(value))) {
      throw new Error('motif de batterie invalide');
    }
  }

  _validateDrumBpm(bpm) {
    if (bpm !== null && (!Number.isInteger(bpm) || bpm < PGMinBpm || bpm > PGMaxBpm)) {
      throw new Error('BPM de batterie invalide');
    }
  }

  _validateDrumSettings(settings) {
    if (!settings || typeof settings !== 'object') throw new Error('réglages de batterie invalides');
    this._validateDrumPattern(settings.pattern);
    this._validateDrumBpm(settings.bpm);
  }

  _applySequence(data) {
    if (!data) throw new Error("pas de séquence");
    const savedSections = Array.isArray(data.sections)
      ? data.sections
      : Array.isArray(data.steps) ? [{ name: 'Intro', steps: data.steps }] : null;
    if (!savedSections || !savedSections.length) throw new Error("pas de sections");
    const settings = data.rhythmSettings;
    if (settings !== undefined) {
      if (!settings || typeof settings !== 'object') throw new Error('paramètres de rythme invalides');
      this._validateRhythm(settings.rhythm, settings.offbeats, settings.accents);
      if (settings.arpeggios !== undefined) {
        this._validateArpeggios(settings.arpeggios, settings.rhythm, settings.offbeats, settings.accents);
      }
      if (settings.notePattern !== undefined) this._validateNotePattern(settings.notePattern);
      if (settings.noteStates !== undefined) this._validateNoteStates(settings.noteStates);
      if (settings.noteMuted !== undefined) this._validateNoteMuted(settings.noteMuted);
      if (settings.noteTiming !== undefined) this._validateNoteTiming(settings.noteTiming,
        settings.noteStates || this._noteStates(settings.rhythm, settings.offbeats,
          settings.notePattern || this._defaultNotePattern()));
    }
    const drums = data.drumPattern === undefined ? this._defaultDrumPattern() : data.drumPattern;
    this._validateDrumPattern(drums);
    const baseDrums = data.baseDrumPattern === undefined ? drums : data.baseDrumPattern;
    this._validateDrumPattern(baseDrums);
    const drumBpm = data.drumBpm === undefined ? null : data.drumBpm;
    this._validateDrumBpm(drumBpm);
    if (data.allDrumDefaults !== undefined) this._validateDrumSettings(data.allDrumDefaults);
    const humanizer = data.humanizer === undefined ? { enabled: false, amount: 10 } : data.humanizer;
    if (!humanizer || typeof humanizer.enabled !== 'boolean' ||
        !Number.isInteger(humanizer.amount) || humanizer.amount < 0 || humanizer.amount > 25) {
      throw new Error('paramètres Humanizer invalides');
    }
    const scale = data.scale && data.scale.type && data.scale.type !== 'custom'
      ? Scale.fromName(data.scale.root, data.scale.type, data.scale.mode || 1)
      : this.engine.currentScale;
    const sections = savedSections.map(section => {
      if (!section || typeof section.name !== 'string' || !section.name.trim() ||
          !Array.isArray(section.steps) || section.steps.length > this.maxSlots) {
        throw new Error('section invalide');
      }
      const repeat = section.repeat === undefined ? 1 : section.repeat;
      if (!Number.isInteger(repeat) || repeat < 1 || repeat > PGSectionRepeatMax) {
        throw new Error('multiplicateur de section invalide');
      }
      const minimumSlotCount = Math.min(this.maxSlots, Math.max(PGMinSlots, section.steps.length));
      const slotCount = section.slotCount === undefined ? minimumSlotCount : section.slotCount;
      if (!Number.isInteger(slotCount) || slotCount < minimumSlotCount || slotCount > this.maxSlots) {
        throw new Error('nombre de tuiles invalide');
      }
      if (section.drumDefaults !== undefined) this._validateDrumSettings(section.drumDefaults);
      if (section.drumMeasures !== undefined) {
        if (!Array.isArray(section.drumMeasures) || section.drumMeasures.length > this.maxSlots) {
          throw new Error('mesures de batterie invalides');
        }
        for (const settings of section.drumMeasures) {
          if (settings !== null) this._validateDrumSettings(settings);
        }
      }
      const steps = section.steps.map(s => {
        if (s === null) return null;
        if (!s || !s.chord || !Array.isArray(s.chord.degrees)) throw new Error('accord invalide');
        if (s.midiNotes != null && (!Array.isArray(s.midiNotes) ||
            s.midiNotes.some(n => !Number.isInteger(n) || n < 0 || n > 127))) {
          throw new Error('notes MIDI invalides');
        }
        const rhythm = s.rhythm === undefined ? PGDefaultRhythm : s.rhythm;
        const offbeats = s.offbeats === undefined ? Array(PGBeatsPerMeasure).fill('hold') : s.offbeats;
        const accents = s.accents === undefined ? Array(PGBeatsPerMeasure * 2).fill(false) : s.accents;
        this._validateRhythm(rhythm, offbeats, accents);
        if (s.arpeggios !== undefined) this._validateArpeggios(s.arpeggios, rhythm, offbeats, accents);
        const notePattern = s.notePattern === undefined ? this._defaultNotePattern() : s.notePattern;
        this._validateNotePattern(notePattern);
        if (s.noteStates !== undefined) this._validateNoteStates(s.noteStates);
        if (s.noteMuted !== undefined) this._validateNoteMuted(s.noteMuted);
        if (s.noteTiming !== undefined) this._validateNoteTiming(s.noteTiming,
          s.noteStates || this._noteStates(rhythm, offbeats, notePattern));
        const chord = this._deserializeChord(s.chord);
        const entry = {
          chord,
          analysis: scale.analyzeChord(chord),
          midiNotes: s.midiNotes && s.midiNotes.length ? s.midiNotes : this._buildDefaultVoicing(chord),
          rhythm: [...rhythm],
          offbeats: [...offbeats],
          accents: [...accents],
          notePattern: notePattern.map(row => [...row])
        };
        if (s.noteStates) entry.noteStates = s.noteStates.map(row => [...row]);
        if (s.arpeggios?.some(Boolean)) entry.arpeggios = [...s.arpeggios];
        if (s.noteTiming?.length) entry.noteTiming = s.noteTiming.map(item => ({ ...item }));
        if (s.noteMuted?.some(Boolean)) entry.noteMuted = [...s.noteMuted];
        if (s.fretboard) entry.fretboard = s.fretboard;
        if (PGBeatLevels.includes(s.beats) && s.beats !== PGBeatsPerMeasure) entry.beats = s.beats;
        return entry;
      });
      while (steps.length && !steps[steps.length - 1]) steps.pop();
      return {
        name: section.name, repeat, steps, slotCount,
        ...(section.drumDefaults ? { drumDefaults: this._copyDrumSettings(section.drumDefaults) } : {}),
        ...(section.drumMeasures ? { drumMeasures: section.drumMeasures.map(settings =>
          settings && this._copyDrumSettings(settings)) } : {})
      };
    });

    this.stop();
    if (scale !== this.engine.currentScale) this.engine.setScale(data.scale.root, data.scale.type, data.scale.mode || 1);
    this.sections = sections;
    this.slotOffset = 0;
    this.selectedStep = null;
    this.selectedSilence = null;
    this.drumPattern = this._copyDrumPattern(drums);
    this.baseDrumPattern = this._copyDrumPattern(baseDrums);
    this.allDrumDefaults = data.allDrumDefaults ? this._copyDrumSettings(data.allDrumDefaults) : null;
    this.drumBpm = drumBpm;
    this.humanizerEnabled = humanizer.enabled;
    this.humanizerAmount = humanizer.amount;
    this.defaultNotePattern = settings?.notePattern
      ? settings.notePattern.map(row => [...row]) : this._defaultNotePattern();
    this.defaultNoteStates = settings?.noteStates ? settings.noteStates.map(row => [...row]) : null;
    this.defaultNoteTiming = settings?.noteTiming ? settings.noteTiming.map(item => ({ ...item })) : [];
    this.defaultNoteMuted = settings?.noteMuted ? [...settings.noteMuted] : Array(PGNoteDegrees.length).fill(false);
    if (settings !== undefined) {
      this.defaultRhythm = [...settings.rhythm];
      this.defaultOffbeats = [...settings.offbeats];
      this.defaultAccents = [...settings.accents];
      this.defaultArpeggios = settings.arpeggios
        ? [...settings.arpeggios] : Array(PGBeatsPerMeasure * 2).fill(false);
    } else {
      this.defaultOffbeats = Array(PGBeatsPerMeasure).fill('hold');
      this.defaultAccents = Array(PGBeatsPerMeasure * 2).fill(false);
      this.defaultArpeggios = Array(PGBeatsPerMeasure * 2).fill(false);
    }
    this.sectionIndex = Number.isInteger(data.sectionIndex) && data.sectionIndex >= 0 && data.sectionIndex < sections.length
      ? data.sectionIndex : 0;
    this.sectionOffset = Math.max(0, this.sectionIndex - PGSectionVisible + 1);

    if (data.bpm) this.setBpm(data.bpm);
    this.title = data.title || '';
    this._savedSequence = this._sequenceSnapshot();
    this.statusHint = "Clic gauche : écouter  •  Clic droit ou glisser dehors : supprimer";
    if (typeof redraw === 'function') redraw();
  }

  _expandBtnRect() {
    const { gap, iconW, clrW } = this._headerLayout();
    return { x: this.x + this.width - clrW - gap - iconW, y: this.y, w: iconW, h: ry(PGHeaderH) };
  }

  toggleMaximized() {
    this.maximized = !this.maximized;
    if (typeof redraw === 'function') redraw();
  }

  _iconButtonRects() {
    const hy = this.y;
    const headerH = ry(PGHeaderH);
    const { gap, playW, bpmW, capW, iconW } = this._headerLayout();
    const capX = this.x + 2 * (playW + gap) + bpmW + gap;
    const loadX = capX + capW + gap;
    const saveX = loadX + iconW + gap;
    return {
      save: { x: saveX, y: hy, w: iconW, h: headerH },
      load: { x: loadX, y: hy, w: iconW, h: headerH },
      end: saveX + iconW
    };
  }

  // Icônes classiques : disquette (enregistrer) et dossier (charger)
  _drawIconButton(r, kind, radius, enabled = true) {
    fill(DGTileMinorBg);
    stroke(enabled ? DGTileBorder : AppTextMuted);
    strokeWeight(1);
    rect(r.x, r.y, r.w, r.h, radius);

    const s = Math.min(r.w, r.h) * 0.5;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const x0 = cx - s / 2;
    const y0 = cy - s / 2;
    stroke(enabled ? PGIconInk : AppTextMuted);
    strokeWeight(1.5);
    noFill();

    if (kind === 'save') {
      rect(x0, y0, s, s, s * 0.1);
      rect(x0 + s * 0.2, y0, s * 0.5, s * 0.3);
      rect(x0 + s * 0.2, y0 + s * 0.55, s * 0.6, s * 0.45);
    } else {
      beginShape();
      vertex(x0, y0 + s * 0.15);
      vertex(x0 + s * 0.4, y0 + s * 0.15);
      vertex(x0 + s * 0.5, y0 + s * 0.3);
      vertex(x0 + s, y0 + s * 0.3);
      vertex(x0 + s, y0 + s * 0.9);
      vertex(x0, y0 + s * 0.9);
      endShape(CLOSE);
    }
    noStroke();
  }

  _drawSectionSelector(x, y, w, h, radius) {
    fill(PGSlotEmptyBg);
    stroke(DGTileBorder);
    strokeWeight(1);
    rect(x, y, w, h, radius);
    this.sectionRects = [];
    this.sectionRows = [];

    const scrollable = this.sections.length > PGSectionVisible;
    const rowH = h / (PGSectionVisible + 1);
    let rowY = y;
    const drawButton = (label, action, bx, by, bw, bh, active = false, index = null) => {
      this.sectionRects.push({ action, index, x: bx, y: by, w: bw, h: bh });
      fill(active ? AppAccentBlue : DGTileMinorBg);
      stroke(DGTileBorder);
      rect(bx, by, bw, bh, radius / 2);
      noStroke();
      fill(AppTextPrimary);
      if (action === 'up' || action === 'down') {
        const cx = bx + bw / 2;
        const cy = by + bh / 2;
        const size = Math.min(bw * 0.3, bh * 0.15);
        const direction = action === 'up' ? -1 : 1;
        triangle(cx, cy + direction * size, cx - size, cy - direction * size, cx + size, cy - direction * size);
        return;
      }
      textStyle(active ? BOLD : NORMAL);
      const baseSize = rf(action === 'select' ? PGSectionFont : PGSectionControlFont);
      textSize(baseSize);
      const availableWidth = Math.max(0, bw - 4);
      textSize(Math.min(baseSize, baseSize * availableWidth / textWidth(label)));
      textAlign(CENTER, CENTER);
      drawingContext.save();
      drawingContext.beginPath();
      drawingContext.rect(bx + 2, by, Math.max(0, bw - 4), bh);
      drawingContext.clip();
      text(label, bx + bw / 2, by + bh / 2);
      drawingContext.restore();
    };

    if (scrollable) {
      const scrollW = rx(PGSectionScrollW);
      const scrollX = x - rx(PGSectionScrollGap) - scrollW;
      drawButton('', 'up', scrollX, y, scrollW, h / 2);
      drawButton('', 'down', scrollX, y + h / 2, scrollW, h / 2);
    }
    for (let i = this.sectionOffset; i < Math.min(this.sections.length, this.sectionOffset + PGSectionVisible); i++) {
      this.sectionRows.push({ index: i, x, y: rowY, w, h: rowH });
      const deleteW = Math.min(rowH, w * 0.3) * PGSectionDeleteScale;
      const sectionSlot = { x, y: rowY, w: w - deleteW, h: rowH };
      drawButton(this.sections[i].name, 'select', x, rowY, sectionSlot.w, rowH, i === this.sectionIndex, i);
      drawButton('−', 'delete', x + w - deleteW, rowY, deleteW, rowH, false, i);
      if (this.maximized) {
        const repeat = this._sectionRepeat(this.sections[i]);
        const btns = this._beatButtonRects(sectionSlot);
        this.sectionRects.push({ action: 'repeatLess', index: i, ...btns.less });
        this.sectionRects.push({ action: 'repeatMore', index: i, ...btns.more });
        this._drawMultiplierControls(sectionSlot, '÷', repeat > 1 ? `×${repeat}` : '×',
          repeat > 1, repeat < PGSectionRepeatMax, true);
      }
      rowY += rowH;
    }
    drawButton('+', 'add', x, y + h - rowH, w, rowH);
  }

  // Positions fixes des 4 plots d'une tuile
  _plotGeometry(slot, editable = false) {
    const padX = slot.w * 0.24;
    return {
      firstX: slot.x + padX,
      plotStep: (slot.w - padX * 2) / (this.beatsPerChord - 1),
      groundY: slot.y + slot.h - (editable ? this._beatButtonRects(slot).less.h + ry(2.2) : ry(0.9))
    };
  }

  _rhythmHit(slot, mx, my) {
    const { firstX, plotStep, groundY } = this._plotGeometry(slot, true);
    const halfHeight = Math.min(ry(1.8), plotStep / 2);
    if (my < groundY - halfHeight || my > groundY + halfHeight ||
        mx < firstX - plotStep / 2 || mx > firstX + 3.5 * plotStep) return null;
    return Math.max(0, Math.min(PGBeatsPerMeasure - 1, Math.round((mx - firstX) / plotStep)));
  }

  _drawRhythmDots(slot, step, editable = false) {
    const dots = editable ? PGBeatsPerMeasure : Math.min(this.beatsPerChord, this._stepBeats);
    const currentBeatIdx = editable ? -1 : Math.floor(this._stepPosition().beat % dots);
    const preview = step && this.isPlaying && this.rhythmPreview && !editable;
    const rhythm = preview ? this.defaultRhythm : step ? this._stepRhythm(step) : Array(PGBeatsPerMeasure).fill('rest');
    const offbeats = preview ? this.defaultOffbeats : step ? this._stepOffbeats(step) : Array(PGBeatsPerMeasure).fill('rest');
    const accents = preview ? this.defaultAccents : this._stepAccents(step);
    const arpeggios = preview ? this.defaultArpeggios : this._stepArpeggios(step);
    let noteStates = preview ? this.defaultNoteStates : step && step.noteStates;
    const noteMuted = preview ? this.defaultNoteMuted : step && step.noteMuted;
    if (noteMuted?.some(Boolean)) {
      noteStates = this._mutedNoteStates(noteStates || this._noteStates(rhythm, offbeats,
        preview ? this.defaultNotePattern : this._stepNotePattern(step)), noteMuted);
    }
    const { firstX, plotStep, groundY } = this._plotGeometry(slot, editable);
    noStroke();
    textStyle(BOLD);
    textAlign(CENTER, CENTER);
    const size = Math.min(rf(1.4) * this._fontK(), plotStep * 0.9);
    for (let b = 0; b < dots; b++) {
      const x = firstX + b * plotStep;
      for (let part = 0; part < 2; part++) {
        const px = x + (part ? 0.22 : -0.18) * plotStep;
        const py = groundY + (part ? 0.22 : -0.12) * size;
        textSize(size * (part ? 0.65 : 1));
        fill(b === currentBeatIdx && Boolean(part) === this._offbeatPlayed ? PGPlotActiveInk : AppTextSecondary);
        const states = noteStates && noteStates.map(row => row[b * 2 + part]);
        const symbol = states && states.some(state => state !== states[0])
          ? '≠' : PGRhythmSymbols[states ? states[0] : (part ? offbeats : rhythm)[b]];
        text(symbol, px, py);
        if (accents[b * 2 + part] || arpeggios[b * 2 + part]) {
          fill(PGPlotActiveInk);
          textSize(size * 0.75);
          text(arpeggios[b * 2 + part] ? '🪶' : '>', px, py - size * 0.75);
        }
      }
    }
  }

  // Balle karaoké : rebondit sur les plots, revient au départ entre deux passages, puis rejoint la tuile suivante
  _drawKaraokeBall() {
    const slot = this.slotRects.find(item => item.index === this.currentStepIndex);
    if (!slot) return;
    noStroke();
    const { beat, total } = this._stepPosition();
    const dots = Math.min(this.beatsPerChord, total);
    const exactBeat = beat % dots;
    const currentBeatIdx = Math.floor(exactBeat);
    const beatFraction = exactBeat - currentBeatIdx;
    const { firstX, plotStep, groundY } = this._plotGeometry(slot);

    const startPlotX = firstX + currentBeatIdx * plotStep;
    let endPlotX = startPlotX;
    if (currentBeatIdx < dots - 1) {
      endPlotX = firstX + (currentBeatIdx + 1) * plotStep;
    } else if (Math.floor(beat / dots) < Math.ceil(total / dots) - 1) {
      endPlotX = firstX;
    } else {
      let next = this.currentStepIndex + 1;
      if (next >= this.steps.length &&
          (!this.playAll || this._sectionPass + 1 < this._sectionRepeat(this.sections[this.sectionIndex]))) next = 0;
      const nextSlot = this.slotRects.find(item => item.index === next);
      if (nextSlot && next < this.steps.length) endPlotX = this._plotGeometry(nextSlot).firstX;
    }
    const ballX = lerp(startPlotX, endPlotX, beatFraction);

    const bounceHeight = Math.abs(Math.sin(beatFraction * PI)) * Math.min(ry(PGBallBounceH) * this._fontK(), slot.h * 0.45);
    const ballY = groundY - rf(0.6) * this._fontK() - bounceHeight;
    const ballDiam = Math.min(rf(PGBallRadius) * this._fontK(), plotStep * 0.95);

    const haloCol = color(PGBallInk);
    haloCol.setAlpha(90);
    fill(haloCol);
    circle(ballX, ballY, ballDiam * 1.7);

    fill(PGBallInk);
    circle(ballX, ballY, ballDiam);
  }

  _drawMultiplierControls(slot, lessLabel, moreLabel, canDecrease, canIncrease, fit = false) {
    const btns = this._beatButtonRects(slot);
    const items = [
      [btns.less, lessLabel, canDecrease],
      [btns.more, moreLabel, canIncrease]
    ];
    noStroke();
    fill(PGBeatBtnInk);
    const baseSize = rf(PGBeatBtnFont) * this._fontK();
    textStyle(BOLD);
    textAlign(CENTER, CENTER);
    for (const [r, label, enabled] of items) {
      textSize(baseSize);
      if (fit) fitTextToWidth(label, r.w - 2);
      drawingContext.globalAlpha = enabled ? 1 : 0.3;
      text(label, r.x + r.w / 2, r.y + r.h / 2);
    }
    drawingContext.globalAlpha = 1;
  }

  // Boutons ÷ (bas gauche) et × (bas droite) + décompte des passages restants
  _drawBeatControls(slot, step, isPlaying) {
    const beats = this._stepLength(step);
    const ratio = beats / this.beatsPerChord;
    this._drawMultiplierControls(slot, ratio < 1 ? `÷${1 / ratio}` : '÷', ratio > 1 ? `×${ratio}` : '×',
      beats > PGBeatLevels[0], beats < PGBeatLevels[PGBeatLevels.length - 1]);

    if (isPlaying && beats > this.beatsPerChord) {
      const remaining = Math.ceil(beats / this.beatsPerChord) - Math.floor(this._stepPosition().beat / this.beatsPerChord);
      if (remaining > 1) {
        fill(255, 190);
        textSize(rf(PGRepeatFont) * this._fontK());
        textAlign(RIGHT, TOP);
        text(`×${remaining}`, slot.x + slot.w - 5, slot.y + 3);
      }
    }
  }

  _drawStepTile(slot, step, isPlaying, radius) {
    const { x, y, w, h, index } = slot;
    const liveAnalysis = this.engine.currentScale.analyzeChord(step.chord);
    const chordName = step.chord.getSlashName({
      latin: this.engine.latin,
      bassMidi: step.midiNotes?.length ? Math.min(...step.midiNotes) : null
    });
    const roman = formatMusicNotation(liveAnalysis.roman);
    const isMinor = Array.of('min', 'dim', 'min7', 'm7b5', 'dim7').includes(step.chord.type);

    if (isPlaying) {
      fill(PGSlotPlayingBg);
      stroke('#86efac');
      strokeWeight(2);
    } else if (!liveAnalysis.isDiatonic) {
      fill(PGSlotBorrowBg);
      stroke('#fdba74');
      strokeWeight(1.2);
    } else {
      fill(isMinor ? DGTileMinorBg : DGTileMajorBg);
      stroke(DGTileBorder);
      strokeWeight(1.2);
    }
    if (!this.isPlaying && step === this.selectedStep) {
      stroke(DGTileRootBorder);
      strokeWeight(2);
    }
    rect(x, y, w, h, radius);
    noStroke();

    fill(255, 160);
    textSize(rf(1.3) * this._fontK());
    textAlign(LEFT, TOP);
    text(`${index + 1}`, x + 5, y + 4);

    const yOffset = isPlaying ? -ry(0.6) : 0;
    fill(isPlaying || !liveAnalysis.isDiatonic ? AppTextPrimary : (isMinor ? DGRomanMinorInk : DGRomanMajorInk));
    textSize(romanTextSize(roman, PGRomanFont * this._fontK()));
    textStyle(BOLD);
    textAlign(CENTER, CENTER);
    if (appIsCompact() || this.maximized) fitTextToWidth(roman, w - 4);
    drawRomanText(roman, x + w / 2, y + h * 0.34 + yOffset);

    fill(DGChordInk);
    textSize(rf(PGChordFont) * this._fontK());
    textStyle(NORMAL);
    if (appIsCompact() || this.maximized) fitTextToWidth(formatMusicNotation(chordName), w - 4);
    const chordY = this.maximized && !this.isPlaying ? 0.60 : 0.66;
    text(formatMusicNotation(chordName), x + w / 2, y + h * chordY + yOffset);

    if (isPlaying || (this.maximized && !this.isPlaying)) {
      this._drawRhythmDots(slot, step, !this.isPlaying);
    }
    this._drawBeatControls(slot, step, isPlaying);
  }

  draw() {
    push();

    const hy = this.y;
    const headerH = ry(PGHeaderH);
    const { playW, bpmW, capW, clrW, gap: headerGap, scale: headerScale } = this._headerLayout();
    const gap = rx(PGSlotGap);
    const radius = ry(PGSlotRadius);

    // 1. Boutons lecture de la section et de toutes les sections
    for (const [index, label] of ['1', '↻'].entries()) {
      const active = this.isPlaying && this.playAll === (index === 1);
      const bx = this.x + index * (playW + headerGap);
      fill(active ? AppAccentRed : AppAccentGreen);
      noStroke();
      rect(bx, hy, playW, headerH, radius);
      fill(AppTextPrimary);
      textSize(rf(PGHeaderFont) * headerScale);
      textStyle(BOLD);
      textAlign(CENTER, CENTER);
      text(`${active ? '■' : '▶'} ${label}`, bx + playW / 2, hy + headerH / 2);
    }

    // 2. Contrôleur BPM
    const bpmX = this.x + 2 * (playW + headerGap);
    fill(DGTileMinorBg);
    stroke(DGTileBorder);
    strokeWeight(1);
    rect(bpmX, hy, bpmW, headerH, radius);
    const bpmCenterX = bpmX + bpmW / 2;
    noStroke();
    fill(AppTextSecondary);
    textSize(rf(PGHeaderFont) * headerScale);
    textAlign(CENTER, CENTER);
    const signInset = (rf(PGHeaderFont) * headerScale * PGBpmBoxPadding + Math.max(textWidth('−'), textWidth('+'))) / 2;
    text('−', bpmX + signInset, hy + headerH / 2);
    text('+', bpmX + bpmW - signInset, hy + headerH / 2);
    fill(AppAccentGold);
    text(`${this.bpm} BPM`, bpmCenterX, hy + headerH / 2);

    // 3. Bouton Capture
    const capX = bpmX + bpmW + headerGap;
    const hasChord = Boolean(this.engine.currentChord);
    fill(hasChord ? AppAccentBlue : DGTileMinorBg);
    stroke(hasChord ? DGTileRootBorder : DGTileBorder);
    strokeWeight(1);
    rect(capX, hy, capW, headerH, radius);
    noStroke();
    fill(hasChord ? AppTextPrimary : AppTextSecondary);
    textStyle(BOLD);
    const label = hasChord ? "+ Capturer [Espace]" : `Sustain : ${this.sustainCaptureEnabled ? 'ON' : 'OFF'}`;
    const dotInset = rx(PGSustainDotInset);
    const dotSize = ry(PGSustainDotSize);
    const textLeft = capX + rx(PGCaptureTextInset);
    const textRight = capX + capW - dotInset - dotSize / 2 - rx(PGSustainDotGap);
    const textWidthAvailable = Math.max(0, textRight - textLeft);
    const baseSize = rf(PGHeaderFont) * headerScale;
    textSize(baseSize);
    textSize(Math.min(baseSize, baseSize * textWidthAvailable / textWidth(label)));
    text(label, (textLeft + textRight) / 2, hy + headerH / 2);
    fill(this.sustainCaptureEnabled ? AppAccentGreen : AppAccentRed);
    circle(capX + capW - dotInset, hy + headerH / 2, dotSize);

    // 3b. Boutons Enregistrer / Charger
    const icons = this._iconButtonRects();
    this._drawIconButton(icons.load, 'load', radius);
    this._drawIconButton(icons.save, 'save', radius, this._hasSequenceContent());

    // 4. Bouton Vider
    const clrX = this.x + this.width - clrW;
    const titleX = icons.end + headerGap * 1.5;
    const expandBtn = this._expandBtnRect();
    const titleW = Math.max(0, expandBtn.x - headerGap - titleX);
    if (titleW > 0) {
      drawingContext.save();
      drawingContext.beginPath();
      drawingContext.rect(titleX, hy, titleW, headerH);
      drawingContext.clip();
      textAlign(LEFT, CENTER);
      const modified = this.title && this._isSequenceModified();
      fill(this.title ? (modified ? AppAccentOrange : PGTitleInk) : AppTextMuted);
      textSize(rf(this.title ? PGTitleFont : PGHeaderFont * 0.95));
      textStyle(this.title ? BOLD : NORMAL);
      const scrollHint = this._timelineItemCount() > PGVisibleSlots ? '  ·  ◀ ▶ : naviguer' : '';
      const titleLabel = this.title
        ? `${this.title}${modified ? '*' : ''}${scrollHint}`
        : `${this.statusHint}${scrollHint}`;
      if (modified) fitTextToWidth(titleLabel, titleW);
      text(titleLabel, titleX, hy + headerH / 2);
      drawingContext.restore();
    }

    fill(PNClearBtnBg);
    noStroke();
    rect(clrX, hy, clrW, headerH, radius);
    fill(AppTextPrimary);
    textSize(rf(PNClearFont));
    textStyle(BOLD);
    textAlign(CENTER, CENTER);
    fitTextToWidth("Vider", clrW - 4);
    text("Vider", clrX + clrW / 2, hy + headerH / 2);

    // Bouton agrandir / réduire le séquenceur (même icône que la roue)
    fill(this.maximized ? AppAccentBlue : DGTileMinorBg);
    stroke(this.maximized ? DGTileRootBorder : DGTileBorder);
    strokeWeight(1);
    rect(expandBtn.x, expandBtn.y, expandBtn.w, expandBtn.h, radius);
    noFill();
    stroke(AppTextPrimary);
    strokeWeight(1.5);
    const ic = Math.min(expandBtn.w, expandBtn.h) * 0.32;
    const icx = expandBtn.x + expandBtn.w / 2;
    const icy = expandBtn.y + expandBtn.h / 2;
    if (this.maximized) {
      rect(icx - ic * 0.8, icy - ic * 0.4, ic * 1.6, ic * 0.8);
    } else {
      rect(icx - ic * 0.5, icy - ic * 0.2, ic, ic);
      rect(icx - ic * 0.2, icy - ic * 0.5, ic, ic);
    }
    noStroke();

    // 5. Timeline des emplacements d'accords
    const slotY = hy + headerH + ry(1.0);
    const slotH = this.height - headerH - ry(1.0);
    textSize(rf(PGHeaderFont));
    const visibleIndexes = this._visibleSlotIndexes();
    const narrowWidth = Math.max(textWidth('+'), textWidth(String(this.maxSlots))) + PGCompactSlotPad;
    const referenceGap = Math.round(appReferenceWidth() * PGSlotGap / 100);
    const targetWidth = Math.max(0, (referenceRightColumnWidth(this.compactWheel) - referenceGap * PGVisibleSlots) / (PGVisibleSlots + 1));
    const widths = appIsCompact()
      ? compactSlotWidths(this.width, gap, [false, ...Array.from({ length: PGVisibleSlots }, (_, i) => !this.steps[visibleIndexes[i]])], narrowWidth, targetWidth)
      : Array(PGVisibleSlots + 1).fill((this.width - gap * PGVisibleSlots) / (PGVisibleSlots + 1));

    this.slotRects = [];
    this.slotExpandRect = null;
    this.slotScrollRects = [];
    this._drawSectionSelector(this.x, slotY, widths[0], slotH, radius);

    let sx = this.x + widths[0] + gap;
    for (let i = 0; i < visibleIndexes.length; i++) {
      const index = visibleIndexes[i];
      const slotW = widths[i + 1];
      this.slotRects.push({ index, x: sx, y: slotY, w: slotW, h: slotH });

      const step = this.steps.at(index);
      const isCurrentlyPlaying = this.isPlaying && this.currentStepIndex === index;

      if (step) {
        this._drawStepTile(this.slotRects[i], step, isCurrentlyPlaying, radius);
      } else {
        const isNextTarget = index === this.steps.length;
        fill(isCurrentlyPlaying ? PGSlotPlayingBg : (isNextTarget ? '#161d29' : PGSlotEmptyBg));
        const selectedSilence = !this.isPlaying && this.selectedSilence?.sectionIndex === this.sectionIndex &&
          this.selectedSilence.stepIndex === index && index < this.steps.length;
        stroke(isCurrentlyPlaying ? '#86efac' : selectedSilence ? DGTileRootBorder : (isNextTarget ? AppAccentBlue : DGTileBorder));
        strokeWeight(isCurrentlyPlaying || selectedSilence ? 2 : 1);
        rect(sx, slotY, slotW, slotH, radius);

        noStroke();
        fill(isNextTarget ? DGTileRootBorder : AppTextMuted);
        textSize(rf(PGHeaderFont));
        textAlign(CENTER, CENTER);
        if (!isNextTarget) text(`${index + 1}`, sx + slotW / 2, slotY + slotH / 2 - (isCurrentlyPlaying ? ry(0.6) : 0));

        if (isCurrentlyPlaying) this._drawRhythmDots(this.slotRects[i], null);
      }
      sx += slotW + gap;
    }
    const slotCount = this._slotCount();
    if (slotCount < this.maxSlots && this.steps.length >= PGMinSlots && this.steps.every(Boolean)) {
      const expandColumn = slotCount - this.slotOffset;
      if (expandColumn >= 0 && expandColumn < PGVisibleSlots) {
        const lastSlot = this.slotRects.at(-1);
        const expandX = lastSlot ? lastSlot.x + lastSlot.w + gap : this.x + widths[0] + gap;
        const expandW = Math.max(0, this.x + this.width - expandX);
        if (expandW > 0) {
          this.slotExpandRect = { x: expandX, y: slotY, w: expandW, h: slotH };
          noStroke();
          fill(148, 163, 184, 90);
          textSize(Math.min(slotH * 0.55, expandW * 0.25));
          textStyle(BOLD);
          textAlign(CENTER, CENTER);
          text('+', expandX + expandW / 2, slotY + slotH / 2);
        }
      }
    }

    const hasBefore = this.slotOffset > 0;
    const scrollableVisible = visibleIndexes.length - (this._pinLastSlot() ? 1 : 0);
    const scrollableCount = this._timelineItemCount() - (this._pinLastSlot() ? 1 : 0);
    const hasAfter = scrollableCount > this.slotOffset + scrollableVisible;
    const firstVisibleSlot = this.slotRects[0];
    const lastVisibleSlot = this.slotRects[scrollableVisible - 1];
    if (firstVisibleSlot && lastVisibleSlot) {
      for (const [direction, enabled, slot] of [
        [-1, hasBefore, firstVisibleSlot],
        [1, hasAfter, lastVisibleSlot]
      ]) {
        if (!enabled) continue;
        const arrowW = Math.min(Math.max(rx(PNScrollButtonW), PNScrollHitMin), slot.w);
        const arrowH = Math.min(Math.max(ry(PNScrollButtonH), PNScrollHitMin), slot.h);
        const rect = {
          x: direction < 0 ? slot.x : slot.x + slot.w - arrowW,
          y: slot.y + (slot.h - arrowH) / 2,
          w: arrowW,
          h: arrowH,
          direction
        };
        this.slotScrollRects.push(rect);
        fill(AppTextSecondary);
        noStroke();
        const cx = rect.x + rect.w / 2;
        const cy = rect.y + rect.h / 2;
        const size = Math.min(rect.w, rect.h) * PNScrollTriangle / 2;
        triangle(cx + direction * size, cy, cx - direction * size, cy - size, cx - direction * size, cy + size);
      }
    }
    if (this.isPlaying && this.currentStepIndex >= 0) this._drawKaraokeBall();

    // 6. BARRE DE PROGRESSION GÉNÉRALE
    if (this.steps.length > 0) {
      const firstSlot = this.slotRects[0];
      const lastSlot = this.slotRects.filter(slot => slot.index < this.steps.length).at(-1);
      if (lastSlot) {
        const totalUsedW = lastSlot.x + lastSlot.w - firstSlot.x;
        const barY = slotY + slotH + ry(0.8);
        const barH = Math.max(2, ry(PGProgressBarH));

        fill(35, 43, 58);
        noStroke();
        const barX = firstSlot.x;
        rect(barX, barY, totalUsedW, barH, barH / 2);

        if (this.isPlaying && this.currentStepIndex >= 0) {
          const { beat, total } = this._stepPosition();
          const measurePhase = beat / total;
          const currentSlotIndex = this.slotRects.findIndex(slot => slot.index === this.currentStepIndex);
          const visibleStepCount = this.slotRects.filter(slot => slot.index < this.steps.length).length;
          const progressW = currentSlotIndex < 0 ? 0
            : totalUsedW * (currentSlotIndex + measurePhase) / visibleStepCount;

          fill(PGProgressBarInk);
          rect(barX, barY, progressW, barH, barH / 2);
        }
      }
    }

    if (!this.engine.currentChord && !this.engine.currentInterval) {
      noStroke();
      fill(AppTextMuted);
      textSize(rf(HMFunctionFont/2));
      textStyle(ITALIC);
      textAlign(LEFT, BASELINE);
      const captureKey = this.sustainCaptureEnabled ? 'Espace / Sustain' : 'Espace';
      const hint = `Glissez un degré dans la timeline ou appuyez sur ${captureKey} après avoir joué un accord...`;
      if (appIsCompact()) fitTextToWidth(hint, this.width);
      text(hint, this.x, slotY + slotH + ry(2.6));
    }

    pop();
  }

  drawDragPreview(grid) {
    const drag = this.draggedPayload;
    if (!drag || !drag.moved) return;

    const w = drag.source === 'grid' ? drag.card.w * drag.zoom : drag.width;
    const h = drag.source === 'grid' ? drag.card.h * drag.zoom : drag.height;
    const x = mouseX - w / 2;
    const y = mouseY - h / 2;
    const radius = ry(PGSlotRadius);
    push();
    if (this._dragDeletes(mouseX, mouseY)) {
      fill(AppAccentRed);
      stroke(DGTileRootBorder);
      rect(x, y, w, h, radius);
      noStroke();
      fill(AppTextPrimary);
      textSize(rf(PGHeaderFont));
      textStyle(BOLD);
      textAlign(CENTER, CENTER);
      fitTextToWidth('Supprimer', w - 4);
      text('Supprimer', mouseX, mouseY);
    } else if (drag.source === 'section') {
      const section = this.sections[drag.fromIndex];
      fill(DGTileMinorBg);
      stroke(DGTileRootBorder);
      rect(x, y, w, h, radius);
      noStroke();
      fill(AppTextPrimary);
      textAlign(CENTER, CENTER);
      textStyle(BOLD);
      textSize(rf(PGSectionFont));
      fitTextToWidth(section.name, w - 4);
      text(section.name, mouseX, mouseY);
      const repeat = this._sectionRepeat(section);
      this._drawMultiplierControls({ x, y, w, h }, '÷', repeat > 1 ? `×${repeat}` : '×',
        repeat > 1, repeat < PGSectionRepeatMax, true);
    } else if (drag.source === 'grid') {
      translate(x, y);
      scale(drag.zoom);
      grid._drawChordCard({ ...drag.card, x: 0, y: 0 }, ry(DGTileRadius));
    } else {
      const playing = this.isPlaying && this.currentStepIndex === drag.fromIndex;
      this._drawStepTile({ index: drag.fromIndex, x, y, w, h }, drag.step, playing, radius);
    }
    pop();

    const target = this._dragTarget(mouseX, mouseY) || this._sectionDragTarget(mouseX, mouseY);
    if (target) {
      push();
      noFill();
      stroke(target.mode === 'insert' ? AppAccentGold : DGTileRootBorder);
      strokeWeight(3);
      if (target.mode === 'insert') {
        line(target.lineX, target.y, target.lineX, target.y + target.h);
      } else {
        rect(target.x, target.y, target.w, target.h, radius);
      }
      pop();
    }
  }
}
