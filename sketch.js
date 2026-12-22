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
      maxSlots: PGMaxSlots,
      countInBeats: PGCountInBeats
    });
  } else {
    progression.x = rx(PGX);
    progression.y = ry(PGY);
    progression.width = rx(PGW);
    progression.height = ry(PGH);
  }

  const instrumentLayout = PianoComponent.defaultHorizontalLayout();
  if (!piano) {
    piano = new PianoComponent(engine, {
      x: instrumentLayout.x,
      y: ry(PNY),
      width: instrumentLayout.width,
      height: ry(PNH),
      startMidi: PNStartMidi,
      octaves: PNOctaves
    });
  } else {
    piano._finishScrollTransition();
    piano.x = instrumentLayout.x;
    piano.y = ry(PNY);
    piano.width = instrumentLayout.width;
    piano.height = ry(PNH);
  }

  piano.onSustainPedal = () => progression.captureFromSustain();
  piano.onMaximizeChange = () => {
    _applyInstrumentLayout();
    _invalidateStaticLayer();
    _invalidatePianoLayer();
  };
  piano.isSequencePlaying = () => progression.isPlaying;
  degreesGrid.getChordVoicings = chord => piano.gridChordVoicings(chord);
  degreesGrid.getChordShapes = chord => piano.mode === 'guitar' ? piano.guitarCagedZones(chord) : null;
  degreesGrid.getVoicingContext = () => piano.mode;
  progression.onDrumStep = (notes, index, velocity) => {
    for (const note of notes) piano.midiOutput.playDrum(note, velocity);
  };
  progression.onPlaybackStop = () => {
    if (piano.midiOutput.drumPreviewEnabled) piano.midiOutput.setDrumPreview(false);
    else piano.midiOutput.stopDrum();
    if (typeof piano.onRhythmPlaybackStop === 'function') piano.onRhythmPlaybackStop();
  };
  progression.getFretboardState = () => piano.getFretboardState();
  progression.applyFretboardState = (state) => piano.applyFretboardState(state);
}

function _debugFonts() {
  const checks = [['400 16px "Helvetica Neue"'], ['700 16px "Helvetica Neue"']];
  checks.forEach(([f, txt]) => console.log('[fonts] check', f, txt || '', '=', document.fonts.check(f, txt)));
  console.log('[fonts] faces chargées :', [...document.fonts].filter(f => f.status === 'loaded').map(f => `${f.family} ${f.weight}`));
  console.log('[fonts] faces en erreur :', [...document.fonts].filter(f => f.status === 'error').map(f => f.family));
  console.log('[fonts] AppFontFamily =', AppFontFamily);
  console.log('[fonts] ctx.font après textFont =', drawingContext.font);
}

