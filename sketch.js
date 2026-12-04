let engine;
let degreesGrid;
let modalWheel;
let progression;
let piano;
let monitor;

function _canvasWidth(focus) {
  const referenceWidth = Math.max(AppMinW, windowWidth);
  const canvasHeight = Math.max(AppMinH, windowHeight);
  const percentW = pct => Math.round(referenceWidth * pct / 100);
  const radius = focus
    ? Math.min(Math.round(canvasHeight * MWFocusRadius / 100), percentW(MWFocusMaxRadiusW))
    : Math.min(Math.round(canvasHeight * MWRadius / 100), percentW(MWCenterX) - percentW(DGX),
      percentW(PGX) - percentW(MWNormalColumnGap) - percentW(MWCenterX));
  const wheelRight = focus ? percentW(DGX) + 2 * radius : percentW(MWCenterX) + radius;
  const gap = percentW(focus ? MWFocusColumnGap : MWNormalColumnGap);
  const minimum = Math.ceil((wheelRight + gap + AppCompactColumnMinW) / ((DGX + DGW) / 100));
  return Math.max(AppCompactMinW, minimum, windowWidth);
}

function _buildResponsiveComponents() {
  modalWheel = new ModalWheelComponent(engine, {
    x: wheelRx(MWCenterX),
    y: ry(MWCenterY),
    radius: ModalWheelComponent.normalRadius()
  });

  if (!progression) {
    progression = new ProgressionComponent(engine, {
      x: rx(PGX),
      y: ry(PGY),
      width: rx(PGW),
      height: ry(PGH),
      maxSlots: PGMaxSlots
    });
  } else {
    progression.x = rx(PGX);
    progression.y = ry(PGY);
    progression.width = rx(PGW);
    progression.height = ry(PGH);
  }

  if (!piano) {
    piano = new PianoComponent(engine, {
      x: rx(PNX),
      y: ry(PNY),
      width: rx(PNW),
      height: ry(PNH),
      startMidi: PNStartMidi,
      octaves: PNOctaves
    });
  } else {
    piano.x = rx(PNX);
    piano.y = ry(PNY);
    piano.width = rx(PNW);
    piano.height = ry(PNH);
  }

  piano.onSustainPedal = () => progression.captureFromSustain();
  piano.isSequencePlaying = () => progression.isPlaying;
  progression.onDrumStep = notes => {
    for (const note of notes) piano.midiOutput.playDrum(note);
  };
  progression.onPlaybackStop = () => piano.midiOutput.stopDrum();
  progression.getFretboardState = () => piano.getFretboardState();
  progression.applyFretboardState = (state) => piano.applyFretboardState(state);
}

function _debugFonts() {
  const checks = [['400 16px "Noto Sans"'], ['700 16px "Noto Sans"'], ['400 16px "Noto Serif"'], ['700 16px "Noto Serif"'],
    ['16px "Noto Sans Symbols"', '♯♭♮'], ['16px "Noto Sans Symbols 2"', '♯♭♮'], ['16px "Noto Music"', '♯♭♮']];
  checks.forEach(([f, txt]) => console.log('[fonts] check', f, txt || '', '=', document.fonts.check(f, txt)));
  console.log('[fonts] faces chargées :', [...document.fonts].filter(f => f.status === 'loaded').map(f => `${f.family} ${f.weight}`));
  console.log('[fonts] faces en erreur :', [...document.fonts].filter(f => f.status === 'error').map(f => f.family));
  console.log('[fonts] AppFontFamily =', AppFontFamily);
  console.log('[fonts] ctx.font après textFont =', drawingContext.font);
}

