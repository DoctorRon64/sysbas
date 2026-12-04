/**
 * One reference pulls in every p5 2 global (createCanvas, random, fill, keyIsDown, ...).
 * Do not add a reference or declare per core function.
 * p5.sound is not part of those types; the block below covers that addon.
 */
/// <reference types="p5/global" />

declare module "p5.sound/dist/p5.sound.min.js";
declare module "p5.sound/dist/p5.sound.js";

type OscWaveform = "sine" | "triangle" | "sawtooth" | "square";

type NoteOptions = {
  amplitude?: number;
  durationMs?: number;
  type?: OscWaveform;
};

type Synth = {
  play(midiNote: number, options?: NoteOptions & { hz?: number }): void;
  stop(): void;
  dispose(): void;
};

/** SysBas helper: play a MIDI note (amp 0..1, duration in ms). */
declare function makeNote(
  midiNote: number,
  amplitude?: number,
  durationMs?: number
): void;

/** Unlock browser audio; call from mousePressed / keyPressed. */
declare function ensureAudio(): void;

/** MIDI note number → frequency in Hz. */
declare function midiToFreq(midiNote: number): number;

/** Reusable Oscillator + Envelope voice (p5.sound 0.4 API). */
declare function createSynth(type?: OscWaveform): Synth;

/**
 * Shared p5.sound node. Known methods stay typed; any other method
 * (pan, add, analyze, ...) works without a new declaration.
 */
interface P5SoundObject {
  connect(destination?: unknown): this;
  disconnect(): this;
  [method: string]: any;
}

/** Oscillator from p5.sound 0.4 (freq/amp/setType/start). */
interface P5Oscillator extends P5SoundObject {
  freq(frequency: number | string, rampTime?: number): void;
  amp(volume: number, rampTime?: number): void;
  setType(type: OscWaveform): void;
  phase(degrees: number): void;
  start(): void;
  stop(): void;
}

/**
 * Envelope from p5.sound 0.4.
 * Chain: osc.disconnect(); osc.connect(env); osc.start(); env.play();
 * play() holds for attack + decay seconds, then uses the release time.
 * Optional play(seconds) overrides that hold time.
 */
interface P5Envelope extends P5SoundObject {
  play(durationSec?: number): void;
  triggerAttack(): void;
  triggerRelease(): void;
  setADSR(attack: number, decay: number, sustain: number, release: number): void;
  attackTime(seconds: number): void;
  releaseTime(seconds: number): void;
  attack: number;
  decay: number;
  sustain: number;
  release: number;
}

/** Delay. delayTime is seconds, clamped to 0..1. feedback and wet are 0..1. */
interface P5Delay extends P5SoundObject {
  delayTime(seconds: number, rampTime?: number): void;
  feedback(amount: number): void;
  wet(amount: number): P5Delay;
  wet(): number;
}

/** Reverb. set() is the decay time in seconds. wet is 0 (dry) .. 1 (wet). */
interface P5Reverb extends P5SoundObject {
  set(decayTime: number): void;
  wet(amount: number): P5Reverb;
  wet(): number;
}

/** Biquad filter. freq() is the cutoff in Hz (0..22050). res() is 0..100. */
interface P5Filter extends P5SoundObject {
  freq(frequency: number): void;
  res(resonance: number): void;
}

interface P5Noise extends P5SoundObject {
  amp(volume: number, rampTime?: number): void;
  start(): void;
  stop(): void;
}

/**
 * p5 constructor + sound classes.
 * Vite injects `import p5 from "../shared/p5-sound"` into each main.ts,
 * so `new p5.Oscillator()` works in sketches.
 * Unknown classes (FFT, SoundFile, ...) resolve through the index signature.
 */
declare const p5: {
  new (...args: unknown[]): unknown;
  Oscillator: new (
    frequency?: number | OscWaveform,
    type?: number | OscWaveform
  ) => P5Oscillator;
  /**
   * attack seconds (default 0.1), decay seconds (default 1),
   * sustain level 0..1 (default 0), release seconds (default 0.2).
   */
  Envelope: new (
    attack?: number,
    decay?: number,
    sustain?: number,
    release?: number
  ) => P5Envelope;
  /** delayTime seconds (default 0.25, max 1), feedback 0..1 (default 0.2). */
  Delay: new (delayTime?: number, feedback?: number) => P5Delay;
  /** decayTime seconds. Omit it for a long reverb. */
  Reverb: new (decayTime?: number) => P5Reverb;
  /** cutoff Hz (default 800), type e.g. "lowpass" | "highpass" | "bandpass". */
  Biquad: new (cutoff?: number, type?: string) => P5Filter;
  LowPass: new (cutoff?: number) => P5Filter;
  HighPass: new (cutoff?: number) => P5Filter;
  BandPass: new (cutoff?: number) => P5Filter;
  /** type: "white" | "pink" | "brown". */
  Noise: new (type?: string) => P5Noise;
  [className: string]: new (...args: any[]) => P5SoundObject;
};

/** Installed on window by p5.sound in global mode. */
declare function userStartAudio(): Promise<void>;
declare function userStopAudio(): void;
declare function getAudioContext(): AudioContext;
declare function loadSound(
  path: string,
  success?: (...args: any[]) => void,
  error?: (err: unknown) => void,
  whileLoading?: (progress: number) => void
): P5SoundObject;

/**
 * Syllabus OSC server. Listens through the bridge on UDP 9000.
 * Max: [udpsend 127.0.0.1 9000]
 * One argument arrives as a value; several arguments arrive as an array.
 */
declare class Server {
  startServer(port?: number): void;
  startServer(host: string, port: number): void;
  getMessage(handler: (address: string, value: any) => void): void;
  log(...messages: unknown[]): void;
}

/**
 * Syllabus OSC client. `port` is the [udpreceive] port in Max, not 9000.
 * sendMessage("/bpm", 120) or sendMessage("/pos", [x, y]).
 */
declare class Client {
  startClient(host: string, port: number): void;
  createClient(host: string, port: number): void;
  sendMessage(address: string, ...values: unknown[]): void;
  log(...messages: unknown[]): void;
}
