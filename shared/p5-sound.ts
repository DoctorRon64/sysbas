import p5 from "p5";

// Firefox does not implement AudioParam.cancelAndHoldAtTime, which Tone.js
// (inside p5.sound) calls for every ramp, e.g. osc.freq() and osc.amp().
const audioParamProto = (globalThis as any).AudioParam?.prototype;
if (audioParamProto && typeof audioParamProto.cancelAndHoldAtTime !== "function") {
  audioParamProto.cancelAndHoldAtTime = function (
    this: AudioParam,
    cancelTime: number
  ) {
    const value = this.value;
    this.cancelScheduledValues(cancelTime);
    this.setValueAtTime(value, cancelTime);
    return this;
  };
}

// p5.sound is a classic script that expects a global `p5`.
(globalThis as any).p5 = p5;

await import("p5.sound/dist/p5.sound.min.js");

/**
 * p5.sound 0.4 Envelope.play() passes `this.sustain` into
 * triggerAttackRelease() as a duration in seconds. The constructor stores
 * sustain as a level (0..1), so a decay of 1s is cut off after ~0.1s.
 *
 * Sketches can write:
 *   const env = new p5.Envelope(0.1, 1); // attack 100ms, decay 1s, sustain 0
 *   osc.disconnect();
 *   osc.connect(env);
 *   osc.start();
 *   env.play();
 *
 * Defaults when you omit arguments: attack 0.1s, decay 1s, sustain 0, release 0.2s.
 * Pass all four arguments to keep a custom sustain level.
 * Chain an effect after the envelope: env.disconnect(); env.connect(delay).
 */
function tuneEnvelope(P5: any) {
  const Original = P5?.Envelope;
  if (!Original?.prototype || Original.__sysbasTuned) return;

  const proto = Original.prototype;

  proto.play = function (this: any, durationSec?: number) {
    const attack = Number(this.node?.attack ?? this.attack ?? 0.1);
    const decay = Number(this.node?.decay ?? this.decay ?? 1);
    const duration = Math.max(
      0.05,
      durationSec ?? attack + Math.max(0, decay)
    );
    this.node.triggerAttackRelease(duration);
  };

  const setADSR = proto.setADSR;
  proto.setADSR = function (
    this: any,
    attack: number,
    decay: number,
    sustain: number,
    release: number
  ) {
    this.attack = attack;
    this.decay = decay;
    this.sustain = sustain;
    this.release = release;
    return setADSR.call(this, attack, decay, sustain, release);
  };

  function Envelope(
    this: unknown,
    attack = 0.1,
    decay = 1,
    sustain = 0,
    release = 0.2
  ) {
    return new Original(attack, decay, sustain, release);
  }

  Envelope.prototype = proto;
  (Envelope as any).__sysbasTuned = true;
  P5.Envelope = Envelope;
}

tuneEnvelope((globalThis as any).p5);

export type OscWaveform = "sine" | "triangle" | "sawtooth" | "square";

export type NoteOptions = {
  amplitude?: number;
  durationMs?: number;
  type?: OscWaveform;
};

/**
 * Polyphony headroom: opdracht 2/4 fire overlapping notes (bpm steps << note length).
 * Without this, summed sawtooths clip and sound harsh/distorted.
 */
const NOTE_HEADROOM = 0.28;

/**
 * p5.sound class constructor (Oscillator, Envelope, ...).
 * Safe to call after this module has finished loading.
 */
export function getP5(): any {
  const P5 = (globalThis as any).p5;
  if (!P5?.Oscillator || !P5?.Envelope) {
    console.warn("p5.sound is not loaded.");
    return null;
  }
  return P5;
}

/** Unlock / resume the browser AudioContext (call from mouse/key). */
export function ensureAudio(): void {
  const sketch = (globalThis as any).__p5;
  if (typeof sketch?.userStartAudio === "function") {
    sketch.userStartAudio();
    return;
  }

  if (typeof (globalThis as any).userStartAudio === "function") {
    (globalThis as any).userStartAudio();
    return;
  }

  const P5 = (globalThis as any).p5;
  const ctx = P5?.prototype?.getAudioContext?.();
  void ctx?.resume?.();
}

export function midiToFreq(midiNote: number): number {
  return 440 * 2 ** ((midiNote - 69) / 12);
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/**
 * One-shot MIDI note for sequencers (opdracht 2/4).
 * Short overlapping notes use amp ramps; interactive sketches use p5.Envelope.
 */
export function makeNote(
  midiNote: number,
  amplitude = 0.5,
  durationMs = 100
): void {
  const P5 = getP5();
  if (!P5) return;

  const amp = clamp01(amplitude) * NOTE_HEADROOM;
  const durationSec = Math.max(durationMs, 1) / 1000;
  const attack = 0.01;
  const release = Math.min(0.12, Math.max(0.04, durationSec * 0.25));
  const holdMs = Math.max(0, durationMs - release * 1000);

  const osc = new P5.Oscillator(midiToFreq(midiNote), "square");

  // Start silent, then ramp in — avoids clicks on note-on.
  osc.amp(0, 0);
  osc.start();
  osc.amp(amp, attack);

  window.setTimeout(() => {
    try {
      osc.amp(0, release);
    } catch {
      // already disposed
    }
  }, holdMs);

  window.setTimeout(() => {
    try {
      osc.stop();
    } catch {
      // already stopped
    }
  }, holdMs + release * 1000 + 80);
}

/**
 * Reusable synth voice for interactive sketches (klik / hold).
 * Signal chain matches p5.sound 0.4: osc → envelope → speakers.
 */
export function createSynth(type: OscWaveform = "triangle") {
  const P5 = getP5();
  if (!P5) {
    throw new Error("p5.sound is not loaded; createSynth() failed.");
  }

  const osc = new P5.Oscillator(440, type);
  const env = new P5.Envelope(0.01, 0.08, 0.2, 0.2);
  let started = false;

  osc.disconnect();
  osc.connect(env);
  osc.amp(NOTE_HEADROOM * 2, 0);

  return {
    play(midiNote: number, options: NoteOptions & { hz?: number } = {}) {
      ensureAudio();

      const amp = clamp01(options.amplitude ?? 0.6) * NOTE_HEADROOM * 2;
      const durationMs = Math.max(30, options.durationMs ?? 250);
      const durationSec = durationMs / 1000;
      const freq = options.hz ?? midiToFreq(midiNote);

      if (options.type) {
        osc.setType(options.type);
      }

      osc.freq(freq);
      osc.amp(amp, 0.01);

      const attack = 0.01;
      const release = Math.min(0.18, Math.max(0.04, durationSec * 0.35));
      const decay = Math.max(0.05, durationSec - attack);
      env.setADSR(attack, decay, 0.65, release);

      if (!started) {
        osc.start();
        started = true;
      }

      env.play(durationSec);
    },

    stop() {
      try {
        env.triggerRelease();
      } catch {
        // ignore
      }
    },

    dispose() {
      try {
        osc.stop();
      } catch {
        // ignore
      }
    },
  };
}

export type Synth = ReturnType<typeof createSynth>;

(globalThis as any).makeNote = makeNote;
(globalThis as any).ensureAudio = ensureAudio;
(globalThis as any).createSynth = createSynth;
(globalThis as any).midiToFreq = midiToFreq;

export { p5 };
export default p5;