async function setup() {
  if (AppDebugFonts) console.log('[fonts] avant chargement, statut :', document.fonts.status);
  // Attendre le chargement des polices Noto avant de dessiner (rendu identique Mac / PC)
  try {
    const results = await Promise.all([
      document.fonts.load('400 16px "Noto Sans"'),
      document.fonts.load('700 16px "Noto Sans"'),
      document.fonts.load('400 16px "PT Serif"'),
      document.fonts.load('700 16px "PT Serif"'),
      document.fonts.load('16px "Noto Sans Symbols"', '♯♭♮'),
      document.fonts.load('16px "Noto Sans Symbols 2"', '♯♭♮'),
      document.fonts.load('16px "Noto Music"', '♯♭♮')
    ]);
    if (AppDebugFonts) console.log('[fonts] load() ->', results.map(r => r.length + ' face(s)'));
  } catch (e) {
    console.error('[fonts] échec du chargement :', e);
  }

  const w = _canvasWidth(false);
  const h = Math.max(AppMinH, windowHeight);
  const cnv = createCanvas(w, h);
  cnv.elt.oncontextmenu = () => false;
  cnv.elt.addEventListener('pointerleave', () => { if (piano) piano._setPianoZoneHover(false); });
  textFont(AppFontFamily);

  if (AppDebugFonts) _debugFonts();
  engine = new MusicEngine();
  engine.latin = AppDefaultLatin;

  degreesGrid = new DegreesGridComponent(engine);
  monitor = new HarmonyMonitorComponent(engine);
  _buildResponsiveComponents();
  _setupMidiSettings();
  _setupRhythmSettings();

  engine.subscribe(() => {
    if (!progression.isPlaying) redraw();
  });
  noLoop();
}

function _closeOnOutsideClick(dialog) {
  let pressedOutside = false;
  const outside = event => {
    const rect = dialog.getBoundingClientRect();
    return event.clientX < rect.left || event.clientX > rect.right
      || event.clientY < rect.top || event.clientY > rect.bottom;
  };
  dialog.addEventListener('pointerdown', event => {
    pressedOutside = event.target === dialog && outside(event);
  });
  dialog.addEventListener('click', event => {
    if (pressedOutside && event.target === dialog && outside(event)) dialog.close();
    pressedOutside = false;
  });
}

function _setupMidiSettings() {
  const dialog = document.getElementById('midi-settings');
  _closeOnOutsideClick(dialog);
  const select = document.getElementById('midi-output');
  const status = document.getElementById('midi-output-status');
  const channels = dialog.querySelectorAll('.midi-channels input[type="checkbox"]');
  const update = () => {
    const outputs = piano.midiOutput.outputs();
    select.replaceChildren();
    if (!outputs.length) {
      select.add(new Option('Aucune sortie MIDI disponible', ''));
    } else {
      if (!piano.midiOutput.outputId) select.add(new Option('Choisir une sortie', ''));
      for (const output of outputs) select.add(new Option(output.name || output.id, output.id));
    }
    select.value = piano.midiOutput.outputId || '';
    select.disabled = !outputs.length;
    for (const input of channels) input.checked = piano.midiOutput.channels.has(Number(input.value));
    status.textContent = piano.midiOutput.error || (!outputs.length ? piano.midiStatus : '');
    if (typeof piano.onRhythmOutputChange === 'function') piano.onRhythmOutputChange();
  };
  select.addEventListener('change', () => piano.midiOutput.selectOutput(select.value));
  for (const input of channels) {
    input.addEventListener('change', () => piano.midiOutput.setChannel(Number(input.value), input.checked));
  }
  piano.onMidiOutputChange = update;
  piano.onMidiSettings = () => {
    piano._setPianoZoneHover(false);
    update();
    if (!dialog.open) dialog.showModal();
  };
  window.addEventListener('pagehide', () => piano.midiOutput.setMuted(true));
  update();
}

