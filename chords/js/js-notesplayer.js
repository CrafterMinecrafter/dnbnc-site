class NotesPlayer {
  constructor() {
    this.NOTES = {
      PAUSE: 0.1,
      C: 261.63,
      "C#": 277.18,
      Db: 277.18,
      D: 293.66,
      "D#": 311.13,
      Eb: 311.13,
      E: 329.63,
      F: 349.23,
      "F#": 369.99,
      Gb: 369.99,
      G: 392,
      "G#": 415.3,
      Ab: 415.3,
      A: 440,
      "A#": 466.16,
      Bb: 466.16,
      B: 493.88,
    };

    let audioContextClass = window.AudioContext || window.webkitAudioContext;
    this.context = new audioContextClass();
  }

  /**
   * @function
   * Frequencies of a chord voiced upwards from its root (the first note),
   * so notes lower than the root are moved one octave up.
   */
  voice(notes) {
    const root = this.NOTES[notes[0]];
    return notes.map((note) => {
      const freq = this.NOTES[note];
      if (!isFinite(freq)) {
        console.error(`Invalid note: ${note}`);
        return null;
      }
      return freq < root ? freq * 2 : freq;
    });
  }

  /**
   * @function
   * Apply ADSR envelope to a sound for a piano-like attack, decay, sustain, and release.
   */
  applyADSR(envelope, gainNode, now = this.context.currentTime) {
    const { attack, decay, sustain, release } = envelope;

    // Attack: Increase volume from 0 to 1
    gainNode.gain.setValueAtTime(0, now);
    gainNode.gain.linearRampToValueAtTime(0.3, now + attack); // Reduced peak volume

    // Decay: Decrease volume to sustain level
    gainNode.gain.linearRampToValueAtTime(sustain, now + attack + decay);

    // Sustain: Keep the volume at sustain level
    gainNode.gain.setValueAtTime(sustain, now + attack + decay);

    // Release: Decrease volume to 0
    gainNode.gain.linearRampToValueAtTime(
      0,
      now + attack + decay + sustain + release
    );
  }

  /**
   * @function
   * Play a chord with piano-like sound using waveform shaping and ADSR.
   *
   * @param {Array<string>} notes - Array of musical notes (eg. ["A", "C#", "E"]).
   * @param {integer} octave - Octave shift (eg. -2, -1, 0, 1, 2).
   * @param {integer} bpm - Beats per minute (eg. 60).
   * @param {float} duration - Length of the sound in seconds (optional, default 0.45).
   * @param {float} start - AudioContext time to start at (optional, default now).
   * @param {AudioNode} destination - Output node (optional, default speakers).
   */
  playChord(
    notes,
    octave,
    bpm = 60,
    duration = 0.45,
    start = this.context.currentTime,
    destination = this.context.destination
  ) {
    let context = this.context;

    // Log chord information
    console.log(
      `Playing chord: ${notes.join(
        ", "
      )} at octave ${octave} for ${duration} seconds at ${bpm} bpm`
    );

    // Define ADSR envelope parameters (in seconds)
    const envelope = {
      attack: 0.01, // Fast attack
      decay: duration * 0.2, // Short decay
      sustain: 0.2, // Sustain level (also used as its time)
      release: Math.max(0.02, duration * 0.8 - 0.21), // Fade out until the end
    };

    // Shared volume keeps the sum of all voices below clipping
    const master = context.createGain();
    master.gain.value = Math.min(1, 2 / notes.length);
    master.connect(destination);

    // Create oscillator and gain for each note in the chord
    this.voice(notes).forEach((freq) => {
      if (freq === null) return;
      let octaveFactor = Math.pow(2, octave);

      let oscillator = context.createOscillator();
      let gainNode = context.createGain();

      // Choose a smoother waveform (blend of sine and sawtooth)
      oscillator.type = "triangle"; // Triangle wave is smoother and more rounded than sawtooth

      oscillator.frequency.value = freq * octaveFactor;
      oscillator.connect(gainNode);
      gainNode.connect(master);

      // Apply ADSR to the gain node for shaping the sound
      this.applyADSR(envelope, gainNode, start);

      // Start and stop the oscillator
      oscillator.start(start);
      oscillator.stop(start + duration);
    });
  }

  /**
   * @function
   * Strum exact pitches like guitar strings, one slightly after another.
   *
   * @param {Array<integer>} midis - MIDI note numbers, lowest first.
   * @param {Object} options - start, duration, volume (0..1), up (stroke direction), destination.
   */
  strum(midis, {
    start = this.context.currentTime,
    duration = 0.45,
    volume = 1,
    up = false,
    destination = this.context.destination,
  } = {}) {
    const context = this.context;
    const order = up ? [...midis].reverse() : midis;
    order.forEach((midi, i) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const time = start + i * 0.01;
      oscillator.type = "triangle";
      oscillator.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
      gain.gain.setValueAtTime(0, time);
      gain.gain.linearRampToValueAtTime((0.6 * volume) / midis.length + 0.0002, time + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
      oscillator.connect(gain);
      gain.connect(destination);
      oscillator.start(time);
      oscillator.stop(time + duration);
    });
  }

  /**
   * @function
   * Play a sequence of notes (a melody) one after another, 180ms each.
   *
   * @param {Array<string>} notes - Array of notes to play.
   * @param {integer} octave - Shift from the 4th octave (default -1, i.e. C3).
   */
  playMelody(notes, octave = -1) {
    const context = this.context;
    this.voice(notes).forEach((freq, index) => {
      if (freq === null) return;

      let duration = 180; // ms for each note
      const start = context.currentTime + (index * duration) / 1000;

      let oscillator = context.createOscillator();
      let gainNode = context.createGain();
      // Use triangle wave for smoother, more natural sound
      oscillator.type = "triangle";
      oscillator.frequency.setTargetAtTime(
        freq * Math.pow(2, octave),
        context.currentTime,
        0
      );
      oscillator.connect(gainNode);
      gainNode.connect(context.destination);

      // Apply ADSR to each note
      const envelope = {
        attack: 0.01,
        decay: 0.05,
        sustain: 0.08, // also used as its time
        release: 0.04,
      };
      this.applyADSR(envelope, gainNode, start);

      // Start and stop the oscillator
      oscillator.start(start);
      oscillator.stop(start + duration / 1000);
    });
  }
}

/**
 * Use Examples:
 * var player1 = new NotesPlayer();
 * player1.playChord(["A", "C#", "E"], 0, 60);  // Play a chord at 60 bpm
 * player1.playMelody(["A", "B", "C", "D", "E"]); // Play a melody with 180ms per note
 */
