class Scale {
  /**
   * Constructeur générique : prend une tonique et une collection d'intervalles (ou de Notes)
   * @param {Note|string} root - Tonique
   * @param {Interval[]} intervals - Liste d'intervalles depuis la tonique
   * @param {object} options - { rootLetter, type, mode, modeLabel }
   */
  constructor(root, intervals, options = {}) {
    this.root = typeof root === 'string' ? Note.fromName(root) : root;

    // Mémorise la lettre de départ de la tonique
    if (options.rootLetter) {
      this.rootLetter = options.rootLetter;
    } else if (typeof root === 'string') {
      const match = root.trim().match(/^(Do|Ré|Re|Mi|Fa|Sol|La|Si|[A-Ga-g])/i);
      this.rootLetter = match ? TheoryData.parseLetter(match[1]) : this.root.getSpelling().letter;
    } else {
      this.rootLetter = this.root.getSpelling().letter;
    }


    // Trie et dédoublonne les intervalles (en commençant par 0)
    this.intervals = intervals;

    // Signatures en degrés humains (si les degrés sont définis, sinon calculés)
    this.degrees = this.intervals.map(int => int.toDegree() || this._guessDegree(int.semitones));

    // Génération de la collection de Note
    this.notes = this._buildNotes();

    // Auto-reconnaissance dans TheoryData.SCALES (si non fourni explicitement)
    const identified = options.modeLabel ? options : Scale.identify(this.intervals.map(i => i.semitones));
    this.type = identified.type || 'custom';
    this.mode = identified.mode || null;
    this.modeLabel = identified.modeLabel || 'Gamme personnalisée';
  }

  // =========================================================================
  // 4 FAÇONS DE CRÉER UNE GAMME
  // =========================================================================

  // 1. Depuis un nom connu dans TheoryData.SCALES (ex: Scale.fromName("Sol", "major", 1))
  static fromName(root, type = 'major', mode = 1) {
    const cleanType = TheoryData.normalize(type);
    const scaleDef = TheoryData.SCALES[cleanType];
    if (!scaleDef) throw new Error(`Type de gamme inconnu : ${type}`);

    const maxModes = scaleDef.degrees.length;
    if (mode < 1 || mode > maxModes) {
      throw new Error(`Mode invalide (${mode}) pour ${type} (1 à ${maxModes})`);
    }

    const baseIntervals = scaleDef.degrees.map(d => Interval.fromDegree(d));
    const idx = mode - 1;
    const offsetInt = baseIntervals[idx];

    const rotatedIntervals = baseIntervals.map((_, i) => {
      const current = baseIntervals[(i + idx) % maxModes];
      const semitones = (current.semitones - offsetInt.semitones + 12) % 12;
      const degree = ((current.degree - offsetInt.degree + 7) % 7) + 1;
      return new Interval(semitones, degree);
    });

    return new Scale(root, rotatedIntervals, {
      type: cleanType,
      mode,
      modeLabel: scaleDef.modes[idx]
    });
  }

  // 2. Depuis une liste de degrés personnalisés (ex: ['1', 'b2', '3', '4', '5', 'b6', '7'])
  static fromDegrees(root, degreeList) {
    const intervals = degreeList.map(d => Interval.fromDegree(d));
    return new Scale(root, intervals);
  }

  // 3. Depuis une liste de Notes ou de noms de notes (la 1ère note est la tonique)
  static fromNotes(noteList) {
    if (!noteList || noteList.length === 0) throw new Error("Liste de notes vide");

    const parsedNotes = noteList.map(n => typeof n === 'string' ? Note.fromName(n) : n);
    const root = parsedNotes;
    const firstStr = typeof noteList === 'string' ? noteList : null;

    // Calcul des intervalles entre la 1ère note et chacune des suivantes
    const intervals = noteList.map((rawNote, i) => {
      if (i === 0) return new Interval(0, 1);
      // Si c'est du texte ("Fa#"), Interval.between mesure le degré exact (ex: 4A vs 5d)
      if (typeof noteList === 'string' && typeof rawNote === 'string') {
        return Interval.between(noteList, rawNote);
      }
      const semis = (parsedNotes[i].pc - root.pc + 12) % 12;
      return new Interval(semis, null);
    });

    return new Scale(root, intervals, {
      rootLetter: firstStr ? TheoryData.parseLetter(firstStr.match(/^(Do|Ré|Re|Mi|Fa|Sol|La|Si|[A-Ga-g])/i)) : undefined
    });
  }

