class MidiOutput {
  constructor(engine, onChange = () => {}) {
    this.access = null;
    this.outputId = null;
    this.muted = true;
    this.channels = new Set([0]);
    this.masterVolume = PNMidiMasterVolume;
    this.channelVolumes = Array(8).fill(102);
    this.drumsEnabled = false;
    this.drumPreviewEnabled = false;
    this.drumNotes = new Map();
    this.notes = new Map();
    this.sent = new Map();
    this.sentVolumes = new Map();
    this.error = '';
    this.onChange = onChange;
    engine.subscribe((_, type, details) => {
      if (type !== 'notesChanged' || !details) return;
      if (details.action === 'clear') this.notes.clear();
      else if (details.action === 'off') this.notes.delete(details.midi);
      else if (details.action === 'on' && details.source !== 'midi' && details.midi !== null) {
        this.notes.set(details.midi, details.velocity);
      }
      this._sync();
    });
  }

  outputs() {
    return this.access ? Array.from(this.access.outputs.values()).filter(port => port.state !== 'disconnected') : [];
  }

  updateAccess(access) {
    const hadOutput = this.outputId !== null;
    this.access = access;
    const outputs = this.outputs();
    if (hadOutput && !outputs.some(port => port.id === this.outputId)) {
      this.muted = true;
      this.outputId = null;
      this.error = 'Sortie MIDI déconnectée.';
    } else if (!hadOutput && !this.error && outputs.length) {
      this.outputId = outputs[0].id;
    }
    this._sync();
    this.onChange();
  }

  selectOutput(id) {
    if (!this.outputs().some(port => port.id === id)) {
      this.error = 'Sélectionnez une sortie MIDI disponible.';
      this.onChange();
      return;
    }
    this.error = '';
    if (this.outputId !== id) this.stopDrum();
    this.outputId = id;
    this._sync();
    this.onChange();
  }

  setMuted(muted) {
    if (!muted && (!this.outputs().some(port => port.id === this.outputId)
        || (!this.channels.size && !this.drumsEnabled))) {
      this.error = !this.outputs().some(port => port.id === this.outputId)
        ? 'Aucune sortie MIDI disponible.' : 'Sélectionnez un canal MIDI ou Drums.';
      this.onChange();
      return false;
    }
    this.muted = muted;
    this.error = '';
    this._sync();
    this.onChange();
    return !this.muted || muted;
  }

  setChannel(channel, enabled) {
    if (enabled) this.channels.add(channel);
    else this.channels.delete(channel);
    if (!this.channels.size && !this.drumsEnabled && !this.drumPreviewEnabled) this.muted = true;
    this.error = '';
    this._sync();
    this.onChange();
  }

  setMasterVolume(volume) {
    this._validateVolume(volume);
    this.masterVolume = volume;
    this._sync();
    this.onChange();
  }

  setChannelVolume(channel, volume) {
    if (!Number.isInteger(channel) || channel < 0 || channel >= this.channelVolumes.length) {
      throw new Error('Canal MIDI invalide.');
    }
    this._validateVolume(volume);
    this.channelVolumes[channel] = volume;
    this._sync();
    this.onChange();
  }

  _validateVolume(volume) {
    if (!Number.isInteger(volume) || volume < 0 || volume > 127) {
      throw new Error('Volume MIDI invalide.');
    }
  }

  setDrums(enabled) {
    this.drumsEnabled = enabled;
    if (!enabled && !this.drumPreviewEnabled) this.stopDrum();
    if (!enabled && !this.channels.size && !this.drumPreviewEnabled) this.muted = true;
    this._sync();
    this.onChange();
  }

  setDrumPreview(enabled) {
    const available = this.outputs().some(port => port.id === this.outputId);
    if (enabled && (this.muted || !available)) {
      this.error = !available ? 'Aucune sortie MIDI disponible.' : 'Activez la sortie MIDI pour préécouter la batterie.';
      this.onChange();
      return false;
    }
    this.drumPreviewEnabled = enabled;
    if (!enabled) {
      this.stopDrum();
      if (!this.channels.size && !this.drumsEnabled) this.muted = true;
    }
    this._sync();
    this.onChange();
    return !enabled || !this.muted;
  }

