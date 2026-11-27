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

    this.holdMode = false;
    this.baseKeyboardOctave = 4;
    this.velocities = new Map();
    this.midiStatus = 'MIDI : En attente...';
    this.onSustainPedal = null;
    this.sustainPedals = new WeakMap();

    this.whiteKeys = [];
    this.blackKeys = [];
    this._buildKeys();
    this._initWebMIDI();
  }

  _buildKeys() {
    this.whiteKeys = [];
    this.blackKeys = [];
    const totalSemitones = this.octaves * 12;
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
        this.blackKeys.push({
          midi, pc,
          x: this.x + currentWhiteIdx * whiteW - (blackW / 2),
          y: this.y,
          w: blackW,
          h: blackH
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
  handleMousePressed(mx, my) {
    const btnH = ry(PNHoldBtnH);
    const btnY = this.y - btnH - ry(0.8);
    const holdW = rx(PNHoldBtnW);
    const holdX = this.x + this.width - holdW;
    const clearW = rx(PNClearBtnW);
    const clearX = holdX - rx(0.6) - clearW;

    if (mx >= clearX && mx <= clearX + clearW && my >= btnY && my <= btnY + btnH) {
      this.engine.clearNotes();
      return true;
    }

    // Mini-sélecteur nombre d'octaves (- Oct +)
    const octW = rx(PNOctBoxW);
    const octX = clearX - octW - rx(0.6);
    if (mx >= octX && mx <= octX + octW && my >= btnY && my <= btnY + btnH) {
      if (mx < octX + octW / 2) {
        this.octaves = Math.max(PNMinOctaves, this.octaves - 1);
      } else {
        this.octaves = Math.min(PNMaxOctaves, this.octaves + 1);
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

    if (this.holdMode) {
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
    if (this.holdMode) return;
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
    if (!this.holdMode && this._lastDraggedMidi !== undefined) {
      this.velocities.clear();
      this.engine.clearNotes();
      this._lastDraggedMidi = undefined;
    }
  }

  _getKeyAt(mx, my) {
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
    if (k === 'w') { this.baseKeyboardOctave = Math.max(1, this.baseKeyboardOctave - 1); return true; }
    if (k === 'x') { this.baseKeyboardOctave = Math.min(6, this.baseKeyboardOctave + 1); return true; }

    const midi = this._keyToMidi(k);
    if (midi !== null && !this.engine.activeNotes.has(midi)) {
      this.holdMode = false;
      this.velocities.set(midi, 100);
      this.engine.noteOn(midi);
      return true;
    }
    return false;
  }

  handleKeyReleased(keyChar) {
    const midi = this._keyToMidi(keyChar.toLowerCase());
    if (midi !== null && !this.holdMode) {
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
  draw() {
    push();

    const btnW = rx(PNHoldBtnW);
    const btnH = ry(PNHoldBtnH);
    const btnX = this.x + this.width - btnW;
    const btnY = this.y - btnH - ry(0.8);
    const radius = ry(0.7);

    // 1. Barre d'état supérieure (Statut MIDI + Octaves + Bouton Hold)
    fill(AppTextMuted);
    textSize(rf(1.55));
    textStyle(NORMAL);
    textAlign(LEFT, CENTER);
    text(`${this.midiStatus}  |  Clavier PC : Q-M / Z-P (Octave ${this.baseKeyboardOctave}, W/X : +/-)`, this.x, btnY + btnH / 2);

    fill(this.holdMode ? AppAccentOrange : DGTileMinorBg);
    stroke(this.holdMode ? '#fdba74' : DGTileBorder);
    strokeWeight(1);
    rect(btnX, btnY, btnW, btnH, radius);
    noStroke();
    fill(AppTextPrimary);
    textSize(rf(1.55));
    textStyle(BOLD);
    textAlign(CENTER, CENTER);
    text(`Maintien (Hold) : ${this.holdMode ? 'ON' : 'OFF'}`, btnX + btnW / 2, btnY + btnH / 2);

    const clearW = rx(PNClearBtnW);
    const clearX = btnX - rx(0.6) - clearW;
    fill(PNClearBtnBg);
    rect(clearX, btnY, clearW, btnH, radius);
    fill(AppTextPrimary);
    textSize(rf(1.65));
    text("Effacer notes", clearX + clearW / 2, btnY + btnH / 2);

        // Mini-sélecteur nombre d'octaves (- 4 Oct +)
    const octW = rx(PNOctBoxW);
    const octX = clearX - octW - rx(0.6);
    fill(DGTileMinorBg);
    stroke(DGTileBorder);
    strokeWeight(1);
    rect(octX, btnY, octW, btnH, radius);
    noStroke();
    fill(AppTextSecondary);
    textSize(rf(1.7));
    textStyle(BOLD);
    textAlign(CENTER, CENTER);
    text('-', octX + octW * 0.15, btnY + btnH / 2);
    text('+', octX + octW * 0.85, btnY + btnH / 2);
    fill(AppAccentCyan);
    textSize(rf(1.5));
    text(`${this.octaves} Oct`, octX + octW / 2, btnY + btnH / 2);

    const scalePCs = new Set(this.engine.currentScale.notes.map(n => n.pc));
    const rootPC = this.engine.currentScale.root.pc;

    // 2. Touches Blanches
    for (let k of this.whiteKeys) {
      const isPressed = this.engine.activeNotes.has(k.midi);
      const inScale = scalePCs.has(k.pc);
      const isRoot = k.pc === rootPC;

      if (isPressed) {
        fill(PNWhitePressedBg);
      } else if (inScale) {
        fill(PNWhiteScaleBg);
      } else {
        fill(PNWhiteOutBg);
      }

      stroke('#475569');
      strokeWeight(1);
      rect(k.x, k.y, k.w, k.h, 0, 0, radius, radius);

      // Pastille tonique ou degré
      if (inScale) {
        noStroke();
        fill(isRoot ? PNRootDotInk : PNScaleDotInk);
        circle(k.x + k.w / 2, k.y + k.h - ry(4.8), rf(1.0));
      }

      // Étiquette de la note
      noStroke();
      fill(isPressed ? AppTextPrimary : '#0f172a');
      textSize(rf(PNWhiteLabelFont));
      textStyle(BOLD);
      textAlign(CENTER, CENTER);
      text(formatMusicNotation(this.engine.spellNote(k.midi, { includeOctave: k.pc === 0 })), k.x + k.w / 2, k.y + k.h - ry(2.4));
    }

    // 3. Touches Noires
    for (let k of this.blackKeys) {
      const isPressed = this.engine.activeNotes.has(k.midi);
      const inScale = scalePCs.has(k.pc);
      const isRoot = k.pc === rootPC;

      if (isPressed) {
        fill(PNBlackPressedBg);
      } else if (inScale) {
        fill(PNBlackScaleBg);
      } else {
        fill(PNBlackOutBg);
      }

      stroke('#020617');
      strokeWeight(1);
      rect(k.x, k.y, k.w, k.h, 0, 0, radius * 0.8, radius * 0.8);

      if (inScale) {
        noStroke();
        fill(isRoot ? PNRootDotInk : AppAccentCyan);
        circle(k.x + k.w / 2, k.y + k.h - ry(4.4), rf(0.85));
      }

      noStroke();
      fill(isPressed ? AppTextPrimary : AppTextSecondary);
      textSize(rf(PNBlackLabelFont));
      textStyle(BOLD);
      textAlign(CENTER, CENTER);
      text(formatMusicNotation(this.engine.spellNote(k.midi)), k.x + k.w / 2, k.y + k.h - ry(2.1));
    }

    pop();
  }
}
