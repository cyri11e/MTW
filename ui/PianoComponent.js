class PianoComponent {
  static defaultHorizontalLayout() {
    const originalX = rx(PNX);
    const originalSize = Math.max(0, Math.min(originalX - 8, ry(PNViewSwitchSize)));
    const switchSize = Math.max(PNViewSwitchMin * 2, originalSize * 2);
    const x = Math.max(originalX, switchSize + 8);
    return { x, width: originalX + rx(PNW) - x };
  }

  constructor(engine, {
    x = PianoComponent.defaultHorizontalLayout().x,
    y = ry(PNY),
    width = PianoComponent.defaultHorizontalLayout().width,
    height = ry(PNH),
    startMidi = PNStartMidi,
    octaves = PNOctaves
  } = {}) {
    this.engine = engine;
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.startMidi = startMidi;
    this.octaves = octaves;
    this.midiMinimumOctaves = 0;

    this.holdMode = false;
    this.shiftHeld = false;
    this.keyboardNotes = new Map();
    this.shiftLatchedKeys = new Set();
    this.baseKeyboardOctave = 4;
    this.velocities = new Map();
    this.midiStatus = 'MIDI : En attente...';
    this.midiOutput = new MidiOutput(engine, () => {
      if (typeof this.onMidiOutputChange === 'function') this.onMidiOutputChange();
      if (typeof redraw === 'function') redraw();
    });
    this.onMidiSettings = null;
    this.onRhythmSettings = null;
    this.onSustainPedal = null;
    this.sustainPedals = new WeakMap();
    this.midiAccess = null;
    this.midiInputSelection = 'all';
    this.midiInputChannels = new Set(Array.from({ length: 16 }, (_, i) => i));
    this._midiHeldNotes = new Map();
    this._midiOwnedNotes = new Set();
    engine.subscribe((_, type, details) => {
      if (type !== 'notesChanged') return;
      if (details?.action === 'clear') {
        this._midiHeldNotes.clear();
        this._midiOwnedNotes.clear();
      } else if (details?.action === 'off') {
        this._midiOwnedNotes.delete(details.midi);
      }
    });

    this.mode = 'piano';
    this.maximized = false;
    this.onMaximizeChange = null;
    this.lockViewMode = false;
    //this.guitarOpenMidi = GTOpenMidi;
    this.guitarOpenMidi = Bass5OpenMidi;
    this.guitarFrets = GTFrets;
    this.guitarBaseZoneSize = GTZoneSize;
    this.guitarZoomZoneSize = null;
    this.guitarZoneSize = GTZoneSize;
    this.guitarZoneStart = 0;
    this.guitarActiveLo = 0;
    this.guitarActiveHi = GTFrets;
    this.guitarDisabledStrings = 0;
    this._pendingFret = null;
    this.pianoActiveLo = null;
    this.pianoActiveHi = null;
    this._pendingMidi = null;
    this._selectingPianoZone = false;
    this._pianoZoneHovered = false;
    this._draggingZone = false;
    this._lastActiveSig = '';

    this.whiteKeys = [];
    this.blackKeys = [];
    this._buildKeys();
    this._initWebMIDI();
    window.addEventListener('blur', () => {
      this._setPianoZoneHover(false);
      if (this.shiftHeld) {
        this._setShiftHold(false);
        this.keyboardNotes.clear();
        this.shiftLatchedKeys.clear();
      }
    });
  }

  _holdActive() {
    return this.holdMode || this.shiftHeld;
  }

  _setShiftHold(active) {
    if (this.shiftHeld === active) return;
    this.shiftHeld = active;
    if (active) {
      for (const key of this.keyboardNotes.keys()) this.shiftLatchedKeys.add(key);
      this._lastDraggedMidi = undefined;
    }
    if (typeof redraw === 'function') redraw();
  }

  _captureScrollImage(rect, destination = null) {
    if (typeof drawingContext === 'undefined' || !drawingContext.canvas ||
        typeof drawingContext.canvas.getContext !== 'function' || typeof document === 'undefined') return null;
    const source = drawingContext.canvas;
    const sx = source.width / width, sy = source.height / height;
    const x = Math.round(rect.x * sx), y = Math.round(rect.y * sy);
    const w = Math.round((rect.x + rect.w) * sx) - x;
    const h = Math.round((rect.y + rect.h) * sy) - y;
    if (w <= 0 || h <= 0) return null;
    const image = destination || document.createElement('canvas');
    image.width = w;
    image.height = h;
    image.getContext('2d').drawImage(source, x, y, w, h, 0, 0, w, h);
    return image;
  }

  _beginScrollTransition(kind, target) {
    this._finishScrollTransition();
    if (typeof requestAnimationFrame !== 'function' || this._sequenceOnly()) return;
    const from = kind === 'guitar' ? this.guitarZoneStart : this.startMidi;
    if (target === from) return;
    const g = kind === 'guitar' ? this._guitarGeom() : null;
    const rect = g ? { x: g.nx, y: g.ny, w: g.nw, h: g.nh + g.fh }
      : { x: this.x, y: this.y, w: this.width, h: this.height };
    const cell = g ? g.cellW : this.whiteKeys[0]?.w;
    if (!cell || rect.w <= 0 || rect.h <= 0) return;
    let cells = Math.abs(target - from);
    if (!g) {
      const black = [false, true, false, true, false, false, true, false, true, false, true, false];
      cells = 0;
      for (let midi = Math.min(from, target); midi < Math.max(from, target); midi++) {
        if (!black[midi % 12]) cells++;
      }
    }
    const distance = Math.min(rect.w, cells * cell);
    if (!distance) return;
    const oldImage = this._captureScrollImage(rect);
    if (!oldImage) return;
    this._scrollTransition = {
      kind, rect, oldImage, newImage: null, direction: Math.sign(target - from),
      distance, step: cell / 2, progress: 0, frame: null,
      oldStart: from, oldWhiteKeys: this.whiteKeys, oldBlackKeys: this.blackKeys
    };
  }

  _blitScrollTransition(transition, final = false) {
    if (!transition.newImage) return;
    const ctx = drawingContext;
    const { rect, oldImage, newImage, direction, distance, progress } = transition;
    const sx = ctx.canvas.width / width, sy = ctx.canvas.height / height;
    const x = Math.round(rect.x * sx), y = Math.round(rect.y * sy);
    const w = newImage.width, h = newImage.height;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    if (!final) ctx.drawImage(oldImage, x - direction * progress * sx, y);
    ctx.drawImage(newImage, x + (final ? 0 : direction * (distance - progress) * sx), y);
    ctx.restore();
  }

  _paintScrollTransition() {
    const transition = this._scrollTransition;
    if (!transition) return;
    transition.newImage = this._captureScrollImage(transition.rect, transition.newImage);
    if (!transition.newImage) {
      this._finishScrollTransition();
      return;
    }
    this._blitScrollTransition(transition);
    if (transition.frame !== null) return;
    const advance = () => {
      if (this._scrollTransition !== transition) return;
      transition.frame = null;
      transition.progress = Math.min(transition.distance, transition.progress + transition.step);
      this._blitScrollTransition(transition, transition.progress === transition.distance);
      if (transition.progress === transition.distance) this._scrollTransition = null;
      else transition.frame = requestAnimationFrame(advance);
    };
    transition.frame = requestAnimationFrame(advance);
  }

  _finishScrollTransition(paint = true) {
    const transition = this._scrollTransition;
    if (!transition) return;
    if (transition.frame !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(transition.frame);
    }
    if (paint) this._blitScrollTransition(transition, true);
    this._scrollTransition = null;
  }

  _scrollHit(mx, my, kind) {
    const transition = this._scrollTransition;
    if (!transition || transition.kind !== kind) return null;
    const { rect, direction, distance, progress } = transition;
    if (mx < rect.x || mx >= rect.x + rect.w || my < rect.y || my >= rect.y + rect.h) return null;
    const offset = direction * (distance - progress);
    const useNew = transition.newImage && mx >= rect.x + offset && mx < rect.x + rect.w + offset;
    return { x: mx - (useNew ? offset : -direction * progress), old: !useNew };
  }

  _setGuitarZoneStart(start) {
    const target = Math.max(0, Math.min(this._maxZoneStart(), start));
    if (target === this.guitarZoneStart) return;
    this._beginScrollTransition('guitar', target);
    this.guitarZoneStart = target;
  }

  _guitarGeom() {
    const sliderH = ry(GTSliderH);
    const stripH = ry(GTStripH);
    const gap = ry(GTGap);
    const nh = this.height - sliderH - stripH - gap;
    const labelW = Math.min(ry(GTStringLabelWidth), this.width * 0.12);
    const neckW = this.width - labelW;
    return {
      lx: this.x, lw: labelW,
      nx: this.x + labelW, ny: this.y, nw: neckW, nh,
      cellW: neckW / this.guitarZoneSize,
      rowH: nh / this.guitarOpenMidi.length,
      fy: this.y + nh, fh: stripH,
      sx: this.x + labelW, sy: this.y + nh + stripH + gap, sw: neckW, sh: sliderH,
      trackCellW: neckW / (this.guitarFrets + 1)
    };
  }

  _isStringActive(row) {
    return !(this.guitarDisabledStrings & (1 << row));
  }

  _isFretActive(fret) {
    return fret >= this.guitarActiveLo && fret <= this.guitarActiveHi;
  }

  _fretMarkerDots(fret) {
    if (GTDoubleMarkerFrets.includes(fret)) return 2;
    return GTSingleMarkerFrets.includes(fret) ? 1 : 0;
  }

  // Clic droit : 1er clic = début, 2e clic = fin de la zone active ; même case deux fois = tout réactiver
  _handleRightClick(mx, my) {
    if (this.mode === 'guitar') {
      const g = this._guitarGeom();
      if (mx < g.nx || mx >= g.nx + g.nw || my < g.ny || my >= g.ny + g.nh) return false;
      const hit = this._scrollHit(mx, my, 'guitar');
      const start = hit?.old ? this._scrollTransition.oldStart : this.guitarZoneStart;
      const fret = start + Math.floor(((hit?.x ?? mx) - g.nx) / g.cellW);
      this._finishScrollTransition();
      this._pickFretBound(fret);
    } else {
      const key = this._getKeyAt(mx, my);
      if (!key) return false;
      this._finishScrollTransition();
      this._pickPianoBound(key.midi);
    }
    if (typeof redraw === 'function') redraw();
    return true;
  }

  _minimumRange(first, second, minimumSpan, lowerLimit, upperLimit) {
    let lo = Math.min(first, second);
    let hi = Math.max(first, second);
    const missing = Math.max(0, minimumSpan - (hi - lo));
    if (second > first) hi += missing;
    else lo -= missing;
    if (lo < lowerLimit) {
      hi += lowerLimit - lo;
      lo = lowerLimit;
    }
    if (hi > upperLimit) {
      lo -= hi - upperLimit;
      hi = upperLimit;
    }
    return [lo, hi];
  }

  _pickPianoBound(midi) {
    if (this._pendingMidi === null) {
      this._pendingMidi = midi;
    } else if (this._pendingMidi === midi) {
      this.pianoActiveLo = null;
      this.pianoActiveHi = null;
      this._pendingMidi = null;
    } else {
      [this.pianoActiveLo, this.pianoActiveHi] = this._minimumRange(
        this._pendingMidi, midi, 12, Math.min(this.startMidi, this._pendingMidi),
        Math.max(this._pendingMidi, Math.min(PNPianoMidiMax, this.startMidi + this._displayKeyCount() - 1))
      );
      this._pendingMidi = null;
    }
  }

  _isPianoZoneAt(mx, my) {
    return this.mode === 'piano' && mx >= this.x && mx <= this.x + this.width &&
      my >= this.y && my < this.y + this.height * PNZoneSelectFraction;
  }

  _setPianoZoneHover(hovered) {
    if (this._pianoZoneHovered === hovered) return;
    this._pianoZoneHovered = hovered;
    if (typeof redraw === 'function') redraw();
  }

  handleMouseMoved(mx, my, canHover = true) {
    this._setPianoZoneHover(canHover && this._isPianoZoneAt(mx, my));
  }

  // Voicing d'un accord adapté à la zone visible : renvoie la liste des notes MIDI à jouer
  voiceChord(chord, { rootPosition = false } = {}) {
    const pcs = chord.notes.map(n => n.pc);
    return this.mode === 'guitar' ? this._voiceGuitar(pcs, rootPosition) : this._voicePiano(pcs, rootPosition);
  }

  gridChordVoicings(chord) {
    const intervals = [...new Set(chord.intervals.map(interval =>
      ((interval.semitones % 12) + 12) % 12))].sort((a, b) => a - b);
    const pcs = intervals.map(interval => (chord.root.pc + interval) % 12);
    if (this.mode === 'piano') return this._gridPianoVoicings(pcs);
    const notes = this._guitarNotesInRange(pcs, this.guitarActiveLo, this.guitarActiveHi);
    const present = new Set(notes.map(note => note % 12));
    return notes.map((bass, index) => ({
      inversion: pcs.indexOf(bass % 12), position: bass, notes: notes.slice(index),
      preferred: index === 0, stepByPosition: true
    })).filter(option => new Set(option.notes.map(note => note % 12)).size === present.size);
  }

  _guitarNotesInRange(pcs, lo, hi) {
    const set = new Set(pcs);
    const notes = new Set();
    for (const [row, open] of this.guitarOpenMidi.entries()) {
      if (!this._isStringActive(row)) continue;
      for (let fret = lo; fret <= hi; fret++) {
        if (set.has((open + fret) % 12)) notes.add(open + fret);
      }
    }
    return [...notes].sort((a, b) => a - b);
  }

  guitarCagedZones(chord) {
    const pcs = [...new Set(chord.notes.map(note => note.pc))];
    const shapes = [
      { name: 'C', row: 4, offset: 3 }, { name: 'A', row: 4, offset: 0 },
      { name: 'G', row: 5, offset: 3 }, { name: 'E', row: 5, offset: 0 },
      { name: 'D', row: 3, offset: 0 }
    ];
    const zones = [];
    for (const shape of shapes) {
      const open = this.guitarOpenMidi[shape.row];
      for (let rootFret = 0; rootFret <= this.guitarFrets; rootFret++) {
        if ((open + rootFret) % 12 !== chord.root.pc) continue;
        const lo = rootFret - shape.offset;
        const hi = lo + 3;
        if (lo < 0 || hi > this.guitarFrets) continue;
        const notes = this._guitarNotesInRange(pcs, lo, hi);
        if (new Set(notes.map(note => note % 12)).size === pcs.length) {
          zones.push({ name: shape.name, lo, hi });
        }
      }
    }
    return zones.sort((a, b) => a.lo - b.lo || a.hi - b.hi);
  }

  selectGuitarCagedZone(chord, direction) {
    const zones = this.guitarCagedZones(chord);
    if (!zones.length) return null;
    let zone;
    if (this.guitarActiveLo === 0 && this.guitarActiveHi === this.guitarFrets) {
      zone = zones[0];
    } else {
      const index = zones.findIndex(item =>
        item.lo === this.guitarActiveLo && item.hi === this.guitarActiveHi);
      if (index >= 0) {
        zone = zones[(index + direction + zones.length) % zones.length];
      } else {
        const center = (this.guitarActiveLo + this.guitarActiveHi) / 2;
        zone = direction > 0
          ? zones.find(item => (item.lo + item.hi) / 2 > center) || zones[0]
          : [...zones].reverse().find(item => (item.lo + item.hi) / 2 < center) || zones[zones.length - 1];
      }
    }
    let start = this.guitarZoneStart;
    if (zone.lo < start) start = zone.lo;
    if (zone.hi >= start + this.guitarZoneSize) start = zone.hi - this.guitarZoneSize + 1;
    this._setGuitarZoneStart(start);
    this.guitarActiveLo = zone.lo;
    this.guitarActiveHi = zone.hi;
    this._pendingFret = null;
    return zone;
  }

  _gridPianoVoicings(pcs) {
    const displayed = [...this.whiteKeys, ...this.blackKeys].map(key => key.midi);
    const lo = this.pianoActiveLo === null ? PNPianoMidiMin : this.pianoActiveLo;
    const hi = this.pianoActiveHi === null ? PNPianoMidiMax : this.pianoActiveHi;
    const visibleLo = Math.max(lo, Math.min(...displayed));
    const visibleHi = Math.min(hi, Math.max(...displayed));
    const rangeLo = visibleLo <= visibleHi ? visibleLo : lo;
    const rangeHi = visibleLo <= visibleHi ? visibleHi : hi;
    const target = rangeLo + (rangeHi - rangeLo) * 0.6;
    const build = (lower, upper) => {
      const options = [];
      for (let bass = lower; bass <= upper; bass++) {
        const inversion = pcs.indexOf(bass % 12);
        if (inversion < 0) continue;
        const right = [bass];
        for (let i = 1; i < pcs.length; i++) {
          let next = right[i - 1] + 1;
          while (next % 12 !== pcs[(inversion + i) % pcs.length]) next++;
          right.push(next);
        }
        if (right[right.length - 1] > upper) continue;
        const left = [];
        let lowBass = lower;
        while (lowBass % 12 !== bass % 12) lowBass++;
        if (lowBass < bass) left.push(lowBass);
        if (lowBass + 12 < bass) left.push(lowBass + 12);
        options.push({ inversion, position: bass, notes: [...left, ...right],
          distance: Math.abs(right.reduce((sum, note) => sum + note, 0) / right.length - target) });
      }
      return options;
    };
    const all = build(lo, hi);
    let options = this.pianoActiveLo === null ? build(rangeLo, rangeHi) : all;
    if (this.pianoActiveLo === null) {
      for (let inversion = 0; inversion < pcs.length; inversion++) {
        if (options.some(option => option.inversion === inversion)) continue;
        const fallback = all.filter(option => option.inversion === inversion)
          .sort((a, b) => a.distance - b.distance)[0];
        if (fallback) options.push(fallback);
      }
    }
    options.sort((a, b) => a.position - b.position);
    const roots = options.filter(option => option.inversion === 0);
    const advancingRoots = roots.filter(root => options.some(option =>
      option.position > root.position && option.inversion === 1));
    const preferredOptions = advancingRoots.length ? advancingRoots : roots.length ? roots : options;
    const preferred = preferredOptions.reduce((best, option) =>
      !best || option.distance < best.distance ? option : best, null);
    if (preferred) preferred.preferred = true;
    return options;
  }

  _voiceGuitar(pcs, rootPosition = false) {
    const lo = Math.max(this.guitarZoneStart, this.guitarActiveLo);
    const hi = Math.min(this.guitarZoneStart + this.guitarZoneSize - 1, this.guitarActiveHi);
    const notes = this._guitarNotesInRange(pcs, lo, hi);
    if (!rootPosition) return notes;
    const bass = notes.find(note => note % 12 === pcs[0]);
    return bass === undefined ? [] : notes.filter(note => note >= bass);
  }

  // Main gauche : octave sur la fondamentale ; main droite : accord dont le renversement épouse la zone
  _voicePiano(pcs, rootPosition = false) {
    const all = [...this.whiteKeys, ...this.blackKeys].map(k => k.midi);
    let lo = Math.min(...all), hi = Math.max(...all);
    if (this.pianoActiveLo !== null) {
      lo = Math.max(lo, this.pianoActiveLo);
      hi = Math.min(hi, this.pianoActiveHi);
    }
    const rightHand = (min) => {
      let best = null, bestDist = Infinity;
      const target = (min + hi) / 2;
      for (let r = 0; r < pcs.length; r++) {
        const rot = pcs.slice(r).concat(pcs.slice(0, r));
        for (let start = min; start < min + 12; start++) {
          if (start % 12 !== rot[0]) continue;
          for (let base = start; base <= hi; base += 12) {
            const notes = [base];
            for (let i = 1; i < rot.length; i++) {
              let m = notes[i - 1] + 1;
              while (m % 12 !== rot[i]) m++;
              notes.push(m);
            }
            if (notes[notes.length - 1] > hi) break;
            const dist = Math.abs(notes.reduce((s, n) => s + n, 0) / notes.length - target);
            if (dist < bestDist) { best = notes; bestDist = dist; }
          }
        }
      }
      return best;
    };
    let bass = lo;
    while (bass % 12 !== pcs[0]) bass++;
    if (bass + 12 < hi) {
      const right = rightHand(bass + 13);
      if (right) return [bass, bass + 12, ...right];
    }
    // Pas la place pour l'octave : fondamentale seule + accord au-dessus, sinon accord seul
    for (let b = bass; b + 1 <= hi; b += 12) {
      const right = rightHand(b + 1);
      if (right && right[0] > b) return [b, ...right];
    }
    return rootPosition ? [] : rightHand(lo) || [];
  }

  // En lecture de séquence, seules les notes jouées sont annotées
  _sequenceOnly() {
    return typeof this.isSequencePlaying === 'function' && this.isSequencePlaying();
  }

  _isPianoKeyActive(midi) {
    if (this.pianoActiveLo === null) return true;
    return midi >= this.pianoActiveLo && midi <= this.pianoActiveHi;
  }

  _shadeIfInactive(k, radius) {
    if (this._isPianoKeyActive(k.midi)) return;
    noStroke();
    fill(0, 0, 0, GTDisabledAlpha);
    rect(k.x, k.y, k.w, k.h, 0, 0, radius, radius);
  }

  // Clic sur un numéro de frette : 1er clic = début, 2e clic = fin de la zone active
  _handleFretStripClick(mx, my) {
    const g = this._guitarGeom();
    const hit = this._scrollHit(mx, my, 'guitar');
    const start = hit?.old ? this._scrollTransition.oldStart : this.guitarZoneStart;
    const fret = start + Math.floor(((hit?.x ?? mx) - g.nx) / g.cellW);
    this._finishScrollTransition();
    this._pickFretBound(fret);
  }

  _pickFretBound(fret) {
    if (this._pendingFret === null) {
      this._pendingFret = fret;
    } else if (this._pendingFret === fret) {
      this.guitarActiveLo = 0;
      this.guitarActiveHi = this.guitarFrets;
      this._pendingFret = null;
    } else {
      [this.guitarActiveLo, this.guitarActiveHi] = this._minimumRange(
        this._pendingFret, fret, 3, Math.min(this.guitarZoneStart, this._pendingFret),
        Math.max(this._pendingFret, Math.min(this.guitarFrets, this.guitarZoneStart + this.guitarZoneSize - 1))
      );
      this._pendingFret = null;
    }
  }

  getFretboardState() {
    return {
      mode: this.mode,
      zoneStart: this.guitarZoneStart,
      lo: this.guitarActiveLo,
      hi: this.guitarActiveHi,
      disabledStrings: this.guitarDisabledStrings || 0
    };
  }

  applyFretboardState(state) {
    if (!state) return;
    this._finishScrollTransition();
    if (!this.lockViewMode) this.mode = state.mode;
    this.guitarZoneStart = state.zoneStart;
    [this.guitarActiveLo, this.guitarActiveHi] = this._minimumRange(
      state.lo, state.hi, 3, 0, this.guitarFrets
    );
    this.guitarDisabledStrings = state.disabledStrings ?? 0;
    this._pendingFret = null;
    this._lastActiveSig = '';
    if (this.maximized) this._buildKeys();
    else this.guitarZoneStart = Math.max(0, Math.min(this._maxZoneStart(), this.guitarZoneStart));
  }

  _maxZoneStart() {
    return this.guitarFrets + 1 - this.guitarZoneSize;
  }

  _setZoneFromX(mx) {
    const g = this._guitarGeom();
    const start = Math.round((mx - g.sx) / g.trackCellW - this.guitarZoneSize / 2);
    this._setGuitarZoneStart(start);
  }

  _guitarCellAt(mx, my) {
    const g = this._guitarGeom();
    if (mx < g.nx || mx >= g.nx + g.nw || my < g.ny || my >= g.ny + g.nh) return null;
    const hit = this._scrollHit(mx, my, 'guitar');
    const col = Math.floor(((hit?.x ?? mx) - g.nx) / g.cellW);
    const row = Math.floor((my - g.ny) / g.rowH);
    const fret = (hit?.old ? this._scrollTransition.oldStart : this.guitarZoneStart) + col;
    if (!this._isFretActive(fret) || !this._isStringActive(row)) return null;
    return { midi: this.guitarOpenMidi[row] + fret, row, fret };
  }

  // Recentre la zone quand les notes jouées (MIDI/clavier) sortent de la fenêtre visible
  _autoFollowNotes() {
    if (this.engine._gridChord && !this._sequenceOnly()) return;
    const active = Array.from(this.engine.activeNotes.keys()).sort((a, b) => a - b);
    const sig = active.join(',');
    if (sig === this._lastActiveSig) return;
    this._lastActiveSig = sig;
    if (active.length === 0) return;

    const lo = this.guitarZoneStart;
    const hi = lo + this.guitarZoneSize - 1;
    const frets = [];
    for (const midi of active) {
      for (const open of this.guitarOpenMidi) {
        const f = midi - open;
        if (f >= 0 && f <= this.guitarFrets) frets.push(f);
      }
    }
    if (frets.length === 0) return;
    const visible = active.every(midi =>
      this.guitarOpenMidi.some(open => midi - open >= lo && midi - open <= hi));
    if (visible) return;

    const target = Math.min(...frets);
    this.guitarZoneStart = Math.max(0, Math.min(this._maxZoneStart(), target - 1));
  }

  _displayOctaves() {
    if (!appIsCompact()) return this.octaves;
    const limit = Math.max(PNMinOctaves, Math.floor(this.width / (7 * PNCompactWhiteMinW)));
    return Math.max(this.midiMinimumOctaves || 0, Math.min(this.octaves, limit));
  }

  _displayKeyCount() {
    const normal = this._normalKeyCount();
    if (!this.maximized) return normal;
    const maxScale = (ry(PNY + PNH) - ry(PNMaxY)) / ry(PNH);
    const visible = Math.ceil(normal / maxScale / 12) * 12;
    return Math.min(normal, Math.max(visible, (this.midiMinimumOctaves || 0) * 12));
  }

  _normalKeyCount() {
    return Math.min(PNMaxKeys, this._displayOctaves() * 12);
  }

  _setPianoStart(midi) {
    this.startMidi = Math.max(PNPianoMidiMin, Math.min(PNPianoMidiMax + 1 - this._displayKeyCount(), midi));
  }

  _followMidiNotes(latestMidi) {
    if (latestMidi < PNPianoMidiMin || latestMidi > PNPianoMidiMax) return;
    const notes = Array.from(this.engine.activeNotes.keys())
      .filter(note => Number.isInteger(note) && note >= PNPianoMidiMin && note <= PNPianoMidiMax);
    if (!notes.length) return;

    const previousCount = this._displayKeyCount();
    const low = Math.min(...notes);
    const high = Math.max(...notes);
    const span = high - low + 1;
    if (span > this._displayKeyCount()) {
      const required = Math.min(PNMaxOctaves, Math.ceil(span / 12));
      this.octaves = Math.max(this.octaves, required);
      this.midiMinimumOctaves = Math.max(this.midiMinimumOctaves || 0, required);
    }

    const count = this._displayKeyCount();
    let start = this.startMidi;
    if (low < start) start = low;
    if (high >= start + count) start = high - count + 1;
    if (count === previousCount) this._beginScrollTransition('piano', start);
    else this._finishScrollTransition();
    this._setPianoStart(start);
    this._buildKeys();
    if (typeof redraw === 'function') redraw();
  }

  _buildKeys() {
    this.whiteKeys = [];
    this.blackKeys = [];
    const baseZoneSize = this.guitarBaseZoneSize ?? GTZoneSize;
    this.guitarZoneSize = baseZoneSize;
    if (this.maximized && this.mode === 'guitar') {
      const fixedHeight = ry(GTSliderH) + ry(GTStripH) + ry(GTGap);
      const normalBody = ry(PNH) - fixedHeight;
      const availableBody = ry(PNY + PNH) - ry(PNMaxY) - fixedHeight;
      const minimum = Math.max(GTMinZoneSize, Math.ceil(baseZoneSize / (availableBody / normalBody)));
      this.guitarZoneSize = Math.max(minimum, Math.min(baseZoneSize, this.guitarZoomZoneSize ?? minimum));
      this.height = normalBody * baseZoneSize / this.guitarZoneSize + fixedHeight;
      this.y = ry(PNY + PNH) - this.height;
    }
    this.guitarZoneStart = Math.max(0, Math.min(this._maxZoneStart(), this.guitarZoneStart ?? 0));
    const totalSemitones = this._displayKeyCount();
    this._setPianoStart(this.startMidi);
    const isBlack = [false, true, false, true, false, false, true, false, true, false, true, false];

    let whiteCount = 0;
    for (let i = 0; i < totalSemitones; i++) {
      if (!isBlack[(this.startMidi + i) % 12]) whiteCount++;
    }

    if (this.maximized && this.mode === 'piano') {
      const normalCount = this._normalKeyCount();
      const normalStart = Math.min(this.startMidi, PNPianoMidiMax + 1 - normalCount);
      let normalWhiteCount = 0;
      for (let i = 0; i < normalCount; i++) {
        if (!isBlack[(normalStart + i) % 12]) normalWhiteCount++;
      }
      this.height = ry(PNH) * normalWhiteCount / whiteCount;
      this.y = ry(PNY + PNH) - this.height;
    }

    const whiteW = this.width / whiteCount;
    const blackW = whiteW * (PNBlackWidthPct / 100);
    const blackH = this.height * (PNBlackHeightPct / 100);
    let currentWhiteIdx = 0;

    for (let i = 0; i < totalSemitones; i++) {
      const midi = this.startMidi + i;
      const pc = midi % 12;

      if (!isBlack[pc]) {
        this.whiteKeys.push({
          midi, pc,
          x: this.x + currentWhiteIdx * whiteW,
          y: this.y,
          w: whiteW,
          h: this.height
        });
        currentWhiteIdx++;
      } else {
        const keyX = this.x + currentWhiteIdx * whiteW - blackW / 2;
        const clippedX = Math.max(this.x, keyX);
        const clippedRight = Math.min(this.x + this.width, keyX + blackW);
        this.blackKeys.push({
          midi, pc,
          x: clippedX,
          y: this.y,
          w: clippedRight - clippedX,
          h: blackH,
          partial: clippedX > keyX || clippedRight < keyX + blackW
        });
      }
    }
  }

  midiInputs() {
    return this.midiAccess
      ? Array.from(this.midiAccess.inputs.values()).filter(port => port.state !== 'disconnected')
      : [];
  }

  _acceptMidiInput(input, channel) {
    const selection = this.midiInputSelection ?? 'all';
    return input.state !== 'disconnected' && selection !== 'none' &&
      (selection === 'all' || selection === `port:${input.id}`) &&
      (!this.midiInputChannels || this.midiInputChannels.has(channel));
  }

  setMidiInputSelection(selection) {
    if (selection !== 'all' && selection !== 'none' &&
        !this.midiInputs().some(port => `port:${port.id}` === selection)) {
      throw new Error('Entrée MIDI indisponible.');
    }
    this.midiInputSelection = selection;
    this._pruneMidiInputState();
    this._updateMidiInputStatus();
    if (typeof this.onMidiOutputChange === 'function') this.onMidiOutputChange();
    if (typeof redraw === 'function') redraw();
  }

  setMidiInputChannel(channel, enabled) {
    if (!Number.isInteger(channel) || channel < 0 || channel > 15) {
      throw new Error('Canal MIDI d’entrée invalide.');
    }
    if (enabled) this.midiInputChannels.add(channel);
    else this.midiInputChannels.delete(channel);
    this._pruneMidiInputState();
    if (typeof this.onMidiOutputChange === 'function') this.onMidiOutputChange();
    if (typeof redraw === 'function') redraw();
  }

  _releaseMidiNote(input, channel, midi) {
    const channels = this._midiHeldNotes?.get(input);
    const notes = channels?.get(channel);
    if (!notes?.delete(midi)) return;
    if (!notes.size) channels.delete(channel);
    if (!channels.size) this._midiHeldNotes.delete(input);
    const heldElsewhere = [...this._midiHeldNotes.values()]
      .some(otherChannels => [...otherChannels.values()].some(otherNotes => otherNotes.has(midi)));
    if (!heldElsewhere) {
      if (this._midiOwnedNotes?.delete(midi)) {
        this.velocities.delete(midi);
        this.engine.noteOff(midi);
      }
    }
  }

  _pruneMidiInputState(disconnected = null) {
    for (const [input, channels] of this._midiHeldNotes ?? []) {
      for (const [channel, notes] of channels) {
        if (input === disconnected || !this._acceptMidiInput(input, channel)) {
          for (const midi of [...notes]) this._releaseMidiNote(input, channel, midi);
        }
      }
    }
    const inputs = new Set([...this.midiInputs(), ...(disconnected ? [disconnected] : [])]);
    for (const input of inputs) {
      const channels = this.sustainPedals.get(input);
      if (!channels) continue;
      for (const channel of channels) {
        if (input === disconnected || !this._acceptMidiInput(input, channel)) channels.delete(channel);
      }
      if (!channels.size) this.sustainPedals.delete(input);
    }
  }

  _updateMidiInputStatus() {
    const inputs = this.midiInputs();
    const selection = this.midiInputSelection ?? 'all';
    if (selection === 'none') this.midiStatus = 'MIDI : Entrée désactivée';
    else if (selection !== 'all') {
      const selected = inputs.find(input => `port:${input.id}` === selection);
      this.midiStatus = selected ? `MIDI : ${selected.name || selected.id}` : 'MIDI : Entrée déconnectée';
    } else {
      this.midiStatus = inputs.length > 0
        ? `MIDI : ${inputs.length === 1 ? inputs[0].name || inputs[0].id : `${inputs.length} entrées`}`
        : 'MIDI : Aucun clavier détecté';
    }
  }

  _initWebMIDI() {
    if (typeof navigator === 'undefined' || !navigator.requestMIDIAccess) {
      this.midiStatus = 'MIDI : Non supporté';
      return;
    }

    navigator.requestMIDIAccess()
      .then((access) => {
        this.midiAccess = access;
        this.midiOutput.updateAccess(access);
        this._updateMidiInputStatus();
        this.midiInputs().forEach(input => { input.onmidimessage = (msg) => this._handleMIDIMessage(msg, input); });

        access.onstatechange = (event) => {
          this.midiOutput.updateAccess(access);
          if (event.port.type === 'input' && event.port.state === 'disconnected') {
            this._pruneMidiInputState(event.port);
          }
          this._updateMidiInputStatus();
          this.midiInputs().forEach(input => { input.onmidimessage = (msg) => this._handleMIDIMessage(msg, input); });
          if (typeof this.onMidiOutputChange === 'function') this.onMidiOutputChange();
          if (typeof redraw === 'function') redraw();
        };
        if (typeof this.onMidiOutputChange === 'function') this.onMidiOutputChange();
        if (typeof redraw === 'function') redraw();
      }, (error) => {
        console.error('Accès MIDI impossible :', error);
        this.midiStatus = 'MIDI : Accès refusé';
        if (typeof this.onMidiOutputChange === 'function') this.onMidiOutputChange();
        if (typeof redraw === 'function') redraw();
      });
  }

  _handleMIDIMessage(message, input) {
    const [status, midi, velocity] = message.data;
    const command = status & 0xf0;
    const channel = status & 0x0f;
    if (!this._acceptMidiInput(input, channel)) return;

    if (command === 144 && velocity > 0) {
      this._midiHeldNotes ??= new Map();
      this._midiOwnedNotes ??= new Set();
      let channels = this._midiHeldNotes.get(input);
      if (!channels) this._midiHeldNotes.set(input, channels = new Map());
      let notes = channels.get(channel);
      if (!notes) channels.set(channel, notes = new Set());
      notes.add(midi);
      if (!this.engine.activeNotes.has(midi)) this._midiOwnedNotes.add(midi);
      this.velocities.set(midi, velocity);
      this.engine.noteOn(midi, { source: 'midi', velocity });
      if (this.mode === 'piano') this._followMidiNotes(midi);
    } else if (command === 128 || (command === 144 && velocity === 0)) {
      this._releaseMidiNote(input, channel, midi);
    } else if (command === 176 && midi === 64) {
      let channels = this.sustainPedals.get(input);
      if (!channels) {
        channels = new Set();
        this.sustainPedals.set(input, channels);
      }
      const wasPressed = channels.has(channel);
      const isPressed = velocity >= 64;
      if (isPressed) channels.add(channel);
      else channels.delete(channel);
      if (isPressed && !wasPressed && typeof this.onSustainPedal === 'function') {
        this.onSustainPedal();
      }
    }
  }
  _controlLayout() {
    const gap = rx(0.6);
    let holdW = rx(PNHoldBtnW);
    let midiW = rx(PNMidiBtnW);
    let clearW = rx(PNClearBtnW);
    let octW = rx(PNOctBoxW);
    let swW = octW;
    let zoomW = ry(PNHoldBtnH);
    if (appIsCompact()) {
      holdW = Math.max(holdW, PNCompactHoldW);
      midiW = Math.max(midiW, PNCompactMidiW);
      clearW = Math.max(clearW, PNCompactClearW);
      octW = Math.max(octW, PNCompactOctW);
      swW = Math.max(swW, PNCompactSwitchW);
      const factor = Math.min(1, (this.width - gap * 7) / (holdW + 3 * midiW + clearW + octW + swW + zoomW));
      holdW *= factor;
      midiW *= factor;
      clearW *= factor;
      octW *= factor;
      swW *= factor;
      zoomW *= factor;
    }
    const holdX = this.x + this.width - holdW;
    const soundX = holdX - gap - midiW;
    const settingsX = soundX - gap - midiW;
    const rhythmX = settingsX - gap - midiW;
    const clearX = rhythmX - gap - clearW;
    const octX = clearX - gap - octW;
    const swX = octX - gap - swW;
    const zoomX = swX - gap - zoomW;
    return { holdW, holdX, midiW, soundX, settingsX, rhythmX, clearW, clearX, octW, octX, swW, swX, zoomW, zoomX };
  }

  // Commutateurs dans la colonne de gauche : A (fonction des notes de l'accord) et œil en haut ; D et N en bas
  _viewSwitchRects() {
    const col = this._pianoScrollRects().left;
    const size = Math.min(col.w - 8, 2 * ry(PNViewSwitchSize),
      (this.height - 10) / 4, this.height / 4.2);
    if (size < PNViewSwitchMin) return null;
    const x = col.x + (col.w - size) / 2;
    const gap = Math.max(2, size * 0.04);
    const top = this.y + gap;
    const bottom = this.y + this.height - gap - size;
    const rect = y => ({ x, y, w: size, h: size });
    return {
      chord: rect(top), eye: rect(top + size + gap),
      degrees: rect(bottom - size - gap), notes: rect(bottom)
    };
  }

  _drawViewSwitches() {
    const rects = this._viewSwitchRects();
    if (!rects) return;
    const e = this.engine;
    const items = [
      ['chord', e.chordLabels === 'degree' ? '1' : 'A', e.chordLabels !== 'off', false], ['eye', null, e.hideOutOfScale, false],
      ['degrees', 'D', e.dotMode === 'degree', false], ['notes', 'N', e.showNotes, false]
    ];
    for (const [id, label, on, disabled] of items) {
      const r = rects[id];
      fill(on ? AppAccentBlue : DGTileMinorBg);
      stroke(DGTileBorder);
      strokeWeight(1);
      rect(r.x, r.y, r.w, r.h, r.w * 0.22);
      noStroke();
      fill(disabled ? AppTextMuted : AppTextPrimary);
      textAlign(CENTER, CENTER);
      textStyle(BOLD);
      if (label) {
        textSize(r.h * 0.62);
        text(label, r.x + r.w / 2, r.y + r.h / 2);
        if (id === 'degrees' && e.dotMode === 'none') {
          stroke(AppTextPrimary);
          strokeWeight(2);
          line(r.x + r.w * 0.2, r.y + r.h * 0.8, r.x + r.w * 0.8, r.y + r.h * 0.2);
          noStroke();
        }
      } else {
        const cx = r.x + r.w / 2;
        const cy = r.y + r.h / 2;
        noFill();
        stroke(AppTextPrimary);
        strokeWeight(1.5);
        ellipse(cx, cy, r.w * 0.7, r.h * 0.4);
        noStroke();
        fill(AppTextPrimary);
        circle(cx, cy, r.h * 0.2);
        if (on) {
          stroke(AppTextPrimary);
          strokeWeight(2);
          line(r.x + r.w * 0.2, r.y + r.h * 0.8, r.x + r.w * 0.8, r.y + r.h * 0.2);
        }
        noStroke();
      }
    }
  }

  _handleViewSwitchClick(mx, my) {
    const rects = this._viewSwitchRects();
    if (!rects) return false;
    const hit = id => mx >= rects[id].x && mx <= rects[id].x + rects[id].w &&
      my >= rects[id].y && my <= rects[id].y + rects[id].h;
    if (hit('notes')) this.engine.setShowNotes(!this.engine.showNotes);
    else if (hit('degrees')) this.engine.cycleDotMode();
    else if (hit('eye')) this.engine.setHideOutOfScale(!this.engine.hideOutOfScale);
    else if (hit('chord')) this.engine.cycleChordLabels();
    else return false;
    if (typeof redraw === 'function') redraw();
    return true;
  }

  // Touche ou case hors gamme et non jouée, masquée par l'œil
  _chordInk() {
    return HMDiatonicInk;
  }

  // OSD : fonction de la note dans l'accord reconnu (1, m3, 5, Δ7...)
  _drawChordLabel(label, x, y, size, align = CENTER, isRoot = false) {
    textAlign(align, TOP);
    textStyle(BOLD);
    textSize(size);
    const str = formatMusicNotation(label);
    const padX = size * 0.25;
    const w = textWidth(str) + padX * 2;
    const h = size * 1.2;
    fill(PNChordLabelBg);
    if (isRoot) {
      stroke(PNRootDotInk);
      strokeWeight(Math.max(1.5, size * 0.12));
    } else noStroke();
    rect(align === LEFT ? x - padX : x - w / 2, y - size * 0.1, w, h, size * 0.2);
    noStroke();
    fill(this._chordInk());
    text(str, x, y);
  }

  _isHiddenByEye(pc, midi, scalePCs) {
    return this.engine.hideOutOfScale && !scalePCs.has(pc) && !this.engine.activeNotes.has(midi);
  }

  _pianoScrollRects() {
    return {
      left: { x: 0, y: this.y, w: Math.max(0, this.x), h: this.height },
      right: { x: this.x + this.width, y: this.y, w: Math.max(0, width - this.x - this.width), h: this.height }
    };
  }

  _switchLockWidth(switchWidth) {
    return Math.min(PNSwitchLockW, switchWidth * 0.35);
  }

  handleMousePressed(mx, my, button = 0) {
    this._selectingPianoZone = false;
    if (button === 2) { this._rightHeld = true; return this._handleRightClick(mx, my); }
    this._rightHeld = false;
    const btnH = ry(PNHoldBtnH);
    const btnY = this.y - btnH - ry(0.8);
    const { holdW, holdX, midiW, soundX, settingsX, rhythmX, clearW, clearX, octW, octX, swW, swX, zoomW, zoomX } = this._controlLayout();

    if (mx >= zoomX && mx <= zoomX + zoomW && my >= btnY && my <= btnY + btnH) {
      this._finishScrollTransition();
      this.maximized = !this.maximized;
      if (this.onMaximizeChange) this.onMaximizeChange();
      if (typeof redraw === 'function') redraw();
      return true;
    }

    if (mx >= soundX && mx <= soundX + midiW && my >= btnY && my <= btnY + btnH) {
      if (!this.midiOutput.setMuted(!this.midiOutput.muted) && this.onMidiSettings) this.onMidiSettings();
      return true;
    }
    if (mx >= settingsX && mx <= settingsX + midiW && my >= btnY && my <= btnY + btnH) {
      if (this.onMidiSettings) this.onMidiSettings();
      return true;
    }
    if (mx >= rhythmX && mx <= rhythmX + midiW && my >= btnY && my <= btnY + btnH) {
      if (this.onRhythmSettings) this.onRhythmSettings();
      return true;
    }

    if (mx >= clearX && mx <= clearX + clearW && my >= btnY && my <= btnY + btnH) {
      this.engine.clearNotes();
      return true;
    }

    if (mx >= swX && mx <= swX + swW && my >= btnY && my <= btnY + btnH) {
      if (mx >= swX + swW - this._switchLockWidth(swW)) {
        this.lockViewMode = !this.lockViewMode;
      } else {
        this._finishScrollTransition();
        this.mode = this.mode === 'piano' ? 'guitar' : 'piano';
        this._lastActiveSig = '';
        if (this.maximized) this._buildKeys();
      }
      if (typeof redraw === 'function') redraw();
      return true;
    }

    if (this._handleViewSwitchClick(mx, my)) return true;

    if (this.mode === 'guitar') {
      const g = this._guitarGeom();
      if (mx >= g.lx && mx < g.nx && my >= g.ny && my < g.ny + g.nh) {
        const row = Math.floor((my - g.ny) / g.rowH);
        this.guitarDisabledStrings ^= 1 << row;
        if (typeof redraw === 'function') redraw();
        return true;
      }
      if (mx >= g.nx && mx < g.nx + g.nw && my >= g.fy && my < g.fy + g.fh) {
        this._handleFretStripClick(mx, my);
        if (typeof redraw === 'function') redraw();
        return true;
      }
      if (mx >= g.sx && mx <= g.sx + g.sw && my >= g.sy && my <= g.sy + g.sh) {
        this._draggingZone = true;
        this._setZoneFromX(mx);
        if (typeof redraw === 'function') redraw();
        return true;
      }
    }

    if (this.mode === 'piano') {
      const arrows = this._pianoScrollRects();
      for (const [direction, rect] of [[-1, arrows.left], [1, arrows.right]]) {
        if (mx >= rect.x && mx < rect.x + rect.w && my >= rect.y && my <= rect.y + rect.h) {
          const target = Math.max(PNPianoMidiMin,
            Math.min(PNPianoMidiMax + 1 - this._displayKeyCount(), this.startMidi + direction * 12));
          this._beginScrollTransition('piano', target);
          this._setPianoStart(target);
          this._buildKeys();
          if (typeof redraw === 'function') redraw();
          return true;
        }
      }
    }

    // Mini-sélecteur de l'étendue visible
    if (mx >= octX && mx <= octX + octW && my >= btnY && my <= btnY + btnH) {
      this._finishScrollTransition();
      if (this.mode === 'guitar') {
        const change = mx < octX + octW / 2 ? -1 : 1;
        if (this.maximized) {
          this.guitarZoomZoneSize = this.guitarZoneSize + change;
        } else {
          this.guitarBaseZoneSize = Math.max(GTMinZoneSize,
            Math.min(this.guitarFrets + 1, (this.guitarBaseZoneSize ?? GTZoneSize) + change));
        }
        this._buildKeys();
        if (this.maximized) this.guitarZoomZoneSize = this.guitarZoneSize;
        if (typeof redraw === 'function') redraw();
        return true;
      }
      const displayed = this._displayOctaves();
      const compactLimit = Math.max(PNMinOctaves, Math.floor(this.width / (7 * PNCompactWhiteMinW)));
      if (mx < octX + octW / 2) {
        this.octaves = Math.max(PNMinOctaves, displayed - 1);
        this.midiMinimumOctaves = appIsCompact() && this.octaves > compactLimit ? this.octaves : 0;
      } else {
        const next = Math.min(PNMaxOctaves, displayed + 1);
        if (!appIsCompact() || next <= compactLimit || this.midiMinimumOctaves > 0) {
          this.octaves = next;
          this.midiMinimumOctaves = appIsCompact() && next > compactLimit ? next : 0;
        }
      }
      this._buildKeys();
      if (typeof redraw === 'function') redraw();
      return true;
    }

    // Clic sur le bouton Hold (Maintien)
    if (mx >= holdX && mx <= holdX + holdW && my >= btnY && my <= btnY + btnH) {
      this.holdMode = !this.holdMode;
      if (!this.holdMode) {
        this.velocities.clear();
        this.engine.clearNotes();
      }
      if (typeof redraw === 'function') redraw();
      return true;
    }

    const hitKey = this._getKeyAt(mx, my);
    if (!hitKey) return false;
    this._finishScrollTransition();

    if (button === 0 && this._isPianoZoneAt(mx, my)) {
      this._selectingPianoZone = true;
      this._pickPianoBound(hitKey.midi);
      if (typeof redraw === 'function') redraw();
      return true;
    }

    if (this._holdActive()) {
      if (this.engine.activeNotes.has(hitKey.midi)) {
        this.velocities.delete(hitKey.midi);
        this.engine.noteOff(hitKey.midi);
      } else {
        this.velocities.set(hitKey.midi, 100);
        this.engine.noteOn(hitKey.midi);
      }
    } else {
      this.velocities.clear();
      this.engine.clearNotes();
      this.velocities.set(hitKey.midi, 100);
      this.engine.noteOn(hitKey.midi);
      this._lastDraggedMidi = hitKey.midi;
    }
    return true;
  }

  handleMouseDragged(mx, my) {
    if (this._draggingZone) {
      this._setZoneFromX(mx);
      if (typeof redraw === 'function') redraw();
      return;
    }
    if (this._holdActive() || this._rightHeld || this._selectingPianoZone) return;
    if (this._isPianoZoneAt(mx, my)) return;
    const hitKey = this._getKeyAt(mx, my);
    if (hitKey && hitKey.midi !== this._lastDraggedMidi) {
      this.velocities.clear();
      this.engine.clearNotes();
      this.velocities.set(hitKey.midi, 100);
      this.engine.noteOn(hitKey.midi);
      this._lastDraggedMidi = hitKey.midi;
    }
  }

  handleMouseReleased() {
    this._rightHeld = false;
    if (this._selectingPianoZone) {
      this._selectingPianoZone = false;
      return;
    }
    if (this._draggingZone) {
      this._draggingZone = false;
      return;
    }
    if (!this._holdActive() && this._lastDraggedMidi !== undefined) {
      this.velocities.clear();
      this.engine.clearNotes();
      this._lastDraggedMidi = undefined;
    }
  }

  _getKeyAt(mx, my) {
    if (this.mode === 'guitar') return this._guitarCellAt(mx, my);
    const hit = this._scrollHit(mx, my, 'piano');
    const x = hit?.x ?? mx;
    const blackKeys = hit?.old ? this._scrollTransition.oldBlackKeys : this.blackKeys;
    const whiteKeys = hit?.old ? this._scrollTransition.oldWhiteKeys : this.whiteKeys;
    for (let k of blackKeys) {
      if (x >= k.x && x <= k.x + k.w && my >= k.y && my <= k.y + k.h) return k;
    }
    for (let k of whiteKeys) {
      if (x >= k.x && x <= k.x + k.w && my >= k.y && my <= k.y + k.h) return k;
    }
    return null;
  }

  handleKeyPressed(keyChar) {
    const k = keyChar.toLowerCase();
    if (k === 'shift') { this._setShiftHold(true); return true; }
    if (k === 'w') { this.baseKeyboardOctave = Math.max(1, this.baseKeyboardOctave - 1); return true; }
    if (k === 'x') { this.baseKeyboardOctave = Math.min(6, this.baseKeyboardOctave + 1); return true; }

    const midi = this.keyboardNotes.get(k) ?? this._keyToMidi(k);
    if (midi !== null) {
      this.keyboardNotes.set(k, midi);
      if (this.shiftHeld) this.shiftLatchedKeys.add(k);
    }
    if (midi !== null && !this.engine.activeNotes.has(midi)) {
      if (!this.shiftHeld) this.holdMode = false;
      this.velocities.set(midi, 100);
      this.engine.noteOn(midi);
      return true;
    }
    return false;
  }

  handleKeyReleased(keyChar) {
    const k = keyChar.toLowerCase();
    if (k === 'shift') { this._setShiftHold(false); return true; }
    const midi = this.keyboardNotes.get(k) ?? this._keyToMidi(k);
    this.keyboardNotes.delete(k);
    const latched = this.shiftLatchedKeys.delete(k);
    if (midi !== null && !this._holdActive() && !latched) {
      this.velocities.delete(midi);
      this.engine.noteOff(midi);
      return true;
    }
    return false;
  }

  _keyToMidi(k) {
    const map = {
      'q': 0, 'z': 1, 's': 2, 'e': 3, 'd': 4, 'f': 5, 't': 6, 'g': 7, 'y': 8, 'h': 9, 'u': 10, 'j': 11,
      'k': 12, 'o': 13, 'l': 14, 'p': 15, 'm': 16
    };
    return (k in map) ? (this.baseKeyboardOctave + 1) * 12 + map[k] : null;
  }
  // Flash d'impact : seul état temporel, l'enfoncement est immédiat (p = 0 ou 1)
  _syncAnim() {
    const now = performance.now();
    if (!this._anim) this._anim = new Map();
    // Un effacement + nouvelles notes dans le même tick : les notes communes doivent se ré-enfoncer
    if (this._clearEpoch !== this.engine.clearEpoch) {
      this._clearEpoch = this.engine.clearEpoch;
      this._anim.clear();
    }
    for (const midi of this.engine.activeNotes.keys()) {
      if (!this._anim.has(midi)) this._anim.set(midi, { t: now, p: 1, flash: 1 });
    }
    let busy = false;
    for (const [midi, a] of this._anim) {
      if (!this.engine.activeNotes.has(midi)) { this._anim.delete(midi); continue; }
      a.flash = Math.max(0, 1 - (now - a.t) / FXFlashMs);
      busy = busy || a.flash > 0;
    }
    if (busy && !this._animFrame && typeof requestAnimationFrame === 'function' && typeof redraw === 'function') {
      this._animFrame = requestAnimationFrame(() => { this._animFrame = null; redraw(); });
    }
  }

  _animOf(midi) {
    return this._anim?.get(midi) ?? { p: 0, flash: 0 };
  }

  _degreeLabel(pc) {
    const sc = this.engine.currentScale;
    const idx = sc.notes.findIndex(n => n.pc === pc);
    if (idx >= 0 && sc.degrees[idx]) return String(sc.degrees[idx]);
    return PNChromaticDegrees[(pc - sc.root.pc + 12) % 12];
  }

  _degreeInk(isRoot, inScale) {
    return isRoot ? PNRootDotInk : inScale ? PNScaleDotInk : AppAccentOrange;
  }

  _instrumentScale() {
    if (!this.maximized) return 1;
    return this.mode === 'guitar'
      ? (this.guitarBaseZoneSize ?? GTZoneSize) / this.guitarZoneSize
      : this.height / ry(PNH);
  }

  _guitarNoteDiameter(g) {
    const spacing = Math.min(g.rowH, g.cellW);
    return Math.max(0, Math.min(spacing - GTRingWeight,
      (spacing - GTRingWeight / 2) / (1 + GTDotLiftPct)));
  }

  _guitarCapsuleWidth(dia, lift, cellW) {
    return Math.max(0, Math.min(dia * PNCapsuleWidthRatio,
      cellW - GTRingWeight, cellW - lift - GTRingWeight / 2));
  }

  // Pastille de degré (piano) : disque plein avec le degré en blanc
  _drawDegreeDot(cx, cy, dia, pc, isRoot, inScale) {
    noStroke();
    fill(this._degreeInk(isRoot, inScale));
    circle(cx, cy, dia);
    fill(GTPressedInk);
    textStyle(BOLD);
    textAlign(CENTER, CENTER);
    textSize(rf(PNDegreeFont) * this._instrumentScale());
    const label = formatMusicNotation(this._degreeLabel(pc));
    textSize(Math.min(textSize(), textSize() * dia * 0.7 / textWidth(label)));
    text(label, cx, cy);
  }

  // Gélule de la guitare : note | degré. Au repos : fond blanc, liseré et degré colorés (rouge = tonique).
  // Jouée : remplie de la couleur du degré, texte et séparateur blancs.
  _drawDegreeCapsule(cx, cy, dia, lift, cellW, midi, noteLabel, { pressed, isRoot, inScale }) {
    const h = dia;
    const w = noteLabel ? this._guitarCapsuleWidth(dia, lift, cellW) : dia;
    const ink = this._degreeInk(isRoot, inScale);
    const deg = formatMusicNotation(this._degreeLabel(midi % 12));
    let x = cx - w / 2;
    let y = cy - h / 2;

    noStroke();
    if (!pressed) {
      fill(GTDotShadowInk);
      rect(x, y, w, h, h / 2);
      x -= lift;
      y -= lift;
      fill(GTNoteBg);
      stroke(ink);
    } else {
      const a = this._animOf(midi);
      const base = isRoot || !inScale ? ink : AppAccentBlue;
      fill(a.flash > 0.01 ? lerpColor(color(base), color(FXFlashInk), a.flash * 0.8) : base);
      stroke(GTPressedInk);
    }
    strokeWeight(GTRingWeight);
    rect(x, y, w, h, h / 2);

    if (noteLabel) {
      stroke(pressed ? GTPressedInk : ink);
      strokeWeight(1.5);
      line(x + w / 2, y + h * 0.22, x + w / 2, y + h * 0.78);
    }
    noStroke();

    const half = noteLabel ? w / 2 - GTRingWeight : w;
    textAlign(CENTER, CENTER);
    textStyle(BOLD);
    if (noteLabel) {
      textSize(rf(GTNoteFont) * this._instrumentScale());
      textSize(Math.min(textSize(), textSize() * half * 0.9 / textWidth(noteLabel)));
      fill(pressed ? GTPressedInk : GTNoteInk);
      text(noteLabel, x + w / 4, y + h / 2);
    }
    textSize(rf(GTNoteFont) * this._instrumentScale());
    textSize(Math.min(textSize(), textSize() * half * 0.9 / textWidth(deg)));
    fill(pressed ? GTPressedInk : ink);
    text(deg, noteLabel ? x + w * 0.75 : x + w / 2, y + h / 2);
  }

  _drawGuitar(radius, scalePCs, rootPC) {
    this._autoFollowNotes();
    this._syncAnim();
    const g = this._guitarGeom();
    const n = this.guitarOpenMidi.length;

    fill(GTWoodBg);
    stroke(GTOutlineInk);
    strokeWeight(1);
    rect(g.nx, g.ny, g.nw, g.nh);

    // Frettes (la frette 0 = corde à vide, séparée par le sabot)
    for (let c = 1; c < this.guitarZoneSize; c++) {
      const isNut = this.guitarZoneStart === 0 && c === 1;
      stroke(isNut ? GTNutInk : GTFretInk);
      strokeWeight(isNut ? GTNutWeight : GTFretWeight);
      line(g.nx + c * g.cellW, g.ny, g.nx + c * g.cellW, g.ny + g.nh);
    }

    // Cordes
    stroke(GTStringInk);
    for (let r = 0; r < n; r++) {
      strokeWeight(GTStringBaseWeight + r * GTStringStepWeight);
      const yy = g.ny + (r + 0.5) * g.rowH;
      line(g.nx, yy, g.nx + g.nw, yy);
    }

    const dia = this._guitarNoteDiameter(g);
    const lift = dia * GTDotLiftPct;
    const fontScale = this._instrumentScale();
    const anyPlayed = this.engine.activeNotes.size > 0;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < this.guitarZoneSize; c++) {
        const fret = this.guitarZoneStart + c;
        const midi = this.guitarOpenMidi[r] + fret;
        const cx = g.nx + (c + 0.5) * g.cellW;
        const cy = g.ny + (r + 0.5) * g.rowH;
        const active = this._isFretActive(fret) && this._isStringActive(r);
        const pressed = active && this.engine.activeNotes.has(midi);
        const pc = midi % 12;
        const inScale = scalePCs.has(pc);
        const isRoot = pc === rootPC;
        const label = formatMusicNotation(this.engine.spellNote(midi));
        if (this._sequenceOnly() && !pressed) continue;
        if (this._isHiddenByEye(pc, midi, scalePCs)) continue;
        if (anyPlayed && !pressed && inScale) {
          // Notes non jouées : fond du manche et liseré de gamme ou de tonique
          const w = this.engine.dotMode === 'degree' && this.engine.showNotes
            ? this._guitarCapsuleWidth(dia, lift, g.cellW) : dia;
          fill(GTWoodBg);
          if (this.engine.dotMode === 'none') {
            noStroke();
          } else {
            stroke(isRoot ? PNRootDotInk : PNScaleDotInk);
            strokeWeight(GTScaleHintRingWeight);
          }
          rect(cx - w / 2, cy - dia / 2, w, dia, dia / 2);
          noStroke();
          if (this.engine.showNotes || this.engine.degreeMode) {
            fill(GTNoteDimInk);
            textStyle(NORMAL);
            textSize(rf(GTNoteFont) * fontScale);
            textAlign(CENTER, CENTER);
            const degree = this.engine.degreeMode ? formatMusicNotation(this._degreeLabel(pc)) : '';
            const dimLabel = [this.engine.showNotes ? label : '', degree].filter(Boolean).join(' | ');
            if (degree) textSize(Math.min(textSize(), textSize() * w * 0.9 / textWidth(dimLabel)));
            text(dimLabel, cx, cy);
          }
          continue;
        }
        let tx = cx;
        let ty = cy;

        if (this.engine.degreeMode && (pressed || inScale)) {
          this._drawDegreeCapsule(cx, cy, dia, lift, g.cellW, midi,
            this.engine.showNotes ? label : null, { pressed, isRoot, inScale });
          continue;
        }

        if (pressed) {
          const a = this._animOf(midi);
          const base = isRoot ? PNRootDotInk : AppAccentBlue;
          fill(a.flash > 0.01 ? lerpColor(color(base), color(FXFlashInk), a.flash * 0.8) : base);
          stroke(GTPressedInk);
          strokeWeight(GTRingWeight);
          circle(cx, cy, dia);
          noStroke();
          fill(GTPressedInk);
          textStyle(BOLD);
        } else if (inScale && this.engine.dotMode !== 'none') {
          // Pastille légèrement soulevée (haut gauche), son ombre pleine reste à la place de la note
          noStroke();
          fill(GTDotShadowInk);
          circle(cx, cy, dia);
          fill(GTNoteBg);
          stroke(isRoot ? PNRootDotInk : PNScaleDotInk);
          strokeWeight(GTRingWeight);
          circle(cx - lift, cy - lift, dia);
          noStroke();
          fill(GTNoteInk);
          textStyle(BOLD);
          tx = cx - lift;
          ty = cy - lift;
        } else {
          noStroke();
          fill(inScale ? GTNoteInk : GTNoteDimInk);
          textStyle(inScale ? BOLD : NORMAL);
        }
        textSize(rf(GTNoteFont) * fontScale);
        textAlign(CENTER, CENTER);
        if (this.maximized) fitTextToWidth(label, g.cellW * 0.9);
        if (this.engine.showNotes) text(label, tx, ty);
      }
    }

    // OSD de l'accord : fonction de chaque note, à droite de la pastille
    const chordTones = this.engine.chordToneLabels;
    if (chordTones.size) {
      const chordRootPC = this.engine.currentChord.root.pc;
      const w = this.engine.degreeMode && this.engine.showNotes ? this._guitarCapsuleWidth(dia, lift, g.cellW) : dia;
      const size = rf(GTNoteFont) * fontScale * 1.1;
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < this.guitarZoneSize; c++) {
          const midi = this.guitarOpenMidi[r] + this.guitarZoneStart + c;
          const tone = chordTones.get(midi % 12);
          if (!tone || !this.engine.activeNotes.has(midi)) continue;
          this._drawChordLabel(tone, g.nx + (c + 0.5) * g.cellW + w / 2 + 2, g.ny + (r + 0.5) * g.rowH - size / 2, size, LEFT, midi % 12 === chordRootPC);
        }
      }
    }

    // Frettes et cordes désactivées : assombries
    noStroke();
    fill(0, 0, 0, GTDisabledAlpha);
    for (let c = 0; c < this.guitarZoneSize; c++) {
      if (!this._isFretActive(this.guitarZoneStart + c)) rect(g.nx + c * g.cellW, g.ny, g.cellW, g.nh);
    }
    for (let r = 0; r < n; r++) {
      if (this._isStringActive(r)) continue;
      for (let c = 0; c < this.guitarZoneSize; c++) {
        if (this._isFretActive(this.guitarZoneStart + c)) {
          rect(g.nx + c * g.cellW, g.ny + r * g.rowH, g.cellW, g.rowH);
        }
      }
    }

    // Noms des cordes toujours visibles, indépendamment de la fenêtre de cases
    noStroke();
    textAlign(CENTER, CENTER);
    textStyle(BOLD);
    for (let r = 0; r < n; r++) {
      const label = formatMusicNotation(this.engine.spellNote(this.guitarOpenMidi[r]));
      fill(this._isStringActive(r) ? AppTextPrimary : AppTextMuted);
      textSize(Math.min(g.rowH * 0.7, g.lw * 0.8));
      textSize(Math.min(textSize(), textSize() * g.lw * 0.9 / textWidth(label)));
      text(label, g.lx + g.lw / 2, g.ny + (r + 0.5) * g.rowH);
    }

    // Bandeau des numéros de frettes (cliquables) : pastilles repères à la place des numéros
    fill(GTStripBg);
    stroke(GTOutlineInk);
    strokeWeight(1);
    rect(g.nx, g.fy, g.nw, g.fh, 0, 0, radius, radius);
    for (let c = 0; c < this.guitarZoneSize; c++) {
      const fret = this.guitarZoneStart + c;
      const cx = g.nx + (c + 0.5) * g.cellW;
      const cy = g.fy + g.fh / 2;
      noStroke();
      if (this._pendingFret === fret) {
        fill(GTStripPendingBg);
        rect(g.nx + c * g.cellW, g.fy, g.cellW, g.fh);
      }
      fill(this._isFretActive(fret) ? GTStripInk : GTStripDisabledInk);
      const dots = this._fretMarkerDots(fret);
      const dd = Math.min(g.fh * GTMarkerDotPct, g.cellW * GTMarkerDotColPct);
      if (dots === 1) {
        circle(cx, cy, dd);
      } else if (dots === 2) {
        circle(cx - dd * GTMarkerDoubleGap, cy, dd);
        circle(cx + dd * GTMarkerDoubleGap, cy, dd);
      } else {
        textSize(rf(GTFretNumFont));
        textStyle(NORMAL);
        textAlign(CENTER, CENTER);
        text(fret, cx, cy);
      }
    }

    // Ascenseur horizontal : piste de 25 cases + rectangle de zone
    fill(GTSliderBg);
    stroke(GTOutlineInk);
    strokeWeight(1);
    rect(g.sx, g.sy, g.sw, g.sh, radius * 0.5);
    noStroke();
    for (let f = 0; f <= this.guitarFrets; f++) {
      const cx = g.sx + (f + 0.5) * g.trackCellW;
      const cy = g.sy + g.sh / 2;
      const dots = this._fretMarkerDots(f);
      const dd = g.sh * GTSliderMarkerPct;
      fill(0, 0, 0, this._isFretActive(f) ? 130 : 50);
      if (dots === 1) circle(cx, cy, dd);
      else if (dots === 2) { circle(cx - dd * GTMarkerDoubleGap, cy, dd); circle(cx + dd * GTMarkerDoubleGap, cy, dd); }
      if (!this._isFretActive(f)) {
        fill(0, 0, 0, 45);
        rect(g.sx + f * g.trackCellW, g.sy, g.trackCellW, g.sh);
      }
    }
    fill(0, 0, 0, GTSliderZoneAlpha);
    stroke(GTOutlineInk);
    strokeWeight(GTSliderZoneWeight);
    rect(g.sx + this.guitarZoneStart * g.trackCellW, g.sy, this.guitarZoneSize * g.trackCellW, g.sh, radius * 0.5);
  }

  draw() {
    push();

    const { holdW: btnW, holdX: btnX, midiW, soundX, settingsX, rhythmX, clearW, clearX, octW, octX, swW, swX, zoomW, zoomX } = this._controlLayout();
    const btnH = ry(PNHoldBtnH);
    const btnY = this.y - btnH - ry(0.8);
    const radius = ry(0.7);

    // 1. Statut MIDI / clavier PC sous l'instrument
    fill(AppTextMuted);
    textSize(rf(PNStatusFont));
    textStyle(NORMAL);
    textAlign(LEFT, CENTER);
    const outputStatus = this.midiOutput.error ? `  |  ${this.midiOutput.error}` : '';
    text(`${this.midiStatus}${outputStatus}  |  Clavier PC : Q-M / Z-P (Octave ${this.baseKeyboardOctave}, W/X : +/-)`, this.x, this.y + this.height + ry(1.4));

    // Tonalité courante dans la zone libre à gauche des boutons
    const sc = this.engine.currentScale;
    const tonality = formatMusicNotation(`${sc.root.getName({ latin: this.engine.latin, forcedNote: sc.rootLetter })} ${sc.modeLabel}`);
    fill(AppAccentCyan);
    textSize(rf(PNTonalityFont));
    textStyle(BOLD);
    textAlign(LEFT, CENTER);
    const tonalityW = Math.max(0, zoomX - ry(0.8) - this.x);
    if (tonalityW > 0) {
      textSize(Math.min(textSize(), textSize() * tonalityW / textWidth(tonality)));
      text(tonality, this.x, btnY + btnH / 2);
    }

    if (this.maximized) {
      const hint = '← → : tonalité  ·  ↑ ↓ : mode (selon les verrouillages)';
      fill(AppTextSecondary);
      textSize(rf(PNStatusFont));
      textStyle(NORMAL);
      textAlign(LEFT, CENTER);
      fitTextToWidth(hint, this.width);
      text(hint, this.x, btnY - ry(1.5));
    }

    fill(this.maximized ? AppAccentBlue : DGTileMinorBg);
    stroke(this.maximized ? DGTileRootBorder : DGTileBorder);
    strokeWeight(1);
    rect(zoomX, btnY, zoomW, btnH, radius);
    noFill();
    stroke(AppTextPrimary);
    strokeWeight(1.5);
    const ic = Math.min(zoomW, btnH) * 0.32;
    const icx = zoomX + zoomW / 2;
    const icy = btnY + btnH / 2;
    if (this.maximized) {
      rect(icx - ic * 0.8, icy - ic * 0.4, ic * 1.6, ic * 0.8);
    } else {
      rect(icx - ic * 0.5, icy - ic * 0.2, ic, ic);
      rect(icx - ic * 0.2, icy - ic * 0.5, ic, ic);
    }

    fill(this._holdActive() ? AppAccentOrange : DGTileMinorBg);
    stroke(this._holdActive() ? '#fdba74' : DGTileBorder);
    strokeWeight(1);
    rect(btnX, btnY, btnW, btnH, radius);
    noStroke();
    fill(AppTextPrimary);
    textSize(rf(PNHoldFont));
    textStyle(BOLD);
    textAlign(CENTER, CENTER);
    const holdLabel = 'Hold';
    if (appIsCompact()) textSize(Math.min(textSize(), textSize() * Math.max(0, btnW - 4) / textWidth(holdLabel)));
    text(holdLabel, btnX + btnW / 2, btnY + btnH / 2);

    fill(this.midiOutput.muted ? DGTileMinorBg : AppAccentBlue);
    stroke(DGTileBorder);
    strokeWeight(1);
    rect(soundX, btnY, midiW, btnH, radius);
    fill(DGTileMinorBg);
    rect(settingsX, btnY, midiW, btnH, radius);
    fill(this.midiOutput.drumsEnabled ? AppAccentBlue : DGTileMinorBg);
    rect(rhythmX, btnY, midiW, btnH, radius);
    const iconX = soundX + midiW / 2;
    const iconY = btnY + btnH / 2;
    const iconSize = Math.min(midiW, btnH) * 0.6;
    noStroke();
    fill(AppTextPrimary);
    rect(iconX - iconSize * 0.4, iconY - iconSize * 0.2, iconSize * 0.25, iconSize * 0.4);
    triangle(iconX - iconSize * 0.15, iconY - iconSize * 0.2,
      iconX + iconSize * 0.15, iconY - iconSize * 0.4, iconX + iconSize * 0.15, iconY + iconSize * 0.4);
    triangle(iconX - iconSize * 0.15, iconY - iconSize * 0.2,
      iconX - iconSize * 0.15, iconY + iconSize * 0.2, iconX + iconSize * 0.15, iconY + iconSize * 0.4);
    stroke(this.midiOutput.muted ? '#ef4444' : AppTextPrimary);
    strokeWeight(2);
    if (this.midiOutput.muted) {
      line(iconX - iconSize * 0.4, iconY - iconSize * 0.4, iconX + iconSize * 0.45, iconY + iconSize * 0.4);
    } else {
      line(iconX + iconSize * 0.3, iconY - iconSize * 0.2, iconX + iconSize * 0.4, iconY);
      line(iconX + iconSize * 0.4, iconY, iconX + iconSize * 0.3, iconY + iconSize * 0.2);
    }
    noStroke();
    fill(AppTextPrimary);
    textSize(Math.min(rf(2.2), btnH * 0.7));
    text('⚙', settingsX + midiW / 2, btnY + btnH / 2);
    const drumX = rhythmX + midiW / 2;
    const drumY = btnY + btnH / 2;
    const drumSize = Math.min(midiW, btnH) * 0.48;
    noFill();
    stroke(AppTextPrimary);
    strokeWeight(1.5);
    rect(drumX - drumSize * 0.5, drumY - drumSize * 0.2, drumSize, drumSize * 0.55);
    line(drumX - drumSize * 0.6, drumY - drumSize * 0.2, drumX + drumSize * 0.6, drumY - drumSize * 0.2);
    line(drumX - drumSize * 0.45, drumY - drumSize * 0.65, drumX + drumSize * 0.25, drumY - drumSize * 0.2);
    line(drumX + drumSize * 0.45, drumY - drumSize * 0.65, drumX - drumSize * 0.25, drumY - drumSize * 0.2);
    noStroke();

    fill(PNClearBtnBg);
    rect(clearX, btnY, clearW, btnH, radius);
    fill(AppTextPrimary);
    textSize(rf(PNClearFont));
    if (appIsCompact()) textSize(Math.min(textSize(), textSize() * Math.max(0, clearW - 4) / textWidth("Effacer notes")));
    text("Effacer notes", clearX + clearW / 2, btnY + btnH / 2);

        // Mini-sélecteur nombre d'octaves (- 4 Oct +)
    fill(DGTileMinorBg);
    stroke(DGTileBorder);
    strokeWeight(1);
    rect(swX, btnY, swW, btnH, radius);
    noStroke();
    fill(AppTextPrimary);
    textSize(rf(PNSwitchFont));
    textStyle(BOLD);
    textAlign(CENTER, CENTER);
    const switchLabel = this.mode === 'piano' ? 'Piano ⇄' : 'Guitare ⇄';
    const lockW = this._switchLockWidth(swW);
    fitTextToWidth(switchLabel, swW - lockW - 4);
    text(switchLabel, swX + (swW - lockW) / 2, btnY + btnH / 2);
    drawPadlock(swX + swW - lockW / 2, btnY + btnH / 2, this.lockViewMode,
      Math.min(1, lockW / 12, btnH / 14));

    fill(DGTileMinorBg);
    stroke(DGTileBorder);
    strokeWeight(1);
    rect(octX, btnY, octW, btnH, radius);
    noStroke();
    fill(AppTextSecondary);
    textSize(rf(PNOctSignFont));
    textStyle(BOLD);
    textAlign(CENTER, CENTER);
    text('-', octX + octW * 0.15, btnY + btnH / 2);
    text('+', octX + octW * 0.85, btnY + btnH / 2);
    fill(AppAccentCyan);
    textSize(rf(PNOctLabelFont));
    const visibleKeys = this._displayKeyCount();
    const normalKeys = this._normalKeyCount();
    const octLabel = this.mode === 'guitar'
      ? `${this.guitarZoneSize} cases`
      : this.maximized && visibleKeys !== normalKeys
        ? `${visibleKeys} / ${normalKeys} notes`
        : normalKeys === PNMaxKeys ? `${PNMaxKeys} notes` : `${this._displayOctaves()} Oct`;
    if (this.mode === 'guitar' || appIsCompact()) textSize(Math.min(textSize(), textSize() * octW * 0.6 / textWidth(octLabel)));
    text(octLabel, octX + octW / 2, btnY + btnH / 2);

    const scalePCs = new Set(this.engine.currentScale.notes.map(n => n.pc));
    const rootPC = this.engine.currentScale.root.pc;
    this._drawViewSwitches();

    if (this.mode === 'guitar') {
      this._drawGuitar(radius, scalePCs, rootPC);
      pop();
      return;
    }

    const arrows = this._pianoScrollRects();
    for (const [direction, rect] of [[-1, arrows.left], [1, arrows.right]]) {
      const enabled = direction < 0 ? this.startMidi > PNPianoMidiMin
        : this.startMidi + this._displayKeyCount() <= PNPianoMidiMax;
      fill(enabled ? AppTextSecondary : AppTextMuted);
      noStroke();
      const cx = rect.x + rect.w / 2;
      const cy = rect.y + rect.h / 2;
      const arrowW = Math.max(rx(PNScrollButtonW), PNScrollHitMin);
      const arrowH = Math.max(ry(PNScrollButtonH), PNScrollHitMin);
      const size = Math.min(rect.w, rect.h, arrowW, arrowH) * PNScrollTriangle / 2;
      triangle(cx + direction * size, cy, cx - direction * size, cy - size, cx - direction * size, cy + size);
    }

    // 2. Touches Blanches
    this._syncAnim();
    const keyDepth = ry(FXKeyDepth);
    const labelScale = this._instrumentScale();
    const chordTones = this.engine.chordToneLabels;
    const whiteChordLabels = [];
    const chordRootPC = this.engine.currentChord?.root.pc;
    for (let k of this.whiteKeys) {
      const isPressed = this.engine.activeNotes.has(k.midi);
      const inScale = scalePCs.has(k.pc);
      if (this._isHiddenByEye(k.pc, k.midi, scalePCs)) {
        fill(AppCanvasBg);
        stroke('#475569');
        strokeWeight(1);
        rect(k.x, k.y, k.w, k.h, 0, 0, radius, radius);
        continue;
      }
      const isRoot = k.pc === rootPC;
      const a = this._animOf(k.midi);
      const d = keyDepth * a.p;

      const baseBg = inScale ? PNWhiteScaleBg : PNWhiteOutBg;
      const pressedBg = a.p > 0 ? lerpColor(color(baseBg), color(PNWhitePressedBg), Math.min(1, a.p * 1.5)) : baseBg;
      fill(pressedBg);

      // Espace laissé par la touche qui s'enfonce
      if (d > 0) {
        noStroke();
        fill(FXGapInk);
        rect(k.x, k.y + k.h - keyDepth, k.w, keyDepth, 0, 0, radius, radius);
        fill(pressedBg);
      }

      stroke('#475569');
      strokeWeight(1);
      rect(k.x, k.y, k.w, k.h - d, 0, 0, radius, radius);

      if (a.p > 0) {
        const kh = k.h - d;
        noStroke();
        fill(a.flash > 0.01 ? lerpColor(color(PNWhitePressedBg), color(FXFlashInk), a.flash) : PNWhitePressedBg);
        rect(k.x + 1, k.y + 1, k.w - 2, kh - 2, 0, 0, radius, radius);
        fill(FXKeyShadeInk);
        rect(k.x + 1, k.y + 1, k.w - 2, Math.max(1, kh * 0.03 * a.p));
        fill(FXKeyTriangleInk);
        triangle(k.x + 1, k.y + 1, k.x + 1, k.y + kh - 1, k.x + 1 + k.w * FXKeyTriangleW, k.y + kh - 1);
      }

      // Pastille tonique ou degré
      const showDegree = this.engine.degreeMode && !(this._sequenceOnly() && !isPressed) && (inScale || isPressed);
      if (showDegree) {
        const dia = Math.min(rf(PNDegreeDot) * labelScale, k.w * 0.8);
        // Même base (bas du cercle) que la petite pastille, le disque grandit vers le haut
        this._drawDegreeDot(k.x + k.w / 2, k.y + k.h - ry(4.8) * labelScale - d * 0.5 + rf(1.0) * labelScale / 2 - dia / 2,
          dia, k.pc, isRoot, inScale);
      } else if (this.engine.dotMode === 'dot' && inScale && !(this._sequenceOnly() && !isPressed)) {
        noStroke();
        fill(isRoot ? PNRootDotInk : PNScaleDotInk);
        circle(k.x + k.w / 2, k.y + k.h - ry(4.8) * labelScale - d * 0.5, rf(1.0) * labelScale);
      }

      // Étiquette de la note
      noStroke();
      fill(isPressed ? AppTextPrimary : '#0f172a');
      textSize(rf(PNWhiteLabelFont) * labelScale);
      textStyle(BOLD);
      textAlign(CENTER, CENTER);
      if (this.engine.showNotes && (!this._sequenceOnly() || isPressed)) {
        const label = formatMusicNotation(this.engine.spellNote(k.midi, { includeOctave: k.pc === 0 && this.engine.activeNotes.size === 0 }));
        if (this.maximized) fitTextToWidth(label, k.w - 2);
        text(label, k.x + k.w / 2, k.y + k.h - ry(2.4) * labelScale - d * 0.5);
      }
      const whiteTone = chordTones.get(k.pc);
      if (whiteTone && isPressed) whiteChordLabels.push({ text: whiteTone, x: k.x + k.w / 2, y: k.y + ry(1.2) * labelScale, size: rf(PNWhiteLabelFont) * labelScale * 1.2, isRoot: k.pc === chordRootPC });
      this._shadeIfInactive(k, radius);
    }

    // 3. Touches Noires
    for (let k of this.blackKeys) {
      const isPressed = this.engine.activeNotes.has(k.midi);
      const inScale = scalePCs.has(k.pc);
      if (this._isHiddenByEye(k.pc, k.midi, scalePCs)) {
        fill(AppCanvasBg);
        stroke('#020617');
        strokeWeight(1);
        rect(k.x, k.y, k.w, k.h, 0, 0, radius * 0.8, radius * 0.8);
        continue;
      }
      const isRoot = k.pc === rootPC;
      const a = this._animOf(k.midi);
      const d = keyDepth * FXBlackDepthRatio * a.p;

      const baseBg = inScale ? PNBlackScaleBg : PNBlackOutBg;
      if (d > 0) {
        noStroke();
        fill(FXBlackGapInk);
        rect(k.x - FXBlackGapSpread, k.y + k.h - d - radius, k.w + FXBlackGapSpread * 2, d + radius, 0, 0, radius * 0.8, radius * 0.8);
      }
      fill(a.p > 0 ? lerpColor(color(baseBg), color(PNBlackPressedBg), Math.min(1, a.p * 1.5)) : baseBg);

      stroke('#020617');
      strokeWeight(1);
      rect(k.x, k.y, k.w, k.h - d, 0, 0, radius * 0.8, radius * 0.8);

      // Reflet : rectangle plein, qui bascule vers le bas (bleu clair) quand la touche s'enfonce
      const kh = k.h - d;
      const sheenInk = a.p > 0 ? FXBlackSheenPressedInk : FXBlackSheenInk;
      noStroke();
      fill(a.flash > 0.01 ? lerpColor(color(sheenInk), color(FXFlashInk), a.flash) : sheenInk);
      rect(k.x + k.w * 0.15, k.y + kh * (0.04 + 0.28 * a.p), k.w * 0.7, kh * (0.5 - 0.02 * a.p), radius * 0.4);
      const showDegree = this.engine.degreeMode && !(this._sequenceOnly() && !isPressed) && (inScale || isPressed);
      if (showDegree) {
        const dia = Math.min(rf(PNDegreeDot) * labelScale, k.w * 0.85);
        this._drawDegreeDot(k.x + k.w / 2, k.y + k.h - ry(4.4) * labelScale - d * 0.5 + rf(0.85) * labelScale / 2 - dia / 2,
          dia, k.pc, isRoot, inScale);
      } else if (this.engine.dotMode === 'dot' && inScale && !(this._sequenceOnly() && !isPressed)) {
        noStroke();
        fill(isRoot ? PNRootDotInk : AppAccentCyan);
        circle(k.x + k.w / 2, k.y + k.h - ry(4.4) * labelScale - d * 0.5, rf(0.85) * labelScale);
      }

      noStroke();
      fill(isPressed ? AppTextPrimary : AppTextSecondary);
      textSize(rf(PNBlackLabelFont) * labelScale);
      textStyle(BOLD);
      textAlign(CENTER, CENTER);
      const label = formatMusicNotation(this.engine.spellNote(k.midi));
      if (k.partial || this.maximized) fitTextToWidth(label, k.w - 2);
      if (this.engine.showNotes && (!this._sequenceOnly() || isPressed)) text(label, k.x + k.w / 2, k.y + k.h - ry(isPressed ? FXBlackLabelPressedY : FXBlackLabelRestY) * labelScale - d * 0.5);
      const blackTone = chordTones.get(k.pc);
      if (blackTone && isPressed) this._drawChordLabel(blackTone, k.x + k.w / 2, k.y + ry(1.2) * labelScale, rf(PNBlackLabelFont) * labelScale * 1.2, CENTER, k.pc === chordRootPC);
      this._shadeIfInactive(k, radius * 0.8);
    }

    // Libellés des touches blanches dessinés en dernier, une ligne plus bas que ceux des touches noires
    for (const l of whiteChordLabels) this._drawChordLabel(l.text, l.x, l.y + l.size * 1.5, l.size, CENTER, l.isRoot);

    if (this._pianoZoneHovered) {
      const zoneH = this.height * PNZoneSelectFraction;
      noFill();
      stroke(AppAccentCyan);
      strokeWeight(2);
      rect(this.x + 1, this.y + 1, this.width - 2, zoneH - 2);
      const hint = this._pendingMidi === null ? 'Zone active : 2 touches' : 'Zone active : 2e touche';
      textSize(rf(PNZoneHintFont));
      textStyle(BOLD);
      const hintW = Math.min(this.width - 4, textWidth(hint) + 12);
      const hintH = Math.min(zoneH - 4, textSize() * 1.6);
      const hintX = this.x + (this.width - hintW) / 2;
      noStroke();
      fill(DGTileMinorBg);
      rect(hintX, this.y + 2, hintW, hintH);
      fill(AppTextPrimary);
      textAlign(CENTER, CENTER);
      fitTextToWidth(hint, hintW - 8);
      text(hint, hintX + hintW / 2, this.y + 2 + hintH / 2);
    }

    if (this._pendingMidi !== null) {
      const pendingKey = this.whiteKeys.find(k => k.midi === this._pendingMidi)
        || this.blackKeys.find(k => k.midi === this._pendingMidi);
      if (pendingKey) {
        noStroke();
        fill(AppAccentOrange);
        circle(pendingKey.x + pendingKey.w / 2, this.y + Math.min(this.height / 6, ry(2)),
          Math.min(pendingKey.w * 0.5, rf(1.0)));
      }
    }

    pop();
  }
}