  // 4. Depuis une liste de Pitch Classes (ex:)
  static fromPitchClasses(pcList) {
    if (!pcList || pcList.length === 0) throw new Error("Liste de PC vide");
    const uniquePcs = [...new Set(pcList.map(pc => ((pc % 12) + 12) % 12))];
    const root = Note.fromPC(uniquePcs.at(0));
    const intervals = uniquePcs.map(pc => new Interval((pc - root.pc + 12) % 12, null));

    return new Scale(root, intervals);
  }




  // =========================================================================
  // AUTO-RECONNAISSANCE D'UNE GAMME PAR SES DEMI-TONS
  // =========================================================================

  static identify(targetSemitones) {
    const normalizedTarget = [...new Set(targetSemitones.map(s => ((s % 12) + 12) % 12))].sort((a, b) => a - b);

    for (const [type, scaleDef] of Object.entries(TheoryData.SCALES)) {
      const baseSemis = scaleDef.degrees.map(d => Interval.fromDegree(d).semitones);
      if (baseSemis.length !== normalizedTarget.length) continue;

      // Teste chaque rotation (mode 1..N) de cette gamme
      for (let modeIdx = 0; modeIdx < baseSemis.length; modeIdx++) {
        const offset = baseSemis[modeIdx];
        const rotated = baseSemis
          .map((_, i) => (baseSemis[(i + modeIdx) % baseSemis.length] - offset + 12) % 12)
          .sort((a, b) => a - b);

        if (rotated.every((val, idx) => val === normalizedTarget[idx])) {
          return {
            type,
            mode: modeIdx + 1,
            modeLabel: scaleDef.modes[modeIdx]
          };
        }
      }
    }

    return { type: 'custom', mode: null, modeLabel: 'Gamme personnalisée' };
  }

  // =========================================================================
  // MÉTHODES INTERNES & D'AFFICHAGE
  // =========================================================================

  _guessDegree(semitones) {
    const majorRef = TheoryData.SCALES.major.degrees.map(d => Interval.fromDegree(d).semitones);
    const idx = majorRef.findIndex(m => Math.abs(m - semitones) <= 1);
    return new Interval(semitones, (idx !== -1 ? idx : 0) + 1).toDegree();
  }


  _buildNotes() {
    return this.intervals.map(interval => {
      if (interval.degree !== null) {
        const { note, forcedNote } = interval.transpose(this.root, { forcedNote: this.rootLetter });
        note.forcedNote = forcedNote;
        return note;
      }
      // Si l'intervalle n'a pas de degré diatonique (ex: depuis PC bruts), simple transposition
      const pc = (this.root.pc + interval.semitones) % 12;
      const note = new Note(pc, this.root.octave);
      note.forcedNote = null;
      return note;
    });
  }

  getNoteNames({ latin = true, includeOctave = false } = {}) {
    const preferFlats = this.getSignature().type === 'b';
    return this.notes.map(note =>
      note.getName({
        latin,
        preferFlats,
        forcedNote: note.forcedNote,
        includeOctave
      })
    );
  }

  getSignature() {
    let sharps = 0;
    let flats = 0;

    for (const note of this.notes) {
      const sp = note.getSpelling({ forcedNote: note.forcedNote });
      if (sp.alteration > 0) sharps += sp.alteration;
      if (sp.alteration < 0) flats += Math.abs(sp.alteration);
    }

    if (sharps > 0 && flats === 0) return { count: sharps, type: '#', label: `${sharps}#` };
    if (flats > 0 && sharps === 0) return { count: flats, type: 'b', label: `${flats}b` };
    return { count: 0, type: '', label: '0' };
  }

