class PianoComponent {
  /**
   * @param {MusicEngine} engine - La source de vérité musicale
   * @param {object} config - { x, y, width, height, startMidi, octaves }
   */
  constructor(engine, { x = 25, y = 255, width = 870, height = 195, startMidi = 48, octaves = 3 } = {}) {
    this.engine = engine;
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.startMidi = startMidi; // 48 = Do3 (C3)
    this.octaves = octaves;

    this.keys = [];
    this.holdMode = false;          // Mode maintien pour composer des accords à la souris
    this.mouseDraggedMidi = null;   // Touche actuellement enfoncée par la souris
    this.velocities = new Map();    // Stocke la vélocité (1-127) des notes actives
    this.keyboardOctaveOffset = 0;  // Décalage d'octave du clavier PC
    this.midiStatus = "MIDI : Recherche...";
    this.midiInputs = [];

    this._buildKeys();
    this._initWebMIDI();
  }

  // =========================================================================
  // CONSTRUCTION GÉOMÉTRIQUE DES TOUCHES
  // =========================================================================

  _buildKeys() {
    this.keys = [];
    const totalSemis = this.octaves * 12;
    const isBlack = (pc) => Array.of(1, 3, 6, 8, 10).includes(pc);

    let whiteCount = 0;
    for (let i = 0; i < totalSemis; i++) {
      if (!isBlack((this.startMidi + i) % 12)) whiteCount++;
    }

    const whiteW = this.width / whiteCount;
    const whiteH = this.height;
    const blackW = whiteW * 0.62;
    const blackH = this.height * 0.60;

    // 1. Touches blanches
    let whiteIdx = 0;
    for (let i = 0; i < totalSemis; i++) {
      const midi = this.startMidi + i;
      const pc = midi % 12;
      if (!isBlack(pc)) {
        this.keys.push({
          midi,
          pc,
          isBlack: false,
          x: this.x + whiteIdx * whiteW,
          y: this.y,
          w: whiteW,
          h: whiteH
        });
        whiteIdx++;
      }
    }

    // 2. Touches noires (par-dessus)
    whiteIdx = 0;
    for (let i = 0; i < totalSemis; i++) {
      const midi = this.startMidi + i;
      const pc = midi % 12;
      if (!isBlack(pc)) {
        whiteIdx++;
      } else {
        this.keys.push({
          midi,
          pc,
          isBlack: true,
          x: this.x + whiteIdx * whiteW - blackW / 2,
          y: this.y,
          w: blackW,
          h: blackH
        });
      }
    }
  }

  // =========================================================================
  // SUPPORT MATÉRIEL WEB MIDI API (Clavier maître USB)
  // =========================================================================

  _initWebMIDI() {
    if (!navigator.requestMIDIAccess) {
      this.midiStatus = "MIDI : Non supporté par ce navigateur";
      return;
    }

    navigator.requestMIDIAccess().then(
      (midiAccess) => {
        const updateDevices = () => {
          this.midiInputs = Array.from(midiAccess.inputs.values());
          if (this.midiInputs.length > 0) {
            this.midiStatus = `MIDI : ${this.midiInputs.at(0).name}`;
          } else {
            this.midiStatus = "MIDI : Aucun clavier branché (Clavier PC actif)";
          }

          for (let input of this.midiInputs) {
            input.onmidimessage = (msg) => this._handleMIDIMessage(msg);
          }
          if (typeof redraw === 'function') redraw();
        };

        updateDevices();
        midiAccess.onstatechange = updateDevices;
      },
      () => {
        this.midiStatus = "MIDI : Accès refusé";
      }
    );
  }

  _handleMIDIMessage(message) {
    const status = message.data.at(0) & 0xf0;
    const midi = message.data.at(1);
    const velocity = message.data.at(2);

    if (status === 144 && velocity > 0) {
      this.velocities.set(midi, velocity);
      this.engine.noteOn(midi);
    } else if (status === 128 || (status === 144 && velocity === 0)) {
      this.velocities.delete(midi);
      this.engine.noteOff(midi);
    }
  }

  // =========================================================================
  // INTERACTION CLAVIER D'ORDINATEUR (AZERTY)
  // =========================================================================

  _keyToMidi(keyChar) {
    const map = {
      'q': 60, 'z': 61, 's': 62, 'e': 63, 'd': 64, 'f': 65, 't': 66,
      'g': 67, 'y': 68, 'h': 69, 'u': 70, 'j': 71, 'k': 72, 'o': 73,
      'l': 74, 'p': 75, 'm': 76
    };
    const base = map[keyChar.toLowerCase()];
    return base !== undefined ? base + this.keyboardOctaveOffset * 12 : null;
  }

  handleKeyPressed(keyChar) {
    const k = keyChar.toLowerCase();
    if (k === 'w') {
      this.keyboardOctaveOffset = Math.max(-2, this.keyboardOctaveOffset - 1);
      return true;
    }
    if (k === 'x') {
      this.keyboardOctaveOffset = Math.min(2, this.keyboardOctaveOffset + 1);
      return true;
    }

    const midi = this._keyToMidi(k);
    if (midi !== null && !this.engine.activeNotes.has(midi)) {
      this.velocities.set(midi, 100);
      this.engine.noteOn(midi);
      return true;
    }
    return false;
  }

  handleKeyReleased(keyChar) {
    const midi = this._keyToMidi(keyChar);
    if (midi !== null && !this.holdMode) {
      this.velocities.delete(midi);
      this.engine.noteOff(midi);
      return true;
    }
    return false;
  }

