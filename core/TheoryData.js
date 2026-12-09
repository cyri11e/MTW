class TheoryData {
  // Unique source de vérité pour les 7 degrés naturels et leur Pitch Class
  static NATURAL_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

  // Correspondance nom anglais -> nom latin
  static LATIN_NAMES = { C: 'Do', D: 'Ré', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };

  // Gammes de référence définies en degrés humains (index 0 = mode 1)
  static SCALES = {
    major: {
      label: 'Majeur',
      fullLabel: 'Gamme majeure',
      degrees: ['1', '2', '3', '4', '5', '6', '7'],
      modes: ['Ionien', 'Dorien', 'Phrygien', 'Lydien', 'Mixolydien', 'Éolien', 'Locrien']
    },
    harmonic_minor: {
      label: 'Min. Harm.',
      fullLabel: 'Gamme mineure harmonique',
      degrees: ['1', '2', 'b3', '4', '5', 'b6', '7'],
      modes: ['Mineur harmonique', 'Locrien ♮6', 'Ionien augmenté', 'Dorien #4', 'Phrygien dominant', 'Lydien #2', 'Super-locrien bb7']
    },
    melodic_minor: {
      label: 'Min. Mél.',
      fullLabel: 'Gamme mineure mélodique',
      degrees: ['1', '2', 'b3', '4', '5', '6', '7'],
      modes: ['Mineur mélodique', 'Dorien b2', 'Lydien augmenté', 'Lydien dominant', 'Mixolydien b6', 'Locrien ♮2', 'Altéré (Super-locrien)']
    },
    pentatonic: {
      label: 'Pentatonique',
      shortLabel: 'Penta',
      fullLabel: 'Gamme pentatonique',
      degrees: ['1', '2', '3', '5', '6'],
      modes: ['Majeur', 'Mode 2', 'Mode 3', 'Mode 4', 'Mineur']
    },
    blues: {
      label: 'Blues',
      fullLabel: 'Gamme blues',
      degrees: ['1', 'b3', '4', '#4', '5', 'b7'],
      modes: ['Mineur', 'Majeur']
    }
  };


    // Définitions des accords en degrés humains
  static CHORDS = {
    power:  { degrees: ['1', '5'],             label: 'Power Chord',      symbol: '5' },
    maj:    { degrees: ['1', '3', '5'],        label: 'Majeur',          symbol: '' },
    min:    { degrees: ['1', 'b3', '5'],       label: 'Mineur',          symbol: 'm' },
    dim:    { degrees: ['1', 'b3', 'b5'],      label: 'Diminué',         symbol: 'dim' },
    aug:    { degrees: ['1', '3', '#5'],       label: 'Augmenté',        symbol: 'aug' },
    sus2:   { degrees: ['1', '2', '5'],        label: 'Suspendu 2',      symbol: 'sus2' },
    sus4:   { degrees: ['1', '4', '5'],        label: 'Suspendu 4',      symbol: 'sus4' },
    maj7:   { degrees: ['1', '3', '5', '7'],   label: 'Majeur 7',        symbol: 'Maj7' },
    min7:   { degrees: ['1', 'b3', '5', 'b7'], label: 'Mineur 7',        symbol: 'm7' },
    dom7:   { degrees: ['1', '3', '5', 'b7'],  label: '7e de dominante', symbol: '7' },
    m7b5:   { degrees: ['1', 'b3', 'b5', 'b7'],label: 'Demi-diminué',    symbol: 'm7b5' },
    dim7:   { degrees: ['1', 'b3', 'b5', 'bb7'],label: 'Diminué 7',       symbol: 'dim7' },
    maj6:   { degrees: ['1', '3', '5', '6'],   label: 'Majeur 6',         symbol: '6' },
    min6:   { degrees: ['1', 'b3', '5', '6'],  label: 'Mineur 6',         symbol: 'm6' },
    mMaj7:  { degrees: ['1', 'b3', '5', '7'],   label: 'Mineur Majeur 7',  symbol: 'mMaj7' },
    maj9 : { degrees: ['1', '3', '5', '7', '9'], label: 'Majeur 9', symbol: 'Maj9' },
    mMaj9:  { degrees: ['1', 'b3', '5', '7', '9'], label: 'Mineur Majeur 9', symbol: 'mMaj9' },
    dom7sus4:  { degrees: ['1', '4', '5', 'b7'], label: '7e suspendu 4', symbol: '7sus4' },
    dom9:   { degrees: ['1', '3', '5', 'b7', '9'], label: '7e de dominante 9', symbol: '9' },
    //dom11:  { degrees: ['1', '3', '5', 'b7', '9', '11'], label: '7e de dominante 11', symbol: '11' },
    //dom13:  { degrees: ['1', '3', '5', 'b7', '9', '11', '13'], label: '7e de dominante 13', symbol: '13' },
    min9:   { degrees: ['1', 'b3', '5', 'b7', '9'], label: 'Mineur 9', symbol: 'm9' } ,
    //min11:  { degrees: ['1', 'b3', '5', 'b7', '9', '11'], label: 'Mineur 11', symbol: 'm11' },
    //min13:  { degrees: ['1', 'b3', '5', 'b7', '9', '11', '13'], label: 'Mineur 13', symbol: 'm13' } ,
    add9 : { degrees: ['1', '3', '5', '9'], label: 'Majeur add9', symbol: 'add9' },
    minadd9 : { degrees: ['1', 'b3', '5', '9'], label: 'Mineur add9', symbol: 'madd9' },  
    //sus2add9: { degrees: ['1', '2', '5', '9'], label: 'Suspendu 2 add9', symbol: 'sus2add9' },
    sus4add9: { degrees: ['1', '4', '5', '9'], label: 'Suspendu 4 add9', symbol: 'sus4add9' } ,
    dom7b9: { degrees: ['1', '3', '5', 'b7', 'b9'], label: '7e de dominante b9', symbol: '7b9' },
    dom7s9: { degrees: ['1', '3', '5', 'b7', '#9'], label: '7e de dominante #9', symbol: '7#9' },
    dom7s5: { degrees: ['1', '3', '#5', 'b7'],      label: '7e de dominante #5', symbol: '7#5' },
    dom7b5: { degrees: ['1', '3', 'b5', 'b7'],      label: '7e de dominante b5', symbol: '7b5' },
    maj7s5: { degrees: ['1', '3', '#5', '7'],       label: 'Majeur 7 #5',        symbol: 'Maj7#5' },
    maj69:  { degrees: ['1', '3', '5', '6', '9'],   label: 'Majeur 6/9',         symbol: '6/9' },
    min69:  { degrees: ['1', 'b3', '5', '6', '9'],  label: 'Mineur 6/9',         symbol: 'm6/9' },

  };

  static MODE_ABBREVIATIONS = [
    [/Phrygien/g, 'Phryg.'], [/Mixolydien/g, 'Mixo.'], [/Mineur/g, 'Min.'],
    [/harmonique/g, 'harm.'], [/mélodique/g, 'mél.'], [/augmenté/g, 'aug.'],
    [/dominant/g, 'dom.'], [/Super-locrien/g, 'Super-locr.']
  ];

  // Nom de mode abrégé pour les espaces restreints (roue)
  static shortMode(label) {
    return TheoryData.MODE_ABBREVIATIONS.reduce((s, [re, abbr]) => s.replace(re, abbr), label);
  }

  static getLetters() {
    return Object.keys(TheoryData.NATURAL_PC);
  }

  static normalize(str) {
    return str
      .trim()
      .toLowerCase()
      .replace(/[éèêë]/g, 'e')
      .replace(/[àâä]/g, 'a')
      .replace(/[îï]/g, 'i')
      .replace(/[ôö]/g, 'o')
      .replace(/[ùûü]/g, 'u');
  }

  static parseLetter(input) {
    if (!input) return null;
    const target = TheoryData.normalize(input);

    return TheoryData.getLetters().find(letter =>
      TheoryData.normalize(letter) === target ||
      TheoryData.normalize(TheoryData.LATIN_NAMES[letter]) === target
    ) || null;
  }
}