function _setupRhythmSettings() {
  const dialog = document.getElementById('rhythm-settings');
  _closeOnOutsideClick(dialog);
  const drums = document.getElementById('midi-drums');
  const drumGrid = dialog.querySelector('.drum-grid');
  const drumNames = { kick: 'Kick', snare: 'Snare', hihat: 'Charley' };
  const drumStates = { off: 'éteint', closed: 'fermé', open: 'ouvert' };
  drumGrid.appendChild(document.createElement('span'));
  for (let index = 0; index < PGBeatsPerMeasure * 2; index++) {
    const label = document.createElement('span');
    label.className = 'drum-count';
    label.textContent = index % 2 ? '&' : String(index / 2 + 1);
    drumGrid.appendChild(label);
  }
  for (const [instrument, name] of Object.entries(drumNames)) {
    const label = document.createElement('span');
    label.className = 'drum-label';
    label.textContent = name;
    drumGrid.appendChild(label);
    for (let index = 0; index < PGBeatsPerMeasure * 2; index++) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'drum-step';
      button.dataset.instrument = instrument;
      button.dataset.index = String(index);
      button.addEventListener('click', () => {
        progression.changeDrumStep(instrument, index);
        updateDrums();
      });
      drumGrid.appendChild(button);
    }
  }
  const updateDrums = () => {
    drums.checked = piano.midiOutput.drumsEnabled;
    for (const button of drumGrid.querySelectorAll('.drum-step')) {
      const instrument = button.dataset.instrument;
      const index = Number(button.dataset.index);
      const value = progression.drumPattern[instrument][index];
      const active = instrument === 'hihat' ? value !== 'off' : value;
      const state = instrument === 'hihat' ? drumStates[value] : active ? 'actif' : 'éteint';
      const label = `${drumNames[instrument]} ${Math.floor(index / 2) + 1}${index % 2 ? ' et' : ''} : ${state}`;
      button.textContent = instrument === 'hihat' ? (value === 'closed' ? 'F' : value === 'open' ? 'O' : '—') : (active ? '●' : '—');
      button.setAttribute('aria-label', label);
      button.setAttribute('aria-pressed', String(active));
      button.title = label;
    }
  };
  drums.addEventListener('change', () => piano.midiOutput.setDrums(drums.checked));
  piano.onRhythmOutputChange = updateDrums;
  const rhythmGrid = dialog.querySelector('.rhythm-buttons');
  if (rhythmGrid) {
    for (let beat = 0; beat < PGBeatsPerMeasure; beat++) {
      const column = document.createElement('div');
      column.className = 'rhythm-column';
      const labels = document.createElement('div');
      labels.className = 'rhythm-labels';
      const cell = document.createElement('div');
      cell.className = 'rhythm-cell';
      for (let part = 0; part < 2; part++) {
        const label = document.createElement('button');
        label.type = 'button';
        label.className = 'accent-control';
        label.dataset.index = String(beat * 2 + part);
        label.textContent = part ? '&' : String(beat + 1);
        labels.appendChild(label);
        const symbol = document.createElement('button');
        symbol.type = 'button';
        symbol.className = `rhythm-symbol ${part ? 'offbeat' : 'beat'}`;
        symbol.dataset.beat = String(beat);
        cell.appendChild(symbol);
      }
      column.append(labels, cell);
      rhythmGrid.appendChild(column);
    }
  }
  const rhythmButtons = dialog.querySelectorAll('.rhythm-symbol');
  const accentButtons = dialog.querySelectorAll('.accent-control');
  const presetButtons = dialog.querySelectorAll('.accent-presets button');
  const applyControls = document.getElementById('rhythm-apply-controls');
  const applyButton = document.getElementById('rhythm-apply');
  const previewControl = document.getElementById('rhythm-preview-control');
  const preview = document.getElementById('rhythm-preview');
  const target = document.getElementById('rhythm-target');
  const scopes = dialog.querySelectorAll('input[name="rhythm-scope"]');
  const updateTarget = () => {
    const scope = dialog.querySelector('input[name="rhythm-scope"]:checked').value;
    const location = progression.selectedStepLocation();
    target.textContent = scope === 'measure'
      ? location
        ? `Mesure ${location.stepIndex + 1} · ${progression.sections[location.sectionIndex].name}`
        : "Sélectionnez d'abord une tuile."
      : scope === 'section' ? `Section : ${progression.sections[progression.sectionIndex].name}` : 'Toutes les sections';
  };
  const updateRhythm = () => {
    for (const button of rhythmButtons) {
      const beat = Number(button.dataset.beat);
      const offbeat = button.classList.contains('offbeat');
      const state = (offbeat ? progression.defaultOffbeats : progression.defaultRhythm)[beat];
      button.textContent = PGRhythmSymbols[state];
      const label = `${offbeat ? 'Contretemps' : 'Temps'} ${beat + 1} : ${PGRhythmLabels[state]}`;
      button.setAttribute('aria-label', label);
      button.title = label;
    }
    for (const button of accentButtons) {
      const index = Number(button.dataset.index);
      const accented = progression.defaultAccents[index];
      button.setAttribute('aria-pressed', String(accented));
      button.setAttribute('aria-label', `Accent ${Math.floor(index / 2) + 1}${index % 2 ? ' et' : ''}`);
    }
    for (const button of presetButtons) {
      const preset = PGAccentPresets[button.dataset.preset];
      button.setAttribute('aria-pressed', String(progression.defaultAccents.every((accent, index) => accent === preset.includes(index))));
    }
  };
  const update = () => {
    applyControls.hidden = progression.isPlaying;
    applyButton.hidden = progression.isPlaying;
    previewControl.hidden = !progression.isPlaying;
    preview.checked = progression.rhythmPreview;
    updateTarget();
    updateRhythm();
    updateDrums();
  };
  for (const button of rhythmButtons) {
    button.addEventListener('click', () => {
      const beat = Number(button.dataset.beat);
      if (button.classList.contains('offbeat')) progression.changeDefaultOffbeat(beat);
      else progression.changeDefaultRhythm(beat);
      updateRhythm();
    });
  }
  for (const button of accentButtons) {
    button.addEventListener('click', () => {
      progression.toggleAccent(Number(button.dataset.index));
      updateRhythm();
    });
  }
  for (const button of presetButtons) {
    button.addEventListener('click', () => {
      const preset = PGAccentPresets[button.dataset.preset];
      progression.setAccents(progression.defaultAccents.map((_, index) => preset.includes(index)));
      updateRhythm();
    });
  }
  for (const input of scopes) input.addEventListener('change', updateTarget);
  applyButton.addEventListener('click', () => {
    progression.applyRhythm(dialog.querySelector('input[name="rhythm-scope"]:checked').value);
  });
  preview.addEventListener('change', () => {
    progression.rhythmPreview = preview.checked;
  });
  piano.onRhythmSettings = () => {
    piano._setPianoZoneHover(false);
    update();
    if (!dialog.open) dialog.showModal();
  };
  update();
}