  // =========================================================================
  // INTERACTION SOURIS (Clic, Glissando & Mode Maintien)
  // =========================================================================

  _getKeyAt(mx, my) {
    const blackKeys = this.keys.filter(k => k.isBlack);
    const whiteKeys = this.keys.filter(k => !k.isBlack);

    for (let k of blackKeys.concat(whiteKeys)) {
      if (mx >= k.x && mx <= k.x + k.w && my >= k.y && my <= k.y + k.h) {
        return k;
      }
    }
    return null;
  }

  handleMousePressed(mx, my) {
    if (mx >= this.x + this.width - 155 && mx <= this.x + this.width && my >= this.y - 32 && my <= this.y - 6) {
      this.holdMode = !this.holdMode;
      if (!this.holdMode) {
        this.velocities.clear();
        this.engine.clearNotes();
      }
      return true;
    }

    const hit = this._getKeyAt(mx, my);
    if (!hit) return false;

    if (this.holdMode) {
      if (this.engine.activeNotes.has(hit.midi)) {
        this.velocities.delete(hit.midi);
        this.engine.noteOff(hit.midi);
      } else {
        this.velocities.set(hit.midi, 100);
        this.engine.noteOn(hit.midi);
      }
    } else {
      this.mouseDraggedMidi = hit.midi;
      this.velocities.set(hit.midi, 100);
      this.engine.noteOn(hit.midi);
    }
    return true;
  }

  handleMouseDragged(mx, my) {
    if (this.holdMode || this.mouseDraggedMidi === null) return false;

    const hit = this._getKeyAt(mx, my);
    if (hit && hit.midi !== this.mouseDraggedMidi) {
      this.velocities.delete(this.mouseDraggedMidi);
      this.engine.noteOff(this.mouseDraggedMidi);

      this.mouseDraggedMidi = hit.midi;
      this.velocities.set(hit.midi, 100);
      this.engine.noteOn(hit.midi);
      return true;
    }
    return false;
  }

  handleMouseReleased() {
    if (!this.holdMode && this.mouseDraggedMidi !== null) {
      this.velocities.delete(this.mouseDraggedMidi);
      this.engine.noteOff(this.mouseDraggedMidi);
      this.mouseDraggedMidi = null;
      return true;
    }
    return false;
  }

  // =========================================================================
  // RENDU GRAPHIQUE P5.JS
  // =========================================================================

  draw() {
    push();

    fill(160);
    textSize(12);
    textAlign(LEFT, CENTER);
    text(`${this.midiStatus}   |   Clavier PC : Q-M (Octave ${this.keyboardOctaveOffset >= 0 ? '+' : ''}${this.keyboardOctaveOffset}, W/X pour changer)`, this.x, this.y - 19);

    fill(this.holdMode ? '#2563eb' : '#1e293b');
    stroke(this.holdMode ? '#60a5fa' : '#475569');
    rect(this.x + this.width - 155, this.y - 32, 155, 26, 6);
    noStroke();
    fill(255);
    textSize(11);
    textAlign(CENTER, CENTER);
    text(`Maintien (Hold) : ${this.holdMode ? 'ON' : 'OFF'}`, this.x + this.width - 77.5, this.y - 19);

    // 1. Touches blanches
    for (let k of this.keys) {
      if (k.isBlack) continue;
      const isPressed = this.engine.activeNotes.has(k.midi);
      const inScale = this.engine.currentScale.contains(k.pc);
      const isRoot = k.pc === this.engine.currentScale.root.pc;

      if (isPressed) fill('#3b82f6');
      else if (inScale) fill('#f8fafc');
      else fill('#cbd5e1');

      stroke(25);
      rect(k.x, k.y, k.w, k.h, 0, 0, 5, 5);

      if (isPressed) {
        const vel = this.velocities.get(k.midi) || 100;
        const barH = map(vel, 0, 127, 4, k.h * 0.35);
        noStroke();
        fill('#93c5fd');
        rect(k.x + 3, k.y + k.h - barH - 28, k.w - 6, barH, 3);
      } else if (inScale) {
        noStroke();
        fill(isRoot ? '#ef4444' : '#0284c7');
        circle(k.x + k.w / 2, k.y + k.h - 36, 7);
      }

      noStroke();
      fill(isPressed ? 255 : 30);
      textSize(k.w > 32 ? 11 : 9);
      textStyle(isRoot ? BOLD : NORMAL);
      textAlign(CENTER, CENTER);
      text(this.engine.spellNote(k.midi, { includeOctave: k.pc === 0 }), k.x + k.w / 2, k.y + k.h - 16);
    }

    // 2. Touches noires
    for (let k of this.keys) {
      if (!k.isBlack) continue;
      const isPressed = this.engine.activeNotes.has(k.midi);
      const inScale = this.engine.currentScale.contains(k.pc);
      const isRoot = k.pc === this.engine.currentScale.root.pc;

      if (isPressed) fill('#2563eb');
      else if (inScale) fill('#1e293b');
      else fill('#0f172a');

      stroke(10);
      rect(k.x, k.y, k.w, k.h, 0, 0, 4, 4);

      if (inScale && !isPressed) {
        noStroke();
        fill(isRoot ? '#ef4444' : '#38bdf8');
        circle(k.x + k.w / 2, k.y + k.h - 32, 6);
      }

      noStroke();
      fill(isPressed ? 255 : 210);
      textSize(k.w > 22 ? 9 : 8);
      textStyle(NORMAL);
      textAlign(CENTER, CENTER);
      text(this.engine.spellNote(k.midi), k.x + k.w / 2, k.y + k.h - 14);
      }
      pop();
      }
}