  contains(noteOrPc) {
    const pc = typeof noteOrPc === 'number' ? ((noteOrPc % 12) + 12) % 12 : noteOrPc.pc;
    return this.notes.some(n => n.pc === pc);
  }
    spellNote(noteOrPc, { latin = true, includeOctave = false, direction = null } = {}) {
    const note = typeof noteOrPc === 'number' ? Note.fromPC(noteOrPc) : noteOrPc;

    // 1. Si la note est dans la gamme -> orthographe exacte de la gamme
    const inScale = this.notes.find(n => n.pc === note.pc);
    if (inScale) {
      return note.getName({
        latin,
        forcedNote: inScale.forcedNote,
        includeOctave
      });
    }

    // 2. Si hors gamme avec sens de mouvement précisé
    if (direction === 'up') return note.getName({ latin, preferFlats: false, includeOctave });
    if (direction === 'down') return note.getName({ latin, preferFlats: true, includeOctave });

    // 3. Sinon, raisonnement harmonique par rapport à la tonique (b2, b3, #4, b6, b7)
    const intervalFromRoot = (note.pc - this.root.pc + 12) % 12;
    const harmonicDegrees = {
      1: 'b2', 2: '2', 3: 'b3', 4: '3', 5: '4', 6: '#4',
      7: '5', 8: 'b6', 9: '6', 10: 'b7', 11: '7'
    };

    const deg = harmonicDegrees[intervalFromRoot];
    if (deg) {
      const targetInt = Interval.fromDegree(deg);
      const { forcedNote } = targetInt.transpose(this.root, { forcedNote: this.rootLetter });
      const sp = note.getSpelling({ forcedNote });

      if (Math.abs(sp.alteration) <= 1) {
        return note.getName({ latin, forcedNote, includeOctave });
      }
    }

    const preferFlats = this.getSignature().type === 'b';
    return note.getName({ latin, preferFlats, includeOctave });
  }


    /**
   * Harmonise la gamme en accords de trois ou quatre sons.
   * @param {boolean} includeSevenths - false = trois sons, true = quatre sons si possible
   * @returns {Array<{ degreeNumber: number, degreeLabel: string, roman: string, chord: Chord }>}
   */
  harmonize(includeSevenths = false) {
    const len = this.notes.length;
    if (len < 5) return []; // Nécessite au moins une gamme pentatonique ou heptatonique

    const stepIndices = includeSevenths ? Array.of(0, 2, 4, 6) : Array.of(0, 2, 4);

    return this.notes.map((rootNote, i) => {
      let chord;
      if (this.type === 'pentatonic') {
        const findChord = (types, omitFifth = false) => {
          for (const type of types) {
            const candidate = omitFifth ? Chord.withoutFifth(rootNote, type) : Chord.fromName(rootNote, type);
            if (candidate.notes.every(note => this.contains(note))) return candidate;
          }
          return null;
        };
        const three = () => findChord(['maj', 'min', 'dim', 'aug', 'sus2', 'sus4'])
          || findChord(['min7', 'dom7', 'maj7', 'maj6', 'min6'], true);
        chord = includeSevenths
          ? findChord(['add9', 'minadd9', 'maj7', 'min7', 'dom7', 'm7b5', 'dim7', 'maj6', 'min6'])
            || findChord(['maj69', 'min69', 'maj9', 'min9', 'dom9', 'min11'], true)
            || three()
          : three();
        if (!chord) return null;
      } else {
        const stackNotes = stepIndices.map(offset => {
          const target = this.notes.at((i + offset) % len);
          return Note.fromPC(target.pc);
        });
        const detected = Chord.detect(stackNotes, this);
        chord = detected.find(c => c.root.pc === rootNote.pc) || new Chord(rootNote, stackNotes.map(n => Interval.between(rootNote, n)), { rootLetter: rootNote.forcedNote });
      }

      // Force l'orthographe exacte de la gamme sur l'accord harmonisé
      chord.rootLetter = rootNote.forcedNote;
      chord.notes = chord._buildNotes();

      const degreeLabel = this.degrees.at(i); // ex: '1', '2', 'b3', '#4', 'b7'
      const roman = this._formatRoman(degreeLabel, chord);

      return {
        degreeNumber: i + 1,
        degreeLabel, // Degré altéré brut (ex: "b3", "b7")
        roman,       // Notation Hooktheory (ex: "ii", "bIII", "V7", "vii°")
        chord        // Objet Chord complet (getFullName(), getNoteNames(), degrees...)
      };
    }).filter(Boolean);
  }