function _settingsOpen() {
  return Boolean(document.querySelector('#midi-settings[open], #rhythm-settings[open]'));
}

function windowResized() {
  if (!progression || !piano || !modalWheel) return;
  const w = _canvasWidth(modalWheel.focus);
  const h = Math.max(AppMinH, windowHeight);
  resizeCanvas(w, h);

  const savedOctaves = piano.octaves;
  const savedLocks = { r: modalWheel.lockRotation, k: modalWheel.lockRoot, m: modalWheel.lockMode };
  const savedFocus = modalWheel.focus;
  const savedFamilySelections = modalWheel.familySelections.slice();

  _buildResponsiveComponents();

  modalWheel.setFocus(savedFocus);
  modalWheel.familySelections = savedFamilySelections;
  piano.octaves = savedOctaves;
  piano._buildKeys();
  modalWheel.lockRotation = savedLocks.r;
  modalWheel.lockRoot = savedLocks.k;
  modalWheel.lockMode = savedLocks.m;

  redraw();
}

// Colonne de droite (grille / séquenceur / infos) : se réduit quand la roue est agrandie
function _applyRightColumn() {
  let x = rx(PGX);
  let w = rx(PGW);
  const wheelRight = modalWheel.x + modalWheel.radius + wheelRx(MWNormalColumnGap);
  if (!modalWheel.focus && wheelRight > x) {
    x = wheelRight;
    w = rx(DGX) + rx(DGW) - x;
  }
  if (modalWheel.focus) {
    x = modalWheel.x + modalWheel.radius + wheelRx(MWFocusColumnGap);
    w = rx(DGX) + rx(DGW) - x;
  }
  progression.x = x;
  progression.width = w;
  progression.compactWheel = modalWheel.focus;
  progression.y = ry(PGY);
  progression.height = progression.maximized ? ry(PGMaxBottom) - ry(PGY) : ry(PGH);
  if (progression.maximized) {
    progression.x = rx(DGX);
    progression.width = rx(DGW);
  }
  monitor.x = x;
  monitor.width = w;
  degreesGrid.compact = modalWheel.focus;
  degreesGrid.columnX = x;
  degreesGrid.columnW = w;
  // En mode max, les infos occupent la place libérée par la roue (haut à gauche)
  const areaW = degreesGrid._bounds().x - rx(DGX) - rx(MWFocusColumnGap);
  monitor.area = progression.maximized && areaW > rx(10)
    ? { x: rx(DGX), y: ry(MWMaxInfoY), w: areaW }
    : null;
}

