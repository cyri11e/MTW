let engine;
let degreesGrid;
let modalWheel;
let progression;
let piano;
let monitor;

function _buildResponsiveComponents() {
  modalWheel = new ModalWheelComponent(engine, {
    x: rx(MWCenterX),
    y: ry(MWCenterY),
    radius: ry(MWRadius)
  });

  progression = new ProgressionComponent(engine, {
    x: rx(PGX),
    y: ry(PGY),
    width: rx(PGW),
    height: ry(PGH),
    maxSlots: PGMaxSlots
  });
  progression.bpm = PGDefaultBpm;

  piano = new PianoComponent(engine, {
    x: rx(PNX),
    y: ry(PNY),
    width: rx(PNW),
    height: ry(PNH),
    startMidi: PNStartMidi,
    octaves: PNOctaves
  });

  piano.onSustainPedal = () => progression.captureCurrentChord();
}

function setup() {
  const w = Math.max(AppMinW, windowWidth);
  const h = Math.max(AppMinH, windowHeight);
  const cnv = createCanvas(w, h);
  cnv.elt.oncontextmenu = () => false;
  textFont(AppFontFamily);

  engine = new MusicEngine();
  engine.latin = AppDefaultLatin;

  degreesGrid = new DegreesGridComponent(engine);
  monitor = new HarmonyMonitorComponent(engine);
  _buildResponsiveComponents();

  engine.subscribe(() => {
    if (!progression.isPlaying) redraw();
  });
  noLoop();
}

function windowResized() {
  const w = Math.max(AppMinW, windowWidth);
  const h = Math.max(AppMinH, windowHeight);
  resizeCanvas(w, h);

  // Conserve les accords de la progression et les verrous de la roue lors du redimensionnement
  const savedSteps = progression.steps;
  const savedBpm = progression.bpm;
  const savedLocks = { r: modalWheel.lockRotation, k: modalWheel.lockRoot, m: modalWheel.lockMode };

  _buildResponsiveComponents();

  progression.steps = savedSteps;
  progression.bpm = savedBpm;
  modalWheel.lockRotation = savedLocks.r;
  modalWheel.lockRoot = savedLocks.k;
  modalWheel.lockMode = savedLocks.m;

  redraw();
}

function draw() {
  background(AppCanvasBg);

  drawHeader();
  degreesGrid.draw();
  modalWheel.draw();
  progression.draw();
  piano.draw();
  monitor.draw();
}

function drawHeader() {
  const hx = rx(AppHeaderX);
  const hy = ry(AppHeaderY);
  const btnW = rx(AppLangBtnW);
  const btnH = ry(AppLangBtnH);
  const btnX = width - hx - btnW;

  fill(AppTextPrimary);
  textSize(rf(AppHeaderTitleFont));
  textStyle(BOLD);
  textAlign(LEFT, CENTER);
  text("Atelier Théorie Musicale", hx, hy + btnH / 2);

  fill(AppPanelBg);
  stroke(AppPanelBorder);
  rect(btnX, hy, btnW, btnH, ry(AppPanelRadius));
  noStroke();
  fill(AppTextSecondary);
  textSize(rf(AppLangBtnFont));
  textAlign(CENTER, CENTER);
  text(`Notation : ${engine.latin ? 'Latin (Do Ré)' : 'Lettres (C D)'}`, btnX + btnW / 2, hy + btnH / 2);
}
function mousePressed() {
  const hx = rx(AppHeaderX);
  const hy = ry(AppHeaderY);
  const btnW = rx(AppLangBtnW);
  const btnH = ry(AppLangBtnH);
  const btnX = width - hx - btnW;

  // 1. Bascule Notation
  if (mouseX >= btnX && mouseX <= btnX + btnW && mouseY >= hy && mouseY <= hy + btnH) {
    engine.setLatin(!engine.latin);
    return;
  }

  // 2. Grille 12 degrés
  const gridAction = degreesGrid.handleMousePressed(mouseX, mouseY);
  if (gridAction) {
    if (gridAction.chord) {
      engine.clearNotes();
      let baseOctave = 4;
      let prevMidi = -1;
      for (let note of gridAction.chord.notes) {
        let midi = (baseOctave + 1) * 12 + note.pc;
        if (midi <= prevMidi) midi += 12;
        prevMidi = midi;
        engine.noteOn(midi);
      }
      progression.startExternalDrag(gridAction.chord);
      redraw();
    }
    return;
  }

  // 3. Moniteur harmonique
  if (monitor.handleMousePressed(mouseX, mouseY)) return;

  // 4. Autres composants
  if (progression.handleMousePressed(mouseX, mouseY, mouseButton)) return;
  if (modalWheel.handleMousePressed(mouseX, mouseY, mouseButton)) return;
  piano.handleMousePressed(mouseX, mouseY);
}

function mouseDragged() {
  if (progression.draggedPayload) {
    redraw();
    return;
  }
  piano.handleMouseDragged(mouseX, mouseY);
}

function mouseReleased() {
  progression.handleMouseReleased(mouseX, mouseY);
  piano.handleMouseReleased();
}

function keyPressed() {
  if (key === ' ') {
    progression.captureCurrentChord();
    return false;
  }
  if (key === 'Enter' || key.toLowerCase() === 'p') {
    progression.togglePlay();
    return false;
  }
  if (key === '+' || key === '=') {
    progression.setBpm(progression.bpm + PGBpmStep);
    return false;
  }
  if (key === '-') {
    progression.setBpm(progression.bpm - PGBpmStep);
    return false;
  }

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
    const max = TheoryData.SCALES[type].degrees.length;
    const nextMode = (((sc.type === 'custom' ? 1 : sc.mode) - 1 + (key === 'ArrowUp' ? 1 : -1) + max) % max) + 1;
    engine.setScale(sc.root.getName({ latin: false, forcedNote: sc.rootLetter }), type, nextMode);
    return false;
  }

  piano.handleKeyPressed(key);
}

function keyReleased() {
  piano.handleKeyReleased(key);
}
