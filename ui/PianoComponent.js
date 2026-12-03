class PianoComponent {
  constructor(engine, {
    x = rx(PNX),
    y = ry(PNY),
    width = rx(PNW),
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
    this.onSustainPedal = null;
    this.sustainPedals = new WeakMap();

    this.mode = 'piano';
    this.lockViewMode = false;
    this.guitarOpenMidi = GTOpenMidi;
    this.guitarFrets = GTFrets;
    this.guitarZoneSize = GTZoneSize;
    this.guitarZoneStart = 0;
    this.guitarActiveLo = 0;
    this.guitarActiveHi = GTFrets;
    this._pendingFret = null;
    this.pianoActiveLo = null;
    this.pianoActiveHi = null;
    this._pendingMidi = null;
    this._draggingZone = false;
    this._lastActiveSig = '';

    this.whiteKeys = [];
    this.blackKeys = [];
    this._buildKeys();
    this._initWebMIDI();
    window.addEventListener('blur', () => {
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

  _guitarGeom() {
    const sliderH = ry(GTSliderH);
    const stripH = ry(GTStripH);
    const gap = ry(GTGap);
    const nh = this.height - sliderH - stripH - gap;
    return {
      nx: this.x, ny: this.y, nw: this.width, nh,
      cellW: this.width / this.guitarZoneSize,
      rowH: nh / this.guitarOpenMidi.length,
      fy: this.y + nh, fh: stripH,
      sx: this.x, sy: this.y + nh + stripH + gap, sw: this.width, sh: sliderH,
      trackCellW: this.width / (this.guitarFrets + 1)
    };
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
      this._pickFretBound(this.guitarZoneStart + Math.floor((mx - g.nx) / g.cellW));
    } else {
      const key = this._getKeyAt(mx, my);
      if (!key) return false;
      this._pickPianoBound(key.midi);
    }
    if (typeof redraw === 'function') redraw();
    return true;
  }

  _pickPianoBound(midi) {
    if (this._pendingMidi === null) {
      this._pendingMidi = midi;
    } else if (this._pendingMidi === midi) {
      this.pianoActiveLo = null;
      this.pianoActiveHi = null;
      this._pendingMidi = null;
    } else {
      this.pianoActiveLo = Math.min(this._pendingMidi, midi);
      this.pianoActiveHi = Math.max(this._pendingMidi, midi);
      this._pendingMidi = null;
    }
  }

  // Voicing d'un accord adapté à la zone visible : renvoie la liste des notes MIDI à jouer
  voiceChord(chord) {
    const pcs = chord.notes.map(n => n.pc);
    return this.mode === 'guitar' ? this._voiceGuitar(pcs) : this._voicePiano(pcs);
  }

  _voiceGuitar(pcs) {
    const set = new Set(pcs);
    const lo = Math.max(this.guitarZoneStart, this.guitarActiveLo);
    const hi = Math.min(this.guitarZoneStart + this.guitarZoneSize - 1, this.guitarActiveHi);
    const out = new Set();
    for (const open of this.guitarOpenMidi) {
      for (let fret = lo; fret <= hi; fret++) {
        if (set.has((open + fret) % 12)) out.add(open + fret);
      }
    }
    return [...out].sort((a, b) => a - b);
  }

  // Main gauche : octave sur la fondamentale ; main droite : accord dont le renversement épouse la zone
  _voicePiano(pcs) {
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
    return rightHand(lo) || [];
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
  _handleFretStripClick(mx) {
    const g = this._guitarGeom();
    this._pickFretBound(this.guitarZoneStart + Math.floor((mx - g.nx) / g.cellW));
  }

  _pickFretBound(fret) {
    if (this._pendingFret === null) {
      this._pendingFret = fret;
    } else if (this._pendingFret === fret) {
      this.guitarActiveLo = 0;
      this.guitarActiveHi = this.guitarFrets;
      this._pendingFret = null;
    } else {
      this.guitarActiveLo = Math.min(this._pendingFret, fret);
      this.guitarActiveHi = Math.max(this._pendingFret, fret);
      this._pendingFret = null;
    }
  }

  getFretboardState() {
    return {
      mode: this.mode,
      zoneStart: this.guitarZoneStart,
      lo: this.guitarActiveLo,
      hi: this.guitarActiveHi
    };
  }

  applyFretboardState(state) {
    if (!state) return;
    if (!this.lockViewMode) this.mode = state.mode;
    this.guitarZoneStart = state.zoneStart;
    this.guitarActiveLo = state.lo;
    this.guitarActiveHi = state.hi;
    this._pendingFret = null;
    this._lastActiveSig = '';
  }

  _maxZoneStart() {
    return this.guitarFrets + 1 - this.guitarZoneSize;
  }

  _setZoneFromX(mx) {
    const g = this._guitarGeom();
    const start = Math.round((mx - g.sx) / g.trackCellW - this.guitarZoneSize / 2);
    this.guitarZoneStart = Math.max(0, Math.min(this._maxZoneStart(), start));
  }

  _guitarCellAt(mx, my) {
    const g = this._guitarGeom();
    if (mx < g.nx || mx >= g.nx + g.nw || my < g.ny || my >= g.ny + g.nh) return null;
    const col = Math.floor((mx - g.nx) / g.cellW);
    const row = Math.floor((my - g.ny) / g.rowH);
    const fret = this.guitarZoneStart + col;
    if (!this._isFretActive(fret)) return null;
    return { midi: this.guitarOpenMidi[row] + fret, row, fret };
  }

  // Recentre la zone quand les notes jouées (MIDI/clavier) sortent de la fenêtre visible
  _autoFollowNotes() {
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
    this._setPianoStart(start);
    this._buildKeys();
    if (typeof redraw === 'function') redraw();
  }

  _buildKeys() {
    this.whiteKeys = [];
    this.blackKeys = [];
    const totalSemitones = this._displayKeyCount();
    this._setPianoStart(this.startMidi);
    const isBlack = [false, true, false, true, false, false, true, false, true, false, true, false];

    let whiteCount = 0;
    for (let i = 0; i < totalSemitones; i++) {
      if (!isBlack[(this.startMidi + i) % 12]) whiteCount++;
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

  _initWebMIDI() {
    if (typeof navigator === 'undefined' || !navigator.requestMIDIAccess) {
      this.midiStatus = 'MIDI : Non supporté';
      return;
    }

    navigator.requestMIDIAccess()
      .then((access) => {
        const inputs = Array.from(access.inputs.values());
        this.midiStatus = inputs.length > 0 ? `MIDI : ${inputs[0].name}` : 'MIDI : Aucun clavier détecté';
        inputs.forEach(input => { input.onmidimessage = (msg) => this._handleMIDIMessage(msg, input); });

        access.onstatechange = (event) => {
          if (event.port.type === 'input' && event.port.state === 'disconnected') {
            this.sustainPedals.delete(event.port);
          }
          const updatedInputs = Array.from(access.inputs.values());
          this.midiStatus = updatedInputs.length > 0 ? `MIDI : ${updatedInputs[0].name}` : 'MIDI : Déconnecté';
          updatedInputs.forEach(input => { input.onmidimessage = (msg) => this._handleMIDIMessage(msg, input); });
          if (typeof redraw === 'function') redraw();
        };
        if (typeof redraw === 'function') redraw();
      })
      .catch(() => {
        this.midiStatus = 'MIDI : Accès refusé';
      });
  }

  _handleMIDIMessage(message, input) {
    const [status, midi, velocity] = message.data;
    const command = status & 0xf0;

    if (command === 144 && velocity > 0) {
      this.velocities.set(midi, velocity);
      this.engine.noteOn(midi);
      if (this.mode === 'piano') this._followMidiNotes(midi);
    } else if (command === 128 || (command === 144 && velocity === 0)) {
      this.velocities.delete(midi);
      this.engine.noteOff(midi);
    } else if (command === 176 && midi === 64) {
      let channels = this.sustainPedals.get(input);
      if (!channels) {
        channels = new Set();
        this.sustainPedals.set(input, channels);
      }
      const channel = status & 0x0f;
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
    let clearW = rx(PNClearBtnW);
    let octW = rx(PNOctBoxW);
    let swW = octW;
    if (appIsCompact()) {
      holdW = Math.max(holdW, PNCompactHoldW);
      clearW = Math.max(clearW, PNCompactClearW);
      octW = Math.max(octW, PNCompactOctW);
      swW = Math.max(swW, PNCompactSwitchW);
      const factor = Math.min(1, (this.width - gap * 3) / (holdW + clearW + octW + swW));
      holdW *= factor;
      clearW *= factor;
      octW *= factor;
      swW *= factor;
    }
    const holdX = this.x + this.width - holdW;
    const clearX = holdX - gap - clearW;
    const octX = clearX - gap - octW;
    const swX = octX - gap - swW;
    return { holdW, holdX, clearW, clearX, octW, octX, swW, swX };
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
    if (button === 2) { this._rightHeld = true; return this._handleRightClick(mx, my); }
    this._rightHeld = false;
    const btnH = ry(PNHoldBtnH);
    const btnY = this.y - btnH - ry(0.8);
    const { holdW, holdX, clearW, clearX, octW, octX, swW, swX } = this._controlLayout();

    if (mx >= clearX && mx <= clearX + clearW && my >= btnY && my <= btnY + btnH) {
      this.engine.clearNotes();
      return true;
    }

    if (mx >= swX && mx <= swX + swW && my >= btnY && my <= btnY + btnH) {
      if (mx >= swX + swW - this._switchLockWidth(swW)) {
        this.lockViewMode = !this.lockViewMode;
      } else {
        this.mode = this.mode === 'piano' ? 'guitar' : 'piano';
        this._lastActiveSig = '';
      }
      if (typeof redraw === 'function') redraw();
      return true;
    }

    if (this.mode === 'guitar') {
      const g = this._guitarGeom();
      if (mx >= g.nx && mx < g.nx + g.nw && my >= g.fy && my < g.fy + g.fh) {
        this._handleFretStripClick(mx);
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
          this._setPianoStart(this.startMidi + direction * 12);
          this._buildKeys();
          if (typeof redraw === 'function') redraw();
          return true;
        }
      }
    }

    // Mini-sélecteur nombre d'octaves (- Oct +)
    if (this.mode === 'piano' && mx >= octX && mx <= octX + octW && my >= btnY && my <= btnY + btnH) {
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
    if (this._holdActive() || this._rightHeld) return;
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
    for (let k of this.blackKeys) {
      if (mx >= k.x && mx <= k.x + k.w && my >= k.y && my <= k.y + k.h) return k;
    }
    for (let k of this.whiteKeys) {
      if (mx >= k.x && mx <= k.x + k.w && my >= k.y && my <= k.y + k.h) return k;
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
  // Animation d'une note : enfoncement (p), flash, onde de choc (ring, 0..1 ou -1 si terminée)
  _syncAnim() {
    const now = performance.now();
    if (!this._anim) this._anim = new Map();
    for (const midi of this.engine.activeNotes.keys()) {
      const a = this._anim.get(midi);
      if (!a) this._anim.set(midi, { on: true, t: now, p0: 0 });
      else if (!a.on) { a.on = true; a.t = now; a.p0 = a.p ?? 0; }
    }
    let busy = false;
    for (const [midi, a] of this._anim) {
      const age = now - a.t;
      const active = this.engine.activeNotes.has(midi);
      if (a.on && !active) { a.on = false; a.t = now; a.p0 = a.p ?? 1; continue; }
      if (a.on) {
        a.p = a.p0 + (1 - a.p0) * Math.min(1, age / FXPressMs);
        a.flash = Math.max(0, 1 - age / FXFlashMs);
        a.ring = age < FXRingMs ? age / FXRingMs : -1;
        busy = busy || age < Math.max(FXPressMs, FXFlashMs, FXRingMs);
      } else {
        a.p = a.p0 * Math.max(0, 1 - age / FXReleaseMs);
        a.flash = 0;
        a.ring = -1;
        if (a.p <= 0) this._anim.delete(midi);
        else busy = true;
      }
    }
    if (busy && !this._animFrame && typeof requestAnimationFrame === 'function' && typeof redraw === 'function') {
      this._animFrame = requestAnimationFrame(() => { this._animFrame = null; redraw(); });
    }
  }

  _animOf(midi) {
    return this._anim?.get(midi) ?? { p: 0, flash: 0, ring: -1 };
  }

  _gradientRect(x, y, w, h, x0, y0, x1, y1, stops) {
    const ctx = drawingContext;
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    for (const [pos, col] of stops) g.addColorStop(pos, col);
    ctx.save();
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  }

  _withDotShadow(draw, strength = 1) {
    const ctx = drawingContext;
    ctx.save();
    ctx.shadowColor = FXDotShadowInk;
    ctx.shadowBlur = FXDotShadowBlur * strength;
    ctx.shadowOffsetY = FXDotShadowOffset * strength;
    draw();
    ctx.restore();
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

    const dia = Math.min(g.rowH * GTNoteDiaRowPct, g.cellW * GTNoteDiaColPct);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < this.guitarZoneSize; c++) {
        const fret = this.guitarZoneStart + c;
        const midi = this.guitarOpenMidi[r] + fret;
        const cx = g.nx + (c + 0.5) * g.cellW;
        const cy = g.ny + (r + 0.5) * g.rowH;
        const active = this._isFretActive(fret);
        const pressed = active && this.engine.activeNotes.has(midi);
        const pc = midi % 12;
        const inScale = scalePCs.has(pc);
        const isRoot = pc === rootPC;
        const label = formatMusicNotation(this.engine.spellNote(midi));
        if (this._sequenceOnly() && !pressed) continue;

        if (pressed) {
          const a = this._animOf(midi);
          const d = dia * (1 + FXPopScale * a.flash);
          if (a.ring >= 0) {
            noFill();
            stroke(96, 165, 250, 200 * (1 - a.ring));
            strokeWeight(2);
            circle(cx, cy, dia * (1 + 1.1 * a.ring));
          }
          noStroke();
          fill(lerpColor(color(AppAccentBlue), color(219, 234, 254), a.flash * 0.8));
          this._withDotShadow(() => circle(cx, cy, d), 1.4);
          fill(GTPressedInk);
          textStyle(BOLD);
        } else if (inScale) {
          fill(GTNoteBg);
          stroke(isRoot ? PNRootDotInk : PNScaleDotInk);
          strokeWeight(GTRingWeight);
          this._withDotShadow(() => circle(cx, cy, dia), 0.6);
          noStroke();
          fill(GTNoteInk);
          textStyle(BOLD);
        } else if (fret === 0) {
          fill(GTNoteBg);
          stroke(GTOutlineInk);
          strokeWeight(1);
          circle(cx, cy, dia);
          noStroke();
          fill(GTNoteDimInk);
          textStyle(NORMAL);
        } else {
          noStroke();
          fill(GTNoteDimInk);
          textStyle(NORMAL);
        }
        textSize(rf(GTNoteFont));
        textAlign(CENTER, CENTER);
        text(label, cx, cy);
      }
    }

    // Frettes désactivées : assombries
    noStroke();
    fill(0, 0, 0, GTDisabledAlpha);
    for (let c = 0; c < this.guitarZoneSize; c++) {
      if (!this._isFretActive(this.guitarZoneStart + c)) rect(g.nx + c * g.cellW, g.ny, g.cellW, g.nh);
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

    const { holdW: btnW, holdX: btnX, clearW, clearX, octW, octX, swW, swX } = this._controlLayout();
    const btnH = ry(PNHoldBtnH);
    const btnY = this.y - btnH - ry(0.8);
    const radius = ry(0.7);

    // 1. Statut MIDI / clavier PC sous l'instrument
    fill(AppTextMuted);
    textSize(rf(PNStatusFont));
    textStyle(NORMAL);
    textAlign(LEFT, CENTER);
    text(`${this.midiStatus}  |  Clavier PC : Q-M / Z-P (Octave ${this.baseKeyboardOctave}, W/X : +/-)`, this.x, this.y + this.height + ry(1.4));

    fill(this._holdActive() ? AppAccentOrange : DGTileMinorBg);
    stroke(this._holdActive() ? '#fdba74' : DGTileBorder);
    strokeWeight(1);
    rect(btnX, btnY, btnW, btnH, radius);
    noStroke();
    fill(AppTextPrimary);
    textSize(rf(PNHoldFont));
    textStyle(BOLD);
    textAlign(CENTER, CENTER);
    const holdLabel = `Maintien (Hold) : ${this._holdActive() ? 'ON' : 'OFF'}`;
    if (appIsCompact()) textSize(Math.min(textSize(), textSize() * Math.max(0, btnW - 4) / textWidth(holdLabel)));
    text(holdLabel, btnX + btnW / 2, btnY + btnH / 2);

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

    if (this.mode === 'piano') {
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
    const octLabel = this._displayKeyCount() === PNMaxKeys ? `${PNMaxKeys} notes` : `${this._displayOctaves()} Oct`;
    if (appIsCompact()) textSize(Math.min(textSize(), textSize() * octW * 0.6 / textWidth(octLabel)));
    text(octLabel, octX + octW / 2, btnY + btnH / 2);
    }

    const scalePCs = new Set(this.engine.currentScale.notes.map(n => n.pc));
    const rootPC = this.engine.currentScale.root.pc;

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
    for (let k of this.whiteKeys) {
      const isPressed = this.engine.activeNotes.has(k.midi);
      const inScale = scalePCs.has(k.pc);
      const isRoot = k.pc === rootPC;
      const a = this._animOf(k.midi);
      const d = keyDepth * a.p;

      const baseBg = inScale ? PNWhiteScaleBg : PNWhiteOutBg;
      fill(a.p > 0 ? lerpColor(color(baseBg), color(PNWhitePressedBg), Math.min(1, a.p * 1.5)) : baseBg);

      // Espace laissé par la touche qui s'enfonce
      if (d > 0) {
        noStroke();
        fill(15, 23, 42, 120 * a.p);
        rect(k.x, k.y + k.h - keyDepth, k.w, keyDepth, 0, 0, radius, radius);
        fill(lerpColor(color(baseBg), color(PNWhitePressedBg), Math.min(1, a.p * 1.5)));
      }

      stroke('#475569');
      strokeWeight(1);
      rect(k.x, k.y, k.w, k.h - d, 0, 0, radius, radius);

      if (a.p > 0) {
        const kh = k.h - d;
        const s = FXKeyShadeAlpha * a.p;
        this._gradientRect(k.x, k.y, k.w, kh * 0.45, 0, k.y, 0, k.y + kh * 0.45,
          [[0, `rgba(15,23,100,${s})`], [1, 'rgba(15,23,100,0)']]);
        this._gradientRect(k.x, k.y, k.w * 0.2, kh, k.x, 0, k.x + k.w * 0.2, 0,
          [[0, `rgba(15,23,100,${s * 0.7})`], [1, 'rgba(15,23,100,0)']]);
        this._gradientRect(k.x + k.w * 0.8, k.y, k.w * 0.2, kh, k.x + k.w, 0, k.x + k.w * 0.8, 0,
          [[0, `rgba(15,23,100,${s * 0.7})`], [1, 'rgba(15,23,100,0)']]);
        if (a.flash > 0) {
          noStroke();
          fill(255, 255, 255, FXFlashAlpha * a.flash);
          rect(k.x, k.y, k.w, kh, 0, 0, radius, radius);
        }
      }

      // Pastille tonique ou degré
      if (inScale && !(this._sequenceOnly() && !isPressed)) {
        noStroke();
        fill(isRoot ? PNRootDotInk : PNScaleDotInk);
        circle(k.x + k.w / 2, k.y + k.h - ry(4.8) - d * 0.5, rf(1.0));
      }

      // Étiquette de la note
      noStroke();
      fill(isPressed ? AppTextPrimary : '#0f172a');
      textSize(rf(PNWhiteLabelFont));
      textStyle(BOLD);
      textAlign(CENTER, CENTER);
      if (!this._sequenceOnly() || isPressed) text(formatMusicNotation(this.engine.spellNote(k.midi, { includeOctave: k.pc === 0 })), k.x + k.w / 2, k.y + k.h - ry(2.4) - d * 0.5);
      this._shadeIfInactive(k, radius);
    }

    // 3. Touches Noires
    for (let k of this.blackKeys) {
      const isPressed = this.engine.activeNotes.has(k.midi);
      const inScale = scalePCs.has(k.pc);
      const isRoot = k.pc === rootPC;
      const a = this._animOf(k.midi);
      const d = keyDepth * FXBlackDepthRatio * a.p;

      const baseBg = inScale ? PNBlackScaleBg : PNBlackOutBg;
      fill(a.p > 0 ? lerpColor(color(baseBg), color(PNBlackPressedBg), Math.min(1, a.p * 1.5)) : baseBg);

      stroke('#020617');
      strokeWeight(1);
      rect(k.x, k.y, k.w, k.h - d, 0, 0, radius * 0.8, radius * 0.8);

      // Reflet : bande claire en haut, qui glisse vers le bas quand la touche s'enfonce
      const kh = k.h - d;
      const sheen = FXBlackSheenAlpha * (1 - 0.6 * a.p);
      const sy = k.y + kh * 0.35 * a.p;
      this._gradientRect(k.x + 1, sy, k.w - 2, kh * 0.4, 0, sy, 0, sy + kh * 0.4,
        [[0, `rgba(255,255,255,${sheen})`], [1, 'rgba(255,255,255,0)']]);
      this._gradientRect(k.x + k.w * 0.12, k.y + 1, k.w * 0.16, kh * 0.85, k.x + k.w * 0.12, 0, k.x + k.w * 0.28, 0,
        [[0, 'rgba(255,255,255,0)'], [0.5, `rgba(255,255,255,${sheen * 0.7})`], [1, 'rgba(255,255,255,0)']]);
      if (a.flash > 0) {
        noStroke();
        fill(147, 197, 253, FXFlashAlpha * a.flash);
        rect(k.x, k.y, k.w, kh, 0, 0, radius * 0.8, radius * 0.8);
      }

      if (inScale && !(this._sequenceOnly() && !isPressed)) {
        noStroke();
        fill(isRoot ? PNRootDotInk : AppAccentCyan);
        circle(k.x + k.w / 2, k.y + k.h - ry(4.4) - d * 0.5, rf(0.85));
      }

      noStroke();
      fill(isPressed ? AppTextPrimary : AppTextSecondary);
      textSize(rf(PNBlackLabelFont));
      textStyle(BOLD);
      textAlign(CENTER, CENTER);
      const label = formatMusicNotation(this.engine.spellNote(k.midi));
      if (k.partial) fitTextToWidth(label, k.w - 2);
      if (!this._sequenceOnly() || isPressed) text(label, k.x + k.w / 2, k.y + k.h - ry(2.1) - d * 0.5);
      this._shadeIfInactive(k, radius * 0.8);
    }

    pop();
  }
}