function draw() {
  background(AppCanvasBg);
  _applyRightColumn();
  degreesGrid.draw();
  if (!progression.maximized) modalWheel.draw();
  progression.draw();
  piano.draw();
  if (!progression.maximized || monitor.area) monitor.draw();
  degreesGrid.drawZoomedCard();
  progression.drawDragPreview(degreesGrid);
}

function mousePressed(event) {
  if (_settingsOpen()) return;
  if (piano && event.pointerType === 'touch') piano._setPianoZoneHover(false);
  degreesGrid.compact = modalWheel.focus;
  const gridAction = degreesGrid.handleMousePressed(mouseX, mouseY);
  if (gridAction) {
    if (gridAction.chord) {
      engine.clearNotes();
      let voiced = piano.voiceChord(gridAction.chord);
      if (!voiced.length) {
        let prevMidi = -1;
        voiced = gridAction.chord.notes.map(note => {
          let midi = 60 + note.pc;
          if (midi <= prevMidi) midi += 12;
          prevMidi = midi;
          return midi;
        });
      }
      for (const midi of voiced) engine.noteOn(midi);
      progression.startExternalDrag(gridAction.chord, gridAction.card, gridAction.zoom, mouseX, mouseY);
      redraw();
    }
    return;
  }

  if (progression.handleMousePressed(mouseX, mouseY, event.button)) return;
  const previousFocus = modalWheel.focus;
  if (!progression.maximized && modalWheel.handleMousePressed(mouseX, mouseY, event.button)) {
    if (modalWheel.focus !== previousFocus && width !== _canvasWidth(modalWheel.focus)) windowResized();
    return;
  }
  piano.handleMousePressed(mouseX, mouseY, event.button);
}

function mouseMoved(event) {
  if (_settingsOpen()) return;
  if (piano) piano.handleMouseMoved(mouseX, mouseY, event.pointerType !== 'touch');
}

function mouseDragged() {
  if (_settingsOpen()) return;
  if (piano) piano._setPianoZoneHover(false);
  if (progression.draggedPayload) { progression.handleMouseDragged(mouseX, mouseY); redraw(); return; }
  piano.handleMouseDragged(mouseX, mouseY);
}

function mouseReleased(event) {
  if (_settingsOpen()) return;
  progression.handleMouseReleased(mouseX, mouseY);
  piano.handleMouseReleased();
  piano.handleMouseMoved(mouseX, mouseY, event.pointerType !== 'touch');
}

function keyPressed() {
  if (_settingsOpen()) return;
  if (key === ' ') { progression.captureCurrentChord(); return false; }
  if (key === 'Enter' || key.toLowerCase() === 'p') { progression.togglePlay(); return false; }
  if (key === '+' || key === '=') { progression.setBpm(progression.bpm + PGBpmStep); return false; }
  if (key === '-') { progression.setBpm(progression.bpm - PGBpmStep); return false; }

  if ((key === 'ArrowLeft' || key === 'ArrowRight') && !modalWheel.lockRoot) {
    const sc = engine.currentScale;
    const step = key === 'ArrowLeft' ? -1 : 1;
    const newPc = (sc.root.pc + step + 12) % 12;
    engine.setScale(Note.fromPC(newPc).getName({ latin: false, preferFlats: step < 0 }), sc.type === 'custom' ? 'major' : sc.type, sc.type === 'custom' ? 1 : sc.mode);
    return false;
  }

  if ((key === 'ArrowUp' || key === 'ArrowDown') && !modalWheel.lockMode) {
    const sc = engine.currentScale;
    const type = sc.type === 'custom' ? 'major' : sc.type;
    const max = TheoryData.SCALES[type].modes.length
    const nextMode = (((sc.type === 'custom' ? 1 : sc.mode) - 1 + (key === 'ArrowUp' ? 1 : -1) + max) % max) + 1;
    engine.setScale(sc.root.getName({ latin: false, forcedNote: sc.rootLetter }), type, nextMode);
    return false;
  }

  piano.handleKeyPressed(key);
}

function keyReleased(event) {
  if (_settingsOpen() && event.key.toLowerCase() !== 'shift'
      && !piano.keyboardNotes.has(event.key.toLowerCase())) return;
  piano.handleKeyReleased(event.key);
}