async function setup() {
  if (AppDebugFonts) console.log('[fonts] avant chargement, statut :', document.fonts.status);
  // Helvetica Neue est une fonte système sur macOS, pas besoin de chargement
  if (AppDebugFonts) console.log('[fonts] utilisation de Helvetica Neue (fonte système)');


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

  engine.subscribe((_, eventType) => {
    if (eventType !== 'notesChanged') _invalidateStaticLayer();
    _invalidatePianoLayer();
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
  const inputSelect = document.getElementById('midi-input');
  const inputStatus = document.getElementById('midi-input-status');
  const inputChannels = dialog.querySelectorAll('.midi-input-channels input[type="checkbox"]');
  const select = document.getElementById('midi-output');
  const status = document.getElementById('midi-output-status');
  const channels = dialog.querySelectorAll('.midi-channels input[type="checkbox"]');
  const jazz = document.getElementById('jazz-recognition');
  jazz.checked = engine.jazzRecognition;
  jazz.addEventListener('change', () => engine.setJazzRecognition(jazz.checked));
  const bgColor = document.getElementById('bg-color');
  const savedBg = localStorage.getItem('mtw-bg-color');
  if (AppBgChoices.some(c => c.value === savedBg)) AppCanvasBg = savedBg;
  const swatches = AppBgChoices.map(c => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bg-swatch' + (c.key ? ' key' : '');
    btn.style.background = c.value;
    btn.title = c.label;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-label', c.label);
    btn.addEventListener('click', () => {
      AppCanvasBg = c.value;
      localStorage.setItem('mtw-bg-color', c.value);
      refreshSwatches();
      _invalidateStaticLayer();
      _invalidatePianoLayer();
      redraw();
    });
    bgColor.appendChild(btn);
    return btn;
  });
  function refreshSwatches() {
    swatches.forEach((btn, i) => btn.setAttribute('aria-checked', String(AppBgChoices[i].value === AppCanvasBg)));
  }
  refreshSwatches();
  engine.subscribe((_, eventType) => {
    if (eventType === 'settingsChanged') {
      jazz.checked = engine.jazzRecognition;
    }
  });
  const masterVolume = document.getElementById('midi-master-volume');
  const channelVolumes = dialog.querySelectorAll('.midi-channels input[type="range"]');
  const updateVolume = (input, value) => {
    const percent = Math.round(value * 100 / 127);
    input.value = String(value);
    input.closest('.midi-volume-control').querySelector('output').textContent = `${percent} %`;
    input.setAttribute('aria-valuetext', `${percent} %`);
    input.title = 'Glisser verticalement ou utiliser les flèches';
  };
  const update = () => {
    const inputs = piano.midiInputs();
    inputSelect.replaceChildren();
    inputSelect.add(new Option('Toutes les entrées', 'all'));
    inputSelect.add(new Option('Aucune entrée', 'none'));
    for (const input of inputs) inputSelect.add(new Option(input.name || input.id, `port:${input.id}`));
    if (piano.midiInputSelection.startsWith('port:') &&
        !inputs.some(input => `port:${input.id}` === piano.midiInputSelection)) {
      inputSelect.add(new Option('Entrée déconnectée', piano.midiInputSelection));
    }
    inputSelect.value = piano.midiInputSelection;
    for (const input of inputChannels) input.checked = piano.midiInputChannels.has(Number(input.value));
    inputStatus.textContent = piano.midiStatus;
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
    updateVolume(masterVolume, piano.midiOutput.masterVolume);
    for (const input of channelVolumes) {
      updateVolume(input, piano.midiOutput.channelVolumes[Number(input.dataset.channel)]);
    }
    status.textContent = piano.midiOutput.error || (!outputs.length ? 'Aucune sortie MIDI disponible.' : '');
    if (typeof piano.onRhythmOutputChange === 'function') piano.onRhythmOutputChange();
  };
  inputSelect.addEventListener('change', () => piano.setMidiInputSelection(inputSelect.value));
  for (const input of inputChannels) {
    input.addEventListener('change', () => piano.setMidiInputChannel(Number(input.value), input.checked));
  }
  select.addEventListener('change', () => piano.midiOutput.selectOutput(select.value));
  for (const input of channels) {
    input.addEventListener('change', () => piano.midiOutput.setChannel(Number(input.value), input.checked));
  }
  masterVolume.addEventListener('input', () => piano.midiOutput.setMasterVolume(Number(masterVolume.value)));
  for (const input of channelVolumes) {
    input.addEventListener('input', () => piano.midiOutput.setChannelVolume(Number(input.dataset.channel), Number(input.value)));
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
  const humanizer = document.getElementById('humanizer-enabled');
  const humanizerAmount = document.getElementById('humanizer-amount');
  const humanizerValue = document.getElementById('humanizer-value');
  const countIn = document.getElementById('rhythm-count-in');
  const drumGrid = dialog.querySelector('.drum-grid');
  const drumPresetButtons = dialog.querySelectorAll('.drum-presets button');
  const drumPreview = document.getElementById('drum-preview');
  const drumApply = document.getElementById('drum-apply');
  const drumBpm = document.getElementById('drum-bpm');
  const drumStatus = document.getElementById('drum-status');
  drumBpm.min = String(PGMinBpm);
  drumBpm.max = String(PGMaxBpm);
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
    drumStatus.textContent = piano.midiOutput.error;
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
    for (const button of drumPresetButtons) {
      const preset = PGDrumPresets[button.dataset.drumPreset];
      const matches = ['kick', 'snare', 'hihat'].every(instrument =>
        progression.drumPattern[instrument].every((value, index) => {
          const enabled = preset[instrument].includes(index + 1);
          return instrument === 'hihat' ? value === (enabled ? 'closed' : 'off') : value === enabled;
        }));
      button.setAttribute('aria-pressed', String(matches));
    }
  };
  for (const button of drumPresetButtons) {
    button.addEventListener('click', () => {
      progression.setDrumPreset(button.dataset.drumPreset);
      updateDrums();
    });
  }
  drums.addEventListener('change', () => piano.midiOutput.setDrums(drums.checked));
  const rhythmGrid = dialog.querySelector('.rhythm-buttons');
  const rhythmCounts = dialog.querySelector('.rhythm-counts');
  const noteGrid = dialog.querySelector('.note-grid');
  const globalRow = dialog.querySelector('.global-handles');
  const noteCells = PGNoteDegrees.map(() => []);
  const globalCells = [];
  let updateRhythm;
  // Glisse une extrémité de segment sur toute la mesure ; les poignées globales déplacent plusieurs lignes à la fois.
  const beginEdgeDrag = (event, handle, edge, degrees, index, cells) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const first = cells[0].getBoundingClientRect();
    const pitch = cells[1].getBoundingClientRect().left - first.left;
    const startX = event.clientX;
    const current = degrees.map(degree => ({ degree, index }));
    const grabbed = Number(handle.getAttribute('aria-valuenow'));
    const offset = event.clientX - (first.left + (index * 6 + grabbed) / 6 * pitch);
    const move = moveEvent => {
      if (Math.abs(moveEvent.clientX - startX) < 2) return;
      const position = (moveEvent.clientX - offset - first.left) / pitch * 6;
      let changed = false;
      for (const item of current) {
        const result = progression.moveDefaultNoteEdge(item.degree, item.index, edge, position);
        item.index = result.index;
        changed = changed || result.changed;
      }
      if (changed) updateRhythm();
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };
  if (rhythmGrid) {
    rhythmCounts.appendChild(document.createElement('span'));
    for (let subdivision = 0; subdivision < PGBeatsPerMeasure * 2; subdivision++) {
      const beat = Math.floor(subdivision / 2);
      const part = subdivision % 2;
      const label = document.createElement('button');
      label.type = 'button';
      label.className = 'accent-control';
      label.dataset.index = String(subdivision);
      label.textContent = part ? '&' : String(beat + 1);
      rhythmCounts.appendChild(label);
      const cell = document.createElement('div');
      cell.className = 'rhythm-cell';
      const symbol = document.createElement('button');
      symbol.type = 'button';
      symbol.className = `rhythm-symbol ${part ? 'offbeat' : 'beat'}`;
      symbol.dataset.beat = String(beat);
      cell.appendChild(symbol);
      rhythmGrid.appendChild(cell);
    }
  }
  if (globalRow) {
    for (let subdivision = 0; subdivision < PGBeatsPerMeasure * 2; subdivision++) {
      const cell = document.createElement('div');
      cell.className = 'note-cell';
      globalCells.push(cell);
      for (const edge of ['start', 'end']) {
        const handle = document.createElement('span');
        handle.className = `note-handle note-handle-${edge}`;
        handle.hidden = true;
        handle.setAttribute('aria-valuenow', '0');
        handle.addEventListener('pointerdown', event => {
          const degrees = (handle.dataset.degrees || '').split(',').filter(Boolean).map(Number);
          if (degrees.length) beginEdgeDrag(event, handle, edge, degrees, subdivision, globalCells);
        });
        cell.appendChild(handle);
      }
      globalRow.appendChild(cell);
    }
  }
  for (let degreeIndex = PGNoteDegrees.length - 1; degreeIndex >= 0; degreeIndex--) {
    const label = document.createElement('button');
    label.type = 'button';
    label.className = 'note-label';
    label.dataset.degreeIndex = String(degreeIndex);
    label.textContent = String(PGNoteDegrees[degreeIndex]);
    label.addEventListener('click', () => {
      progression.toggleDefaultNoteRow(degreeIndex);
      updateRhythm();
    });
    noteGrid.appendChild(label);
    for (let subdivision = 0; subdivision < PGBeatsPerMeasure * 2; subdivision++) {
      const cell = document.createElement('div');
      cell.className = 'note-cell';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'note-step';
      button.dataset.degreeIndex = String(degreeIndex);
      button.dataset.subdivision = String(subdivision);
      button.addEventListener('click', () => {
        progression.changeDefaultNote(degreeIndex, subdivision);
        updateRhythm();
      });
      cell.appendChild(button);
      noteCells[degreeIndex][subdivision] = cell;
      for (const edge of ['start', 'end']) {
        const handle = document.createElement('span');
        handle.className = `note-handle note-handle-${edge}`;
        handle.setAttribute('role', 'slider');
        handle.setAttribute('tabindex', '0');
        handle.setAttribute('aria-valuemin', '0');
        handle.setAttribute('aria-valuemax', '6');
        handle.hidden = true;
        handle.addEventListener('pointerdown', event =>
          beginEdgeDrag(event, handle, edge, [degreeIndex], subdivision, noteCells[degreeIndex]));
        handle.addEventListener('keydown', event => {
          if (!['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          const current = Number(handle.getAttribute('aria-valuenow'));
          const position = PGNoteTimingTicks.indexOf(current);
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? PGNoteTimingTicks.length - 1
            : Math.max(0, Math.min(PGNoteTimingTicks.length - 1,
              position + (['ArrowLeft', 'ArrowDown'].includes(event.key) ? -1 : 1)));
          if (progression.setDefaultNoteTiming(degreeIndex, subdivision, edge, PGNoteTimingTicks[next])) updateRhythm();
        });
        cell.appendChild(handle);
      }
      noteGrid.appendChild(cell);
    }
  }
  const rhythmButtons = dialog.querySelectorAll('.rhythm-symbol');
  const accentButtons = dialog.querySelectorAll('.accent-control');
  const noteButtons = dialog.querySelectorAll('.note-step');
  const noteRows = dialog.querySelectorAll('.note-label');
  const presetButtons = dialog.querySelectorAll('.accent-presets button');
  const chordPresetButtons = dialog.querySelectorAll('.chord-playing-presets button');
  const applyControls = document.getElementById('rhythm-apply-controls');
  const applyButton = document.getElementById('rhythm-apply');
  const preview = document.getElementById('rhythm-preview');
  let previewStartedPlayback = false;
  const currentTile = document.getElementById('rhythm-current-tile');
  const target = document.getElementById('rhythm-target');
  const scopes = dialog.querySelectorAll('input[name="rhythm-scope"]');
  const itemType = document.getElementById('rhythm-item-type');
  const updateItemType = () => {
    if (!itemType) return;
    const scope = dialog.querySelector('input[name="rhythm-scope"]:checked').value;
    const location = progression.selectedMeasureLocation();
    if (scope === 'all') {
      itemType.textContent = progression.title || 'Morceau';
    } else if (scope === 'section') {
      itemType.textContent = `Section ${progression.sections[progression.sectionIndex].name}`;
    } else if (!location) {
      itemType.textContent = 'Général';
    } else {
      const step = progression.sections[location.sectionIndex].steps[location.stepIndex];
      const chord = step ? formatMusicNotation(step.chord.getSlashName({ latin: engine.latin, bassMidi: step.midiNotes?.length ? Math.min(...step.midiNotes) : null })) : 'Silence';
      itemType.textContent = `Mesure ${location.stepIndex + 1} · ${chord}`;
    }
  };
  const updateCurrentTile = () => {
    const playingSequence = progression.isPlaying && !progression._previewStep && progression.currentStepIndex >= 0;
    const location = playingSequence
      ? { sectionIndex: progression.sectionIndex, stepIndex: progression.currentStepIndex }
      : progression.selectedMeasureLocation();
    if (progression.isPlaying && progression._previewStep && !progression.drumPreview &&
        !progression.selectedStepLocation()) {
      const chord = formatMusicNotation(progression._previewStep.chord.getSlashName({ latin: engine.latin, bassMidi: progression._previewStep.midiNotes?.length ? Math.min(...progression._previewStep.midiNotes) : null }));
      currentTile.textContent = `Préécoute · ${chord} (tonique)`;
    } else if (location) {
      const section = progression.sections[location.sectionIndex];
      const step = section.steps[location.stepIndex];
      const chord = step ? formatMusicNotation(step.chord.getSlashName({ latin: engine.latin, bassMidi: step.midiNotes?.length ? Math.min(...step.midiNotes) : null })) : 'Silence';
      currentTile.textContent = `${section.name} · Mesure ${location.stepIndex + 1} · ${chord}`;
    } else if (progression.isPlaying && progression.drumPreview) {
      currentTile.textContent = 'Préécoute · Batterie seule';
    } else {
      currentTile.textContent = 'Réglage général';
    }
  };
  const updateTarget = () => {
    updateItemType();
    const scope = dialog.querySelector('input[name="rhythm-scope"]:checked').value;
    const location = progression.selectedMeasureLocation();
    target.textContent = scope === 'measure'
      ? location ? '' : "Sélectionnez d'abord une mesure."
      : scope === 'section' ? `Section : ${progression.sections[progression.sectionIndex].name}` : 'Toutes les sections';
  };
  updateRhythm = () => {
    const segments = progression.defaultNoteSegments();
    for (const button of rhythmButtons) {
      const beat = Number(button.dataset.beat);
      const offbeat = button.classList.contains('offbeat');
      const subdivision = beat * 2 + Number(offbeat);
      const states = progression.defaultNoteStates || progression.defaultNoteMuted.some(Boolean)
        ? PGNoteDegrees.map((_, degree) => progression.defaultNoteState(degree, subdivision)) : null;
      const state = states && states.some(value => value !== states[0])
        ? null : states ? states[0] : (offbeat ? progression.defaultOffbeats : progression.defaultRhythm)[beat];
      button.textContent = state ? PGRhythmSymbols[state] : '≠';
      const label = `${offbeat ? 'Contretemps' : 'Temps'} ${beat + 1} : ${state ? PGRhythmLabels[state] : 'mixte'}`;
      button.setAttribute('aria-label', label);
      button.title = label;
    }
    for (const button of accentButtons) {
      const index = Number(button.dataset.index);
      const accented = progression.defaultAccents[index];
      const effect = accented ? 'accent' : progression.defaultArpeggios[index] ? 'arpeggio' : 'none';
      const label = `${Math.floor(index / 2) + 1}${index % 2 ? ' et' : ''} : ${
        effect === 'accent' ? 'accent' : effect === 'arpeggio' ? 'arpeggiato' : 'sans accent'}`;
      button.dataset.effect = effect;
      button.setAttribute('aria-pressed', String(effect !== 'none'));
      button.setAttribute('aria-label', label);
      button.title = `${label} · Clic : accent / arpeggiato / rien`;
    }
    for (const button of noteRows) {
      const degreeIndex = Number(button.dataset.degreeIndex);
      const enabled = !progression.defaultNoteMuted[degreeIndex];
      const label = `${enabled ? 'Désactiver' : 'Activer'} la ligne de la note ${PGNoteDegrees[degreeIndex]}`;
      button.setAttribute('aria-pressed', String(enabled));
      button.setAttribute('aria-label', label);
      button.title = label;
    }
    for (const button of noteButtons) {
      const degreeIndex = Number(button.dataset.degreeIndex);
      const subdivision = Number(button.dataset.subdivision);
      const state = progression.defaultNoteState(degreeIndex, subdivision);
      const active = state !== 'rest';
      const held = state === 'hold';
      const previous = subdivision > 0 ? progression.defaultNoteState(degreeIndex, subdivision - 1) : null;
      const continues = ['hit', 'hold'].includes(state) && subdivision + 1 < PGBeatsPerMeasure * 2 &&
        progression.defaultNoteState(degreeIndex, subdivision + 1) === 'hold';
      const description = { hit: 'frappée', staccato: 'staccato', hold: 'tenue', rest: 'silencieuse' }[state];
      const label = `Note ${PGNoteDegrees[degreeIndex]}, ${Math.floor(subdivision / 2) + 1}${subdivision % 2 ? ' et' : ''} : ${description}`;
      button.textContent = PGRhythmSymbols[state];
      const segment = segments.find(item => item.degree === degreeIndex &&
        item.start <= subdivision && item.end >= subdivision);
      const start = segment && segment.start === subdivision ? segment.startTick : 0;
      const end = segment && segment.end === subdivision ? segment.endTick : 6;
      button.style.setProperty('--note-start', `${start / 6 * 100}%`);
      button.style.setProperty('--note-end', `${end / 6 * 100}%`);
      const singleCell = segment && segment.start === segment.end;
      button.parentElement.style.setProperty('--note-handle-span', singleCell ? `${(end - start) / 12 * 100}%` : '100%');
      button.parentElement.classList.toggle('note-segment-narrow', singleCell && end - start <= 2);
      for (const edge of ['start', 'end']) {
        const handle = button.parentElement.querySelector(`.note-handle-${edge}`);
        const visible = segment && (edge === 'start'
          ? !segment.carried && segment.start === subdivision : segment.end === subdivision);
        handle.hidden = !visible;
        if (visible) {
          const tick = edge === 'start' ? segment.startTick : segment.endTick;
          const fraction = { 0: '0', 2: '1/3', 3: '1/2', 4: '2/3', 6: '1' }[tick];
          const acrossGap = segment.start !== segment.end;
          handle.style.left = acrossGap && edge === 'start' && tick === 6
            ? 'calc(100% + var(--note-cell-gap))'
            : acrossGap && edge === 'end' && tick === 0
              ? 'calc(0% - var(--note-cell-gap))' : `${tick / 6 * 100}%`;
          handle.setAttribute('aria-valuenow', String(tick));
          handle.setAttribute('aria-valuetext', `${fraction} de case`);
          handle.setAttribute('aria-label', `${edge === 'start' ? 'Début' : 'Fin'} du segment, note ${PGNoteDegrees[degreeIndex]}, case ${subdivision + 1}`);
          handle.title = `${edge === 'start' ? 'Début' : 'Fin'} : ${fraction} de case`;
        }
      }
      button.classList.toggle('note-held', held && ['hit', 'hold'].includes(previous));
      button.classList.toggle('note-continues', continues);
      button.setAttribute('aria-pressed', String(active));
      button.setAttribute('aria-label', label);
      button.title = label;
    }
    globalCells.forEach((cell, subdivision) => {
      for (const edge of ['start', 'end']) {
        const handle = cell.querySelector(`.note-handle-${edge}`);
        const matches = segments.filter(item => edge === 'start'
          ? !item.carried && item.start === subdivision : item.end === subdivision);
        handle.hidden = !matches.length;
        if (!matches.length) continue;
        const tick = edge === 'start' ? matches[0].startTick : matches[0].endTick;
        handle.style.left = `${tick / 6 * 100}%`;
        handle.dataset.degrees = matches.map(item => item.degree).join(',');
        handle.setAttribute('aria-valuenow', String(tick));
        handle.title = `${edge === 'start' ? 'Début' : 'Fin'} global de la case ${subdivision + 1}`;
      }
    });
    for (const button of presetButtons) {
      const preset = PGAccentPresets[button.dataset.preset];
      button.setAttribute('aria-pressed', String(!progression.defaultArpeggios.some(Boolean) &&
        progression.defaultAccents.every((accent, index) => accent === preset.includes(index))));
    }
    for (const button of chordPresetButtons) {
      const degree = progression.chordPlayingPresetDegree(button.dataset.chordPreset);
      const name = { pompe: 'Pompe', short: 'Courte', inverse: 'Inversée' }[button.dataset.chordPreset];
      const description = {
        pompe: 'Accord sur le temps, note isolée sur le contretemps, notes tenues',
        short: 'Accord sur le temps, note isolée sur le contretemps, staccato',
        inverse: 'Note isolée sur le temps, accord sur le contretemps, notes tenues'
      }[button.dataset.chordPreset];
      button.textContent = degree < 0 ? name : `${name} ${PGNoteDegrees[degree]}`;
      const label = degree < 0 ? name : `${name} : note ${PGNoteDegrees[degree]} isolée`;
      button.setAttribute('aria-pressed', String(degree >= 0));
      button.setAttribute('aria-label', `${label} : ${description}`);
      button.title = `${label} · ${description} · Clic : choisir la note isolée`;
    }
  };
  const update = () => {
    applyControls.hidden = progression.isPlaying;
    applyButton.hidden = progression.isPlaying;
    drumApply.hidden = progression.isPlaying;
    if (!progression.rhythmPreview) previewStartedPlayback = false;
    const previewActive = progression.isPlaying && progression.rhythmPreview;
    const previewLabel = previewActive
      ? (previewStartedPlayback ? 'Arrêter la préécoute' : 'Désactiver la préécoute') : 'Écouter le motif';
    preview.setAttribute('aria-pressed', String(previewActive));
    preview.setAttribute('aria-label', previewLabel);
    preview.title = previewLabel;
    preview.textContent = previewActive ? '■' : '▶';
    const drumPreviewActive = progression.isPlaying && progression.drumPreview;
    const drumPreviewLabel = drumPreviewActive ? 'Arrêter la préécoute batterie' : 'Écouter la batterie seule';
    drumPreview.setAttribute('aria-pressed', String(drumPreviewActive));
    drumPreview.setAttribute('aria-label', drumPreviewLabel);
    drumPreview.title = drumPreviewLabel;
    drumPreview.textContent = drumPreviewActive ? '■' : '▶';
    drumBpm.value = progression.drumBpm === null ? '' : String(progression.drumBpm);
    drumBpm.placeholder = `Général : ${progression.bpm}`;
    humanizer.checked = progression.humanizerEnabled;
    countIn.setAttribute('aria-pressed', String(progression.countInBeats > 0));
    humanizerAmount.value = String(progression.humanizerAmount);
    humanizerValue.textContent = `${progression.humanizerAmount} %`;
    updateCurrentTile();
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
  for (const button of chordPresetButtons) {
    button.addEventListener('click', () => {
      progression.setChordPlayingPreset(button.dataset.chordPreset);
      updateRhythm();
    });
  }
  for (const input of scopes) input.addEventListener('change', updateTarget);
  applyButton.addEventListener('click', () => {
    progression.applyRhythm(dialog.querySelector('input[name="rhythm-scope"]:checked').value);
  });
  const validDrumBpm = () => {
    if (!drumBpm.checkValidity()) {
      drumBpm.reportValidity();
      return false;
    }
    progression.drumBpm = drumBpm.value === '' ? null : Number(drumBpm.value);
    return true;
  };
  drumBpm.addEventListener('input', () => {
    if (drumBpm.validity.valid) progression.drumBpm = drumBpm.value === '' ? null : Number(drumBpm.value);
  });
  drumApply.addEventListener('click', () => {
    if (validDrumBpm()) progression.applyDrumSettings(dialog.querySelector('input[name="rhythm-scope"]:checked').value);
  });
  drumPreview.addEventListener('click', () => {
    if (progression.isPlaying && progression.drumPreview) {
      progression.stop();
    } else {
      if (!validDrumBpm()) return;
      if (progression.isPlaying) progression.stop();
      if (piano.midiOutput.setDrumPreview(true)) progression.playDrumPreview();
    }
    update();
  });
  preview.addEventListener('click', () => {
    if (progression.isPlaying && progression.rhythmPreview) {
      progression.rhythmPreview = false;
      if (previewStartedPlayback) progression.stop();
      previewStartedPlayback = false;
    } else {
      if (progression.isPlaying && progression.drumPreview) progression.stop();
      if (!progression.isPlaying) {
        if (progression.playRhythmPreview(degreesGrid.showSevenths)) previewStartedPlayback = true;
        else {
          progression.rhythmPreview = false;
          window.alert(progression.statusHint);
        }
      } else progression.rhythmPreview = true;
    }
    update();
  });
  countIn.addEventListener('click', () => {
    progression.countInBeats = progression.countInBeats > 0 ? 0 : PGCountInBeats;
    countIn.setAttribute('aria-pressed', String(progression.countInBeats > 0));
  });
  progression.onBeat = () => {
    if (dialog.open) updateCurrentTile();
  };
  piano.onRhythmOutputChange = () => {
    if (progression.drumPreview && (piano.midiOutput.muted || !piano.midiOutput.drumPreviewEnabled)) {
      progression.stop();
    }
    if (dialog.open) update();
    else updateDrums();
  };
  piano.onRhythmPlaybackStop = () => { if (dialog.open) update(); };
  for (const [id, navigate, direction] of [
    ['rhythm-prev-section', 'navigateSection', -1], ['rhythm-prev-tile', 'navigateMeasure', -1],
    ['rhythm-next-tile', 'navigateMeasure', 1], ['rhythm-next-section', 'navigateSection', 1]]) {
    const button = document.getElementById(id);
    if (!button) continue;
    button.addEventListener('click', () => {
      if (progression.isPlaying || !progression[navigate](direction)) return;
      progression.loadCurrentStepRhythm();
      progression.loadCurrentDrumSettings();
      update();
      redraw();
    });
  }
  const changeHumanizer = () => {
    progression.setHumanizer(humanizer.checked, Number(humanizerAmount.value));
    humanizerValue.textContent = `${progression.humanizerAmount} %`;
  };
  humanizer.addEventListener('change', changeHumanizer);
  humanizerAmount.addEventListener('input', changeHumanizer);
  piano.onRhythmSettings = () => {
    piano._setPianoZoneHover(false);
    if (!dialog.open) {
      progression.loadCurrentStepRhythm();
      progression.loadCurrentDrumSettings();
    }
    update();
    if (!dialog.open) dialog.showModal();
  };
  update();
}

function _settingsOpen() {
  return Boolean(document.querySelector('#midi-settings[open], #rhythm-settings[open]'));
}

function windowResized() {
  _invalidateStaticLayer();
  _invalidatePianoLayer();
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
  _applyInstrumentLayout();
  modalWheel.lockRotation = savedLocks.r;
  modalWheel.lockRoot = savedLocks.k;
  modalWheel.lockMode = savedLocks.m;

  redraw();
}

function _applyInstrumentLayout() {
  piano._finishScrollTransition();
  const instrumentLayout = PianoComponent.defaultHorizontalLayout();
  piano.x = instrumentLayout.x;
  piano.y = ry(PNY);
  piano.width = instrumentLayout.width;
  piano.height = ry(PNH);
  piano._setPianoZoneHover(false);
  piano._buildKeys();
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
  degreesGrid.compact = modalWheel.focus && !piano.maximized;
  degreesGrid.columnX = x;
  degreesGrid.columnW = w;
  // En mode max, les infos occupent la place libérée par la roue (haut à gauche)
  const areaW = degreesGrid._bounds().x - rx(DGX) - rx(MWFocusColumnGap);
  monitor.area = progression.maximized && areaW > rx(10)
    ? { x: rx(DGX), y: ry(MWMaxInfoY), w: areaW }
    : null;
}

const perfHud = { visible: false, last: 0, fps: 0, frameMs: 0, parts: {} };

// Pendant la lecture, la grille et la roue (statiques) sont figées dans un calque rejoué à chaque frame
const staticLayer = { canvas: null, valid: false, key: '', time: 0 };

function _invalidateStaticLayer() {
  staticLayer.valid = false;
}

function _drawBackgroundBrand() {
  push();
  noStroke();
  textFont(AppFontFamily);
  textAlign(CENTER, TOP);
  if (AppCanvasBg === '#ff00ff' || AppCanvasBg === '#00b140') {
    fill(255, 220);
    textStyle(NORMAL);
    textSize(Math.min(24, height * DGY / 100));
    const label = 'MTW - Music Theory Workshop - by seereal10';
    fitTextToWidth(label, width * 0.96);
    text(label, width / 2, 1);
  } else {
    const rgb = [1, 3, 5].map(offset => parseInt(AppCanvasBg.slice(offset, offset + 2), 16));
    const lightBackground = rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 150;
    const centerX = progression.x + progression.width / 2;
    fill(lightBackground ? 0 : 255, 48);
    textStyle(BOLD);
    textSize(Math.min(progression.width * 0.48, height * 0.155));
    fitTextToWidth('MTW', progression.width * 0.96);
    text('MTW', centerX, height * 0.41);
    textSize(Math.min(progression.width * 0.08, height * 0.035));
    fitTextToWidth('Music Theory Workshop', progression.width * 0.96);
    text('Music Theory Workshop', centerX, height * 0.57);
    textStyle(NORMAL);
    textSize(Math.min(progression.width * 0.045, height * 0.022));
    text('by seereal10', centerX, height * 0.61);
  }
  pop();
}

function _drawStaticLayer() {
  const cnv = drawingContext.canvas;
  const key = `${cnv.width}x${cnv.height}|${progression.maximized}|${piano.maximized}|${mouseX}|${mouseY}|${mouseIsPressed}`;
  const reusable = progression.isPlaying && staticLayer.valid && staticLayer.key === key
    && staticLayer.canvas && staticLayer.canvas.width === cnv.width && staticLayer.canvas.height === cnv.height
    && performance.now() - staticLayer.time < PGStaticLayerMaxAgeMs;
  if (reusable) {
    drawingContext.save();
    drawingContext.setTransform(1, 0, 0, 1, 0, 0);
    drawingContext.drawImage(staticLayer.canvas, 0, 0);
    drawingContext.restore();
    perfHud.parts.grille = 0;
    perfHud.parts.roue = 0;
    return;
  }
  background(AppCanvasBg);
  _drawBackgroundBrand();
  _timed('grille', () => degreesGrid.draw());
  if (!progression.maximized && !piano.maximized) _timed('roue', () => modalWheel.draw());
  if (!progression.isPlaying) { staticLayer.valid = false; return; }
  staticLayer.canvas ??= document.createElement('canvas');
  staticLayer.canvas.width = cnv.width;
  staticLayer.canvas.height = cnv.height;
  staticLayer.canvas.getContext('2d').drawImage(cnv, 0, 0);
  Object.assign(staticLayer, { valid: true, key, time: performance.now() });
}

const pianoLayer = { canvas: null, valid: false, key: '', time: 0, top: 0 };

function _invalidatePianoLayer() {
  pianoLayer.valid = false;
}

// Le piano (touches, boutons, statut) occupe une bande horizontale sous la progression
function _drawPianoLayer() {
  if (progression.isPlaying) piano._finishScrollTransition(false);
  const cnv = drawingContext.canvas;
  const density = pixelDensity();
  const top = Math.max(0, Math.floor((piano.y - ry(PNHoldBtnH) - ry(0.8) - 4) * density));
  const key = `${cnv.width}x${cnv.height}|${top}|${mouseX}|${mouseY}|${mouseIsPressed}`;
  const cacheable = progression.isPlaying && !progression.maximized && !piano.maximized;
  const reusable = cacheable && pianoLayer.valid && pianoLayer.key === key
    && performance.now() - pianoLayer.time < PGStaticLayerMaxAgeMs;
  if (reusable) {
    drawingContext.save();
    drawingContext.setTransform(1, 0, 0, 1, 0, 0);
    drawingContext.drawImage(pianoLayer.canvas, 0, top);
    drawingContext.restore();
    perfHud.parts.piano = 0;
    return;
  }
  _timed('piano', () => piano.draw());
  piano._paintScrollTransition();
  const flashing = piano._anim && [...piano._anim.values()].some(anim => anim.flash > 0);
  if (!cacheable || flashing) { pianoLayer.valid = false; return; }
  pianoLayer.canvas ??= document.createElement('canvas');
  pianoLayer.canvas.width = cnv.width;
  pianoLayer.canvas.height = cnv.height - top;
  pianoLayer.canvas.getContext('2d').drawImage(cnv, 0, top, cnv.width, cnv.height - top, 0, 0, cnv.width, cnv.height - top);
  Object.assign(pianoLayer, { valid: true, key, time: performance.now() });
}

function _timed(name, fn) {
  const start = performance.now();
  fn();
  perfHud.parts[name] = performance.now() - start;
}

function _drawPerfHud() {
  const lines = [
    `FPS ${perfHud.fps.toFixed(0)}  ·  frame ${perfHud.frameMs.toFixed(1)} ms`,
    ...Object.entries(perfHud.parts).map(([name, ms]) => `${name.padEnd(12)} ${ms.toFixed(1)} ms`)
  ];
  push();
  textFont('monospace');
  textStyle(NORMAL);
  textSize(12);
  textAlign(LEFT, TOP);
  const w = Math.max(...lines.map(line => textWidth(line))) + 16;
  const h = lines.length * 16 + 12;
  noStroke();
  fill(0, 0, 0, 200);
  rect(8, 8, w, h, 6);
  fill(perfHud.frameMs > 16.7 ? '#ff6b6b' : '#7CFC9A');
  text(lines[0], 16, 14);
  fill(AppTextPrimary);
  lines.slice(1).forEach((line, i) => text(line, 16, 30 + i * 16));
  pop();
}

function draw() {
  const frameStart = performance.now();
  if (perfHud.last) {
    const dt = frameStart - perfHud.last;
    perfHud.fps = perfHud.fps ? perfHud.fps * 0.9 + (1000 / dt) * 0.1 : 1000 / dt;
  }
  perfHud.last = frameStart;
  _applyRightColumn();
  _drawStaticLayer();
  if (!piano.maximized) _timed('progression', () => progression.draw());
  _drawPianoLayer();
  if (!piano.maximized && (!progression.maximized || monitor.area)) _timed('moniteur', () => monitor.draw());
  degreesGrid.drawZoomedCard();
  if (!piano.maximized) progression.drawDragPreview(degreesGrid);
  if (progression.countInBeat > 0) {
    push();
    noStroke();
    fill(0, 0, 0, 150);
    rect(0, 0, width, height);
    fill(AppTextPrimary);
    textStyle(BOLD);
    textSize(Math.min(width, height) * 0.4);
    textAlign(CENTER, CENTER);
    text(String(progression.countInBeat), width / 2, height / 2);
    pop();
  }
  perfHud.frameMs = performance.now() - frameStart;
  if (perfHud.visible) _drawPerfHud();
}

function mousePressed(event) {
  if (event.target?.id === 'app-help') return;
  if (_settingsOpen()) return;
  if (piano && event.pointerType === 'touch') piano._setPianoZoneHover(false);
  degreesGrid.compact = modalWheel.focus && !piano.maximized;
  const outsideSequencer = !progression.containsPoint(mouseX, mouseY);
  const deselectOnEmptyClick = degreesGrid.zoomedCard && !degreesGrid.containsPoint(mouseX, mouseY)
    && !piano._holdActive();
  const gridAction = degreesGrid.handleMousePressed(mouseX, mouseY);
  if (gridAction) {
    if (gridAction.shapeDirection) {
      const zone = piano.selectGuitarCagedZone(gridAction.chord, gridAction.shapeDirection);
      if (!zone) {
        window.alert("Aucune position CAGED complète n'est disponible avec les cordes actives.");
        return;
      }
      const choice = piano.gridChordVoicings(gridAction.chord)[0];
      if (!choice) {
        window.alert("Aucune note de l'accord n'est disponible dans cette position.");
        return;
      }
      degreesGrid.inversionSelections.delete(gridAction.card.selectionKey);
      degreesGrid._setCardInversion(gridAction.card, choice);
      progression.clearSelection();
      engine.clearNotes();
      for (const midi of choice.notes) engine.noteOn(midi);
      engine.selectGridChord(gridAction.card.chord);
      _invalidateStaticLayer();
      redraw();
      return;
    }
    if (gridAction.inversionChanged) {
      if (gridAction.card === degreesGrid.zoomedCard || piano.mode === 'guitar') {
        progression.clearSelection();
        engine.clearNotes();
        for (const midi of gridAction.card.voicing) engine.noteOn(midi);
        engine.selectGridChord(gridAction.chord);
      }
      _invalidateStaticLayer();
      redraw();
      return;
    }
    progression.clearSelection();
    if (gridAction.chord) {
      const selected = gridAction.card === degreesGrid.zoomedCard;
      if (!selected && gridAction.card.voicing && !gridAction.card.voicing.length) {
        window.alert(piano.mode === 'guitar'
          ? "Aucune note de l'accord n'est disponible dans la zone active."
          : "Aucun renversement complet n'est possible dans la zone active.");
        return;
      }
      if (!selected) engine.clearNotes();
      let voiced = selected
        ? Array.from(engine.activeNotes.keys()).filter(note => typeof note === 'number').sort((a, b) => a - b)
        : gridAction.card.voicing ?? piano.voiceChord(gridAction.chord, { rootPosition: engine.currentScale.type === 'pentatonic' });
      if (!voiced.length) {
        let prevMidi = -1;
        voiced = gridAction.chord.notes.map(note => {
          let midi = 60 + note.pc;
          if (midi <= prevMidi) midi += 12;
          prevMidi = midi;
          return midi;
        });
      }
      if (!selected) {
        for (const midi of voiced) engine.noteOn(midi);
        if (gridAction.card.voicing || piano.mode === 'guitar' || engine.currentScale.type === 'pentatonic') engine.selectGridChord(gridAction.chord);
      }
      if (!piano.maximized) {
        progression.startExternalDrag(gridAction.chord, gridAction.card, gridAction.zoom, mouseX, mouseY, voiced);
        progression.draggedPayload.deselectOnClick = selected;
      } else if (selected) {
        piano.velocities.clear();
        engine.clearNotes();
      }
      redraw();
    }
    return;
  }

  if (piano.maximized) {
    if (!piano.handleMousePressed(mouseX, mouseY, event.button) && deselectOnEmptyClick) {
      piano.velocities.clear();
      engine.clearNotes();
    }
    return;
  }
  if (progression.handleMousePressed(mouseX, mouseY, event.button)) return;
  const previousFocus = modalWheel.focus;
  if (!progression.maximized && modalWheel.handleMousePressed(mouseX, mouseY, event.button)) {
    if (outsideSequencer) progression.clearSelection();
    if (modalWheel.focus !== previousFocus && width !== _canvasWidth(modalWheel.focus)) windowResized();
    return;
  }
  // Un clic sur une commande (piano, roue, séquenceur) conserve la sélection ; seul un clic dans le vide la retire
  if (!piano.handleMousePressed(mouseX, mouseY, event.button) && deselectOnEmptyClick) {
    piano.velocities.clear();
    engine.clearNotes();
  }
  // Le bouton de réglages du piano ouvre le panneau sur la sélection courante : on la conserve alors.
  if (outsideSequencer && !_settingsOpen()) progression.clearSelection();
}

function mouseMoved(event) {
  if (_settingsOpen()) return;
  if (piano) piano.handleMouseMoved(mouseX, mouseY, event.pointerType !== 'touch');
}

function mouseWheel(event) {
  if (_settingsOpen()) return;
  if (piano.maximized) return;
  if (progression.handleMouseWheel(mouseX, mouseY, event.delta)) return false;
}

function mouseDragged() {
  if (_settingsOpen()) return;
  if (piano) piano._setPianoZoneHover(false);
  if (!piano.maximized && progression.draggedPayload) { progression.handleMouseDragged(mouseX, mouseY); redraw(); return; }
  piano.handleMouseDragged(mouseX, mouseY);
}

function mouseReleased(event) {
  if (event.target?.id === 'app-help') return;
  if (_settingsOpen()) return;
  const drag = piano.maximized ? null : progression.draggedPayload;
  const deselectGrid = drag?.source === 'grid' && drag.deselectOnClick && !drag.moved
    && Math.hypot(mouseX - drag.startX, mouseY - drag.startY) < PGDragThreshold;
  const onProgression = !piano.maximized && progression.handleMouseReleased(mouseX, mouseY);
  if (deselectGrid && !onProgression) {
    piano.velocities.clear();
    engine.clearNotes();
  }
  // Si on relâche sur une tuile de progression (et pas en hold), arrêter les notes
  if (onProgression && piano && !piano._holdActive()) {
    piano.velocities.clear();
    engine.clearNotes();
  }
  piano.handleMouseReleased();
  piano.handleMouseMoved(mouseX, mouseY, event.pointerType !== 'touch');
}

function keyPressed(event) {
  if (event?.target?.id === 'app-help') return;
  _invalidatePianoLayer();
  if (_settingsOpen()) return;
  if (key === 'i' || key === 'I') { perfHud.visible = !perfHud.visible; redraw(); return false; }
  if (key === 'J') { engine.setJazzRecognition(!engine.jazzRecognition); redraw(); return false; }
  if (key === 'D') { engine.cycleDotMode(); redraw(); return false; }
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
  if (event.target?.id === 'app-help' && !piano.keyboardNotes.has(event.key.toLowerCase())) return;
  if (_settingsOpen() && event.key.toLowerCase() !== 'shift'
      && !piano.keyboardNotes.has(event.key.toLowerCase())) return;
  piano.handleKeyReleased(event.key);
}