  playDrum(midi = PGDrumNotes.kick, velocity = PGDrumVelocity) {
    if (!Number.isInteger(velocity) || velocity < 1 || velocity > 127) {
      throw new Error('Vélocité MIDI invalide.');
    }
    if (this.muted || (!this.drumsEnabled && !this.drumPreviewEnabled)) return;
    const port = this.outputs().find(output => output.id === this.outputId);
    if (!port) return;
    if (midi === PGDrumNotes.closed) this.stopDrum(PGDrumNotes.open);
    if (midi === PGDrumNotes.open) this.stopDrum(PGDrumNotes.closed);
    this.stopDrum(midi);
    if (this.muted) return;
    if (!this._send(port, [0x99, midi, velocity])) {
      this._sync();
      this.onChange();
      return;
    }
    this.drumNotes.set(midi, { port, timer: setTimeout(() => this.stopDrum(midi), PGDrumNoteMs) });
  }

  stopDrum(midi = null) {
    const notes = midi === null ? [...this.drumNotes] : [...this.drumNotes].filter(([key]) => key === midi);
    for (const [key, note] of notes) {
      this.drumNotes.delete(key);
      clearTimeout(note.timer);
    }
    let failed = false;
    for (const [key, note] of notes) {
      if (note.port.state !== 'disconnected' && !this._send(note.port, [0x89, key, 0])) failed = true;
    }
    if (failed) {
      this._sync();
      this.onChange();
    }
  }

  _send(port, data) {
    try {
      port.send(data);
      return true;
    } catch (error) {
      console.error('Erreur de sortie MIDI :', error);
      this.error = `Erreur de sortie MIDI : ${error.message}`;
      this.muted = true;
      return false;
    }
  }

  _sync() {
    if (this.muted) {
      this.drumPreviewEnabled = false;
      this.stopDrum();
    }
    const port = this.outputs().find(output => output.id === this.outputId);
    const wanted = new Map();
    const wantedVolumes = new Map();
    if (!this.muted && port) {
      for (const channel of this.channels) {
        const volume = Math.round(this.masterVolume * (this.channelVolumes[channel] ?? 127) / 127);
        wantedVolumes.set(`${port.id}:${channel}`, { port, channel, volume });
        for (const [midi, velocity] of this.notes) {
          wanted.set(`${port.id}:${channel}:${midi}`, { port, channel, midi, velocity });
        }
      }
      if (this.drumsEnabled || this.drumPreviewEnabled) {
        wantedVolumes.set(`${port.id}:9`, { port, channel: 9, volume: this.masterVolume });
      }
    }
    for (const key of this.sentVolumes.keys()) {
      if (!wantedVolumes.has(key)) this.sentVolumes.delete(key);
    }
    let failed = false;
    for (const [key, note] of this.sent) {
      if (!wanted.has(key)) {
        if (note.port.state !== 'disconnected' && !this._send(note.port, [0x80 + note.channel, note.midi, 0])) {
          failed = true;
        }
        this.sent.delete(key);
      }
    }
    if (failed) {
      this._sync();
      this.onChange();
      return;
    }
    if (this.muted) return;
    for (const [key, setting] of wantedVolumes) {
      if (this.sentVolumes.get(key) !== setting.volume) {
        if (!this._send(setting.port, [0xb0 + setting.channel, 7, setting.volume])) {
          this._sync();
          this.onChange();
          return;
        }
        this.sentVolumes.set(key, setting.volume);
      }
    }
    for (const [key, note] of wanted) {
      if (!this.sent.has(key)) {
        if (!this._send(note.port, [0x90 + note.channel, note.midi, note.velocity])) {
          this._sync();
          this.onChange();
          return;
        }
        this.sent.set(key, note);
      }
    }
  }
}
