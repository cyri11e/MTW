class ProgressionComponent {
  constructor(engine, { x, y, width, height, maxSlots = PGMaxSlots } = {}) {
    this.engine = engine;
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.maxSlots = maxSlots;

    this.sections = ['Intro', 'Couplet', 'Refrain'].map(name => ({ name, steps: [] }));
    this.sectionIndex = 0;
    this.sectionOffset = 0;
    this.sectionRects = [];
    this.slotRects = [];

    this.bpm = PGDefaultBpm;
    this.beatsPerChord = PGBeatsPerMeasure;
    this.isPlaying = false;
    this.playAll = false;
    this.currentStepIndex = -1;
    this.measureStartTime = 0;
    this._timerId = null;

    this.draggedPayload = null;
    this.sustainCaptureEnabled = true;
    this.title = '';
    this.statusHint = "Glissez un degré ci-dessus ou appuyez sur Espace / Sustain";
  }

  get steps() {
    return this.sections[this.sectionIndex].steps;
  }

  set steps(steps) {
    this.sections[this.sectionIndex].steps = steps;
  }

  selectSection(index, stopPlayback = true) {
    if (index < 0 || index >= this.sections.length) return;
    if (stopPlayback && this.isPlaying) this.stop();
    this.sectionIndex = index;
    this.sectionOffset = Math.max(0, Math.min(this.sectionOffset, index));
    if (index >= this.sectionOffset + PGSectionVisible) {
      this.sectionOffset = index - PGSectionVisible + 1;
    }
    this.draggedPayload = null;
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
    this.sections.push({ name, steps: [] });
    this.selectSection(this.sections.length - 1);
  }

  deleteSection(index) {
    if (this.sections.length === 1) {
      window.alert('La séquence doit conserver au moins une section.');
      return;
    }
    const section = this.sections[index];
    if (section.steps.length && !window.confirm(`Supprimer la section « ${section.name} » et ses accords ?`)) return;
    if (this.isPlaying) this.stop();
    this.sections.splice(index, 1);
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

    this._placeEntry(entry, targetIndex);
    this.statusHint = "Clic gauche : écouter  •  Clic droit : supprimer";
    if (typeof redraw === 'function') redraw();
    return true;
  }

  addChordObject(chord, targetIndex = null) {
    const analysis = this.engine.currentScale.analyzeChord(chord);
    const entry = { chord, analysis, midiNotes: this._buildDefaultVoicing(chord) };

    this._placeEntry(entry, targetIndex);

    this.statusHint = "Clic gauche : écouter  •  Clic droit : supprimer";
    if (typeof redraw === 'function') redraw();
  }

  // Place l'accord dans l'emplacement voulu (même vide, avec des silences avant) ; sans cible : premier trou ou fin
  _placeEntry(entry, targetIndex = null) {
    let idx = targetIndex;
    if (idx === null || idx < 0 || idx >= this.maxSlots) {
      const hole = this.steps.findIndex(s => !s);
      idx = hole >= 0 ? hole : Math.min(this.steps.length, this.maxSlots - 1);
    }
    while (this.steps.length < idx) this.steps.push(null);
    this.steps[idx] = entry;
  }

  _trimTrailingGaps() {
    while (this.steps.length > 0 && !this.steps[this.steps.length - 1]) this.steps.pop();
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
    this.statusHint = "Glissez un degré ci-dessus ou appuyez sur Espace / Sustain";
    if (typeof redraw === 'function') redraw();
  }

  togglePlay(all = false) {
    if (this.isPlaying && this.playAll === all) this.stop();
    else this.play(all);
  }

  play(all = false) {
    const first = all ? this.sections.findIndex(section => section.steps.length > 0) : this.sectionIndex;
    if (first < 0 || this.sections[first].steps.length === 0) {
      if (this.isPlaying) this.stop();
      this.statusHint = "Ajoutez au moins 1 accord dans la timeline avant de lancer PLAY !";
      if (typeof redraw === 'function') redraw();
      return;
    }

    if (this._timerId) clearInterval(this._timerId);

    this.selectSection(first, false);
    this.isPlaying = true;
    this.playAll = all;
    this.currentStepIndex = -1;
    this._triggerNextMeasure();

    const measureDurationMs = (60 / this.bpm) * 1000 * this.beatsPerChord;
    this._timerId = setInterval(() => this._triggerNextMeasure(), measureDurationMs);

    if (typeof loop === 'function') loop();
  }

  stop() {
    this.isPlaying = false;
    this.currentStepIndex = -1;
    if (this._timerId) {
      clearInterval(this._timerId);
      this._timerId = null;
    }
    this.engine.clearNotes();
    if (typeof noLoop === 'function') noLoop();
    if (typeof redraw === 'function') redraw();
  }

  setBpm(newBpm) {
    this.bpm = Math.max(PGMinBpm, Math.min(PGMaxBpm, Math.round(newBpm)));
    if (this.isPlaying) {
      clearInterval(this._timerId);
      const measureDurationMs = (60 / this.bpm) * 1000 * this.beatsPerChord;
      this.measureStartTime = millis();
      this._timerId = setInterval(() => this._triggerNextMeasure(), measureDurationMs);
    }
    if (typeof redraw === 'function') redraw();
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
    const required = playW * 2 + bpmW + capW + iconW * 2 + clrW + gap * 6;
    const scale = appIsCompact() ? Math.min(1, this.width / required) : 1;
    return {
      scale, gap: gap * scale, playW: playW * scale, bpmW: bpmW * scale,
      capW: capW * scale, iconW: iconW * scale, clrW: clrW * scale
    };
  }

  _triggerNextMeasure() {
    if (this.steps.length === 0) {
      this.stop();
      return;
    }

    if (this.currentStepIndex + 1 >= this.steps.length && this.playAll) {
      let next = this.sectionIndex;
      do {
        next = (next + 1) % this.sections.length;
      } while (next !== this.sectionIndex && this.sections[next].steps.length === 0);
      this.selectSection(next, false);
      this.currentStepIndex = -1;
    }
    this.currentStepIndex = (this.currentStepIndex + 1) % this.steps.length;
    this.measureStartTime = millis();

    const step = this.steps.at(this.currentStepIndex);
    this.engine.clearNotes();
    if (!step) return;
    if (step.fretboard && typeof this.applyFretboardState === 'function') this.applyFretboardState(step.fretboard);
    for (let midi of step.midiNotes) {
      this.engine.noteOn(midi);
    }
  }
  startExternalDrag(chord) {
    const analysis = this.engine.currentScale.analyzeChord(chord);
    this.draggedPayload = { source: 'grid', chord, analysis };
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
    for (const [key, r] of [['save', icons.save], ['load', icons.load]]) {
      if (!isRightClick && mx >= r.x && mx <= r.x + r.w && my >= hy - 2 && my <= hy + headerH + 2) {
        if (key === 'save') this.saveSequence();
        else this.loadSequence();
        return true;
      }
    }

    // 4. Bouton "Vider"
    const clrX = this.x + this.width - clrW;
    if (!isRightClick && mx >= clrX && mx <= clrX + clrW && my >= hy - 2 && my <= hy + headerH + 2) {
      this.clear();
      return true;
    }

    if (!isRightClick) {
      for (const r of this.sectionRects) {
        if (mx < r.x || mx > r.x + r.w || my < r.y || my > r.y + r.h) continue;
        if (r.action === 'select') this.selectSection(r.index);
        else if (r.action === 'delete') this.deleteSection(r.index);
        else if (r.action === 'add') this.addSection();
        else if (r.action === 'up' || r.action === 'down') {
          const change = r.action === 'up' ? -1 : 1;
          this.sectionOffset = Math.max(0, Math.min(this.sections.length - PGSectionVisible, this.sectionOffset + change));
          if (typeof redraw === 'function') redraw();
        }
        return true;
      }
    }

    // 5. Interaction sur les tuiles de la timeline
    for (let slot of this.slotRects) {
      if (mx >= slot.x && mx <= slot.x + slot.w && my >= slot.y && my <= slot.y + slot.h) {
        if (slot.index < this.steps.length && this.steps[slot.index]) {
          if (isRightClick) {
            this.removeStep(slot.index);
            return true;
          }

          const step = this.steps.at(slot.index);
          this.engine.clearNotes();
          if (step.fretboard && typeof this.applyFretboardState === 'function') this.applyFretboardState(step.fretboard);
          for (let midi of step.midiNotes) this.engine.noteOn(midi);

          this.draggedPayload = {
            source: 'progression',
            chord: step.chord,
            analysis: step.analysis,
            fromIndex: slot.index
          };
          return true;
        }
      }
    }

    return false;
  }

  handleMouseReleased(mx, my) {
    if (!this.draggedPayload) return false;

    for (let slot of this.slotRects) {
      if (mx >= slot.x && mx <= slot.x + slot.w && my >= slot.y && my <= slot.y + slot.h) {
        if (this.draggedPayload.source === 'grid') {
          this.addChordObject(this.draggedPayload.chord, slot.index);
        } else if (this.draggedPayload.source === 'progression' && slot.index !== this.draggedPayload.fromIndex) {
          const from = this.draggedPayload.fromIndex;
          const moved = this.steps[from];
          const target = this.steps[slot.index] || null;
          this.steps[from] = target;
          while (this.steps.length <= slot.index) this.steps.push(null);
          this.steps[slot.index] = moved;
          this._trimTrailingGaps();
        }
        this.draggedPayload = null;
        if (typeof redraw === 'function') redraw();
        return true;
      }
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
      inversion: chord.inversion || 0
    };
  }

  _deserializeChord(data) {
    const intervals = data.degrees.map(d => Interval.fromDegree(d));
    return new Chord(data.root, intervals, { inversion: data.inversion || 0 });
  }

  saveSequence() {
    const input = window.prompt('Titre de la séquence :', this.title || '');
    if (input === null) return;
    const title = input.trim();
    if (!title) {
      window.alert("Titre obligatoire pour enregistrer la séquence");
      return;
    }

    const sc = this.engine.currentScale;
    const data = {
      version: 2,
      title,
      bpm: this.bpm,
      scale: {
        root: sc.root.getName({ latin: false, forcedNote: sc.rootLetter, includeOctave: false }),
        type: sc.type,
        mode: sc.mode
      },
      sectionIndex: this.sectionIndex,
      sections: this.sections.map(section => ({
        name: section.name,
        steps: section.steps.map(step => step && {
          chord: this._serializeChord(step.chord),
          midiNotes: step.midiNotes,
          fretboard: step.fretboard || null
        })
      }))
    };

    this.title = title;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[\\/:*?"<>|]+/g, '_')}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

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

  _applySequence(data) {
    if (!data) throw new Error("pas de séquence");
    const savedSections = Array.isArray(data.sections)
      ? data.sections
      : Array.isArray(data.steps) ? [{ name: 'Intro', steps: data.steps }] : null;
    if (!savedSections || !savedSections.length) throw new Error("pas de sections");
    const scale = data.scale && data.scale.type && data.scale.type !== 'custom'
      ? Scale.fromName(data.scale.root, data.scale.type, data.scale.mode || 1)
      : this.engine.currentScale;
    const sections = savedSections.map(section => {
      if (!section || typeof section.name !== 'string' || !section.name.trim() ||
          !Array.isArray(section.steps) || section.steps.length > this.maxSlots) {
        throw new Error('section invalide');
      }
      const steps = section.steps.map(s => {
        if (s === null) return null;
        if (!s || !s.chord || !Array.isArray(s.chord.degrees)) throw new Error('accord invalide');
        if (s.midiNotes != null && (!Array.isArray(s.midiNotes) ||
            s.midiNotes.some(n => !Number.isInteger(n) || n < 0 || n > 127))) {
          throw new Error('notes MIDI invalides');
        }
        const chord = this._deserializeChord(s.chord);
        const entry = {
          chord,
          analysis: scale.analyzeChord(chord),
          midiNotes: s.midiNotes && s.midiNotes.length ? s.midiNotes : this._buildDefaultVoicing(chord)
        };
        if (s.fretboard) entry.fretboard = s.fretboard;
        return entry;
      });
      while (steps.length && !steps[steps.length - 1]) steps.pop();
      return { name: section.name, steps };
    });

    this.stop();
    if (scale !== this.engine.currentScale) this.engine.setScale(data.scale.root, data.scale.type, data.scale.mode || 1);
    this.sections = sections;
    this.sectionIndex = Number.isInteger(data.sectionIndex) && data.sectionIndex >= 0 && data.sectionIndex < sections.length
      ? data.sectionIndex : 0;
    this.sectionOffset = Math.max(0, this.sectionIndex - PGSectionVisible + 1);

    if (data.bpm) this.setBpm(data.bpm);
    this.title = data.title || '';
    this.statusHint = "Clic gauche : écouter  •  Clic droit : supprimer";
    if (typeof redraw === 'function') redraw();
  }

  _iconButtonRects() {
    const hy = this.y;
    const headerH = ry(PGHeaderH);
    const { gap, playW, bpmW, capW, iconW } = this._headerLayout();
    const capX = this.x + 2 * (playW + gap) + bpmW + gap;
    const saveX = capX + capW + gap;
    const loadX = saveX + iconW + gap;
    return {
      save: { x: saveX, y: hy, w: iconW, h: headerH },
      load: { x: loadX, y: hy, w: iconW, h: headerH },
      end: loadX + iconW
    };
  }

  // Icônes classiques : disquette (enregistrer) et dossier (charger)
  _drawIconButton(r, kind, radius) {
    fill(DGTileMinorBg);
    stroke(DGTileBorder);
    strokeWeight(1);
    rect(r.x, r.y, r.w, r.h, radius);

    const s = Math.min(r.w, r.h) * 0.5;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const x0 = cx - s / 2;
    const y0 = cy - s / 2;
    stroke(PGIconInk);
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
      const deleteW = Math.min(rowH, w * 0.3) * PGSectionDeleteScale;
      drawButton(this.sections[i].name, 'select', x, rowY, w - deleteW, rowH, i === this.sectionIndex, i);
      drawButton('−', 'delete', x + w - deleteW, rowY, deleteW, rowH, false, i);
      rowY += rowH;
    }
    drawButton('+', 'add', x, y + h - rowH, w, rowH);
  }

  // Balle karaoké rebondissante sur les plots d'une mesure
  _drawKaraokeBall(sx, slotY, slotW, slotH) {
    noStroke();
    const measureDurationMs = (60 / this.bpm) * 1000 * this.beatsPerChord;
    const elapsed = Math.max(0, millis() - (this.measureStartTime || millis()));
    const measurePhase = Math.min(0.999, (elapsed % measureDurationMs) / measureDurationMs);
    const exactBeat = measurePhase * this.beatsPerChord;
    const currentBeatIdx = Math.floor(exactBeat);
    const beatFraction = exactBeat - currentBeatIdx;

    const padX = slotW * 0.14;
    const plotAreaW = slotW - padX * 2;
    const plotStep = plotAreaW / (this.beatsPerChord - 1);
    const groundY = slotY + slotH - ry(0.9);

    for (let b = 0; b < this.beatsPerChord; b++) {
      const px = sx + padX + b * plotStep;
      const isActiveBeat = b === currentBeatIdx;
      fill(isActiveBeat ? PGPlotActiveInk : color(255, 80));
      circle(px, groundY, isActiveBeat ? rf(0.9) : rf(0.55));
    }

    const startPlotX = sx + padX + currentBeatIdx * plotStep;
    const endPlotX = currentBeatIdx < this.beatsPerChord - 1
      ? sx + padX + (currentBeatIdx + 1) * plotStep
      : startPlotX;
    const ballX = lerp(startPlotX, endPlotX, beatFraction);

    const bounceHeight = Math.abs(Math.sin(beatFraction * PI)) * ry(PGBallBounceH);
    const ballY = groundY - rf(0.6) - bounceHeight;
    const ballDiam = rf(PGBallRadius);

    const haloCol = color(PGBallInk);
    haloCol.setAlpha(90);
    fill(haloCol);
    circle(ballX, ballY, ballDiam * 1.7);

    fill(PGBallInk);
    circle(ballX, ballY, ballDiam);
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
    this._drawIconButton(icons.save, 'save', radius);
    this._drawIconButton(icons.load, 'load', radius);

    // 4. Bouton Vider
    const clrX = this.x + this.width - clrW;
    const titleX = icons.end + headerGap * 1.5;
    const titleW = Math.max(0, clrX - headerGap - titleX);
    if (titleW > 0) {
      drawingContext.save();
      drawingContext.beginPath();
      drawingContext.rect(titleX, hy, titleW, headerH);
      drawingContext.clip();
      textAlign(LEFT, CENTER);
      fill(this.title ? PGTitleInk : AppTextMuted);
      textSize(rf(this.title ? PGTitleFont : PGHeaderFont * 0.95));
      textStyle(this.title ? BOLD : NORMAL);
      text(this.title || this.statusHint, titleX, hy + headerH / 2);
      drawingContext.restore();
    }

    fill(DGTileMinorBg);
    stroke(DGTileBorder);
    rect(clrX, hy, clrW, headerH, radius);
    noStroke();
    fill(AppTextSecondary);
    textSize(rf(PGHeaderFont) * headerScale);
    textAlign(CENTER, CENTER);
    text("Vider", clrX + clrW / 2, hy + headerH / 2);

    // 5. Timeline des emplacements d'accords
    const slotY = hy + headerH + ry(1.0);
    const slotH = this.height - headerH - ry(1.0);
    textSize(rf(PGHeaderFont));
    const narrowWidth = Math.max(textWidth('+'), textWidth(String(this.maxSlots))) + PGCompactSlotPad;
    const widths = appIsCompact()
      ? compactSlotWidths(this.width, gap, [false, ...Array.from({ length: this.maxSlots }, (_, i) => !this.steps[i])], narrowWidth)
      : Array(this.maxSlots + 1).fill((this.width - gap * this.maxSlots) / (this.maxSlots + 1));
    if (appIsCompact()) {
      textSize(rf(PGSectionFont));
      const sectionLimit = Math.max((this.width - gap * this.maxSlots) / (this.maxSlots + 1),
        textWidth('Refrain') + ry(PGHeaderH) * PGSectionDeleteScale + PGCompactSlotPad);
      widths[0] = Math.min(widths[0], sectionLimit);
      for (let i = 1; i < widths.length; i++) widths[i] = Math.min(widths[i], PGCompactCardMaxW);
    }

    this.slotRects = [];
    this._drawSectionSelector(this.x, slotY, widths[0], slotH, radius);

    let sx = this.x + widths[0] + gap;
    for (let i = 0; i < this.maxSlots; i++) {
      const slotW = widths[i + 1];
      this.slotRects.push({ index: i, x: sx, y: slotY, w: slotW, h: slotH });

      const step = this.steps.at(i);
      const isCurrentlyPlaying = this.isPlaying && this.currentStepIndex === i;

      if (step) {
        const liveAnalysis = this.engine.currentScale.analyzeChord(step.chord);
        const chordName = step.chord.getFullName({ latin: this.engine.latin });
        const roman = formatMusicNotation(liveAnalysis.roman);
        const isMinor = Array.of('min', 'dim', 'min7', 'm7b5', 'dim7').includes(step.chord.type);

        if (isCurrentlyPlaying) {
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
        rect(sx, slotY, slotW, slotH, radius);
        noStroke();

        fill(255, 160);
        textSize(rf(1.3));
        textAlign(LEFT, TOP);
        text(`${i + 1}`, sx + 5, slotY + 4);

        const yOffset = isCurrentlyPlaying ? -ry(0.6) : 0;

        fill(isCurrentlyPlaying || !liveAnalysis.isDiatonic ? AppTextPrimary : (isMinor ? DGRomanMinorInk : DGRomanMajorInk));
        textSize(romanTextSize(roman, PGRomanFont));
        textStyle(BOLD);
        textAlign(CENTER, CENTER);
        if (appIsCompact()) fitTextToWidth(roman, slotW - 4);
        drawRomanText(roman, sx + slotW / 2, slotY + slotH * 0.34 + yOffset);

        fill(DGChordInk);
        textSize(rf(PGChordFont));
        textStyle(NORMAL);
        if (appIsCompact()) fitTextToWidth(formatMusicNotation(chordName), slotW - 4);
        text(formatMusicNotation(chordName), sx + slotW / 2, slotY + slotH * 0.66 + yOffset);

        if (isCurrentlyPlaying) this._drawKaraokeBall(sx, slotY, slotW, slotH);
      } else {
        const isNextTarget = i === this.steps.length;
        fill(isCurrentlyPlaying ? PGSlotPlayingBg : (isNextTarget ? '#161d29' : PGSlotEmptyBg));
        stroke(isCurrentlyPlaying ? '#86efac' : (isNextTarget ? AppAccentBlue : DGTileBorder));
        strokeWeight(isCurrentlyPlaying ? 2 : 1);
        rect(sx, slotY, slotW, slotH, radius);

        noStroke();
        fill(isNextTarget ? DGTileRootBorder : AppTextMuted);
        textSize(rf(PGHeaderFont));
        textAlign(CENTER, CENTER);
        text(isNextTarget ? '+' : `${i + 1}`, sx + slotW / 2, slotY + slotH / 2 - (isCurrentlyPlaying ? ry(0.6) : 0));

        if (isCurrentlyPlaying) this._drawKaraokeBall(sx, slotY, slotW, slotH);
      }
      sx += slotW + gap;
    }

    // 6. BARRE DE PROGRESSION GÉNÉRALE
    if (this.steps.length > 0) {
      const firstSlot = this.slotRects[0];
      const lastSlot = this.slotRects[this.steps.length - 1];
      const totalUsedW = lastSlot.x + lastSlot.w - firstSlot.x;
      const barY = slotY + slotH + ry(0.8);
      const barH = Math.max(2, ry(PGProgressBarH));

      fill(35, 43, 58);
      noStroke();
      const barX = firstSlot.x;
      rect(barX, barY, totalUsedW, barH, barH / 2);

      if (this.isPlaying && this.currentStepIndex >= 0) {
        const measureDurationMs = (60 / this.bpm) * 1000 * this.beatsPerChord;
        const elapsed = Math.max(0, millis() - (this.measureStartTime || millis()));
        const measurePhase = Math.min(0.999, (elapsed % measureDurationMs) / measureDurationMs);
        const currentSlot = this.slotRects[this.currentStepIndex];
        const progressW = appIsCompact()
          ? currentSlot.x - barX + currentSlot.w * measurePhase
          : totalUsedW * (this.currentStepIndex + measurePhase) / this.steps.length;

        fill(PGProgressBarInk);
        rect(barX, barY, progressW, barH, barH / 2);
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

    // 7. Aperçu flottant si Drag & Drop en cours
    if (this.draggedPayload) {
      const label = `${this.draggedPayload.analysis.roman} (${this.draggedPayload.chord.getFullName({ latin: this.engine.latin })})`;
      fill(37, 99, 235, 220);
      stroke(DGTileRootBorder);
      rect(mouseX - 45, mouseY - 18, 90, 32, radius);
      noStroke();
      fill(AppTextPrimary);
      textSize(rf(PGHeaderFont));
      textStyle(BOLD);
      textAlign(CENTER, CENTER);
      text(formatMusicNotation(label), mouseX, mouseY - 2);
    }

    pop();
  }
}