  // --- Formate dynamiquement un degré en chiffre romain façon Hooktheory ---
  _formatRoman(degreeLabel, chord) {
    const match = String(degreeLabel).match(/^(bb|b|##|#)?(\d+)$/);
    if (!match) return degreeLabel;

    const accidental = match.at(1) || '';
    const num = parseInt(match.at(2), 10);
    const romans = Array.of('', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII');
    let baseRoman = romans.at(num) || String(num);

    // Détermine si l'accord est de famille mineure/diminuée (minuscule) ou majeure/dominante (MAJUSCULE)
    const isMinorFamily = chord.type.startsWith('min') || Array.of('dim', 'm7b5', 'dim7').includes(chord.type);
    if (isMinorFamily) {
      baseRoman = baseRoman.toLowerCase();
    }

    // Suffixes harmoniques standards façon Hooktheory
    const suffixes = {
      maj: '',
      min: '',
      dim: '°',
      aug: '+',
      sus2: 'sus2',
      sus4: 'sus4',
      maj7: 'Δ7',
      min7: '7',   // ii7 en minuscule = mineur 7
      min6: '6',
      minadd9: 'add9',
      min69: '6/9',
      min11: '11',
      dom7: '7',   // V7 en majuscule = dominante 7
      m7b5: 'ø7',
      dim7: '°7',
      maj7s5: '+Δ7'
    };

    // Forme compacte : Maj → Δ (mMaj7 → mΔ7, Maj9 → Δ9)
    const suffix = suffixes[chord.type] ?? chord.symbol.replace(/no5$/, '').replace(/Maj/g, 'Δ');
    return `${accidental}${baseRoman}${suffix}${chord.omittedFifth ? 'no5' : ''}`;
  }
  /**
   * Calcule le degré romain, le degré chromatique (0..11) et le nom fonctionnel usuel
   * (Emprunt modal, Dominante secondaire, Substitution tritonique, Accord Napolitain, Tierce Picarde...)
   */
  analyzeChord(chord) {
    // Appelée à chaque frame pour chaque tuile : la gamme est immuable, on mémorise par instance d'accord
    this._analysisCache ??= new WeakMap();
    let analysis = this._analysisCache.get(chord);
    if (!analysis) {
      analysis = this._analyzeChord(chord);
      this._analysisCache.set(chord, analysis);
    }
    return analysis;
  }

  _analyzeChord(chord) {
    const intervalFromRoot = (chord.root.pc - this.root.pc + 12) % 12;

    // 1. Vérifie d'abord si l'accord est purement diatonique
    const allDiatonic = this.harmonize(false).concat(this.harmonize(true));
    const exactMatch = allDiatonic.find(
      item => item.chord.root.pc === chord.root.pc && item.chord.type === chord.type &&
        item.chord.omittedFifth === chord.omittedFifth
    );

    if (exactMatch) {
      return {
        roman: exactMatch.roman,
        degreeLabel: exactMatch.degreeLabel,
        chromaticIndex: intervalFromRoot,
        isDiatonic: true,
        functionName: 'Accord diatonique'
      };
    }

    // Accord non harmonisé (sus2, sus4, add9, 6...) dont toutes les notes sont dans la gamme : pas un emprunt
    const scalePcs = new Set(this.notes.map(n => n.pc));
    const rootIdx = this.notes.findIndex(n => n.pc === chord.root.pc);
    if (rootIdx !== -1 && chord.notes.every(n => scalePcs.has(n.pc))) {
      const label = this.degrees.at(rootIdx);
      return {
        roman: this._formatRoman(label, chord),
        degreeLabel: label,
        chromaticIndex: intervalFromRoot,
        isDiatonic: true,
        functionName: 'Accord diatonique'
      };
    }

    // 2. Accord ÉTRANGER : détermine son degré par rapport à la tonique
    let degreeLabel;
    const scaleIndex = this.notes.findIndex(n => n.pc === chord.root.pc);

    if (scaleIndex !== -1) {
      degreeLabel = this.degrees.at(scaleIndex);
    } else {
      const harmonicDegrees = {
        1: 'b2', 2: '2', 3: 'b3', 4: '3', 5: '4', 6: '#4',
        7: '5', 8: 'b6', 9: '6', 10: 'b7', 11: '7'
      };
      degreeLabel = harmonicDegrees[intervalFromRoot] || '1';
    }

    const roman = this._formatRoman(degreeLabel, chord);
    const functionName = this._identifyHarmonicFunction(degreeLabel, chord);

    return {
      roman,
      degreeLabel,
      chromaticIndex: intervalFromRoot,
      isDiatonic: false,
      functionName
    };
  }

  // --- Déduit le nom usuel de l'emprunt / substitution selon le contexte Majeur ou Mineur ---
  _identifyHarmonicFunction(degreeLabel, chord) {
    const isMajorContext = this.degrees.includes('3');
    const isMinorContext = this.degrees.includes('b3');
    const t = chord.type;
    const isMajOrDom = Array.of('maj', 'dom7').includes(t);
    const isDom7 = t === 'dom7';
    const isMin = Array.of('min', 'min7').includes(t);
    const isDim = Array.of('dim', 'dim7', 'm7b5').includes(t);

    // --- A. CONTEXTE MAJEUR ---
    if (isMajorContext) {
      // Substitutions tritoniques (accords dom7 à un triton d'une dominante)
      if (degreeLabel === 'b2' && isDom7) return 'Substitution tritonique du V (subV7)';
      if (degreeLabel === 'b6' && isDom7) return 'Substitution tritonique du V/V (subV7/V)';
      if (degreeLabel === 'b3' && isDom7) return 'Substitution tritonique du V/ii (subV7/ii)';
      if (degreeLabel === 'b5' && isDom7) return 'Substitution tritonique du V/IV (subV7/IV)';

      // Accords spéciaux & Emprunts modaux
      if (degreeLabel === 'b2' && Array.of('maj', 'maj7').includes(t)) return 'Accord Napolitain (bII)';
      if (degreeLabel === '4' && isMin) return 'Sous-dominante mineure (Emprunt mineur iv)';
      if (degreeLabel === 'b7' && isDom7) return 'Cadence Backdoor (bVII7)';
      if (degreeLabel === 'b7' && t === 'maj') return 'Sous-tonique majeure (Emprunt modal bVII)';
      if (degreeLabel === 'b6' && Array.of('maj', 'maj7').includes(t)) return 'Sus-dominante abaissée (Emprunt mineur bVI)';
      if (degreeLabel === 'b3' && Array.of('maj', 'maj7').includes(t)) return 'Médiante abaissée (Emprunt mineur bIII)';
      if (degreeLabel === '#4' && isDim) return 'Sensible secondaire du V (vii°/V)';
      if (degreeLabel === '#1' && isDim) return 'Accord diminué de passage (vii°/ii)';
      if (degreeLabel === '#2' && isDim) return 'Accord diminué de passage (vii°/iii)';

      // Dominantes secondaires (V/x ou V7/x)
      if (degreeLabel === '2' && isMajOrDom) return 'Dominante secondaire du V (V/V)';
      if (degreeLabel === '3' && isMajOrDom) return 'Dominante secondaire du vi (V/vi)';
      if (degreeLabel === '6' && isMajOrDom) return 'Dominante secondaire du ii (V/ii)';
      if (degreeLabel === '7' && isMajOrDom) return 'Dominante secondaire du iii (V/iii)';
      if (degreeLabel === '1' && isDom7) return 'Dominante secondaire du IV (V7/IV)';
      if (degreeLabel === '5' && isMin) return 'Dominante mineure (Emprunt mixolydien v)';
    }

    // --- B. CONTEXTE MINEUR ---
    if (isMinorContext) {
      if (degreeLabel === '1' && t === 'maj') return 'Tierce Picarde (I majeur)';
      if (degreeLabel === '1' && isDom7) return 'Dominante secondaire du iv (V7/iv)';
      if (degreeLabel === '5' && isMajOrDom) return 'Dominante majeure (Mineur harmonique V)';
      if (degreeLabel === '7' && isDim) return 'Accord de sensible diminué (vii°)';
      if (degreeLabel === '4' && isMajOrDom) return 'Sous-dominante majeure (Emprunt dorien IV)';
      if (degreeLabel === 'b2' && Array.of('maj', 'maj7').includes(t)) return 'Accord Napolitain (bII)';
      if (degreeLabel === 'b2' && isDom7) return 'Substitution tritonique du V (subV7)';
      if (degreeLabel === 'b3' && t === 'aug') return 'Médiante augmentée (bIII+)';
    }

    return 'Emprunt chromatique / Accord étranger';
  }

}
