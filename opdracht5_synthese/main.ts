// Directe p5.Oscillator (p5.sound 0.4). Pas type, freq en amp hier aan.
//   osc.freq(hz, rampSec)
//   osc.amp(0..1, rampSec)
//   osc.setType("sine" | "triangle" | "sawtooth" | "square")
//   osc.start() / osc.stop()
// Envelope (optioneel): osc.disconnect(); osc.connect(env); env.play();
// setRange() en env.play(osc) bestaan in deze versie niet.

let osc: P5Oscillator;
let playing = false;
let started = false;
let wave: OscWaveform = "sawtooth";

function setup() {
  createCanvas(800, 600);
  textAlign(CENTER, CENTER);
  textSize(16);

  osc = new p5.Oscillator(220, wave);
  osc.amp(0, 0);
}

//const freq = constrain(map(mouseX, 0, width, 80, 880), 80, 880);
let freq: number = 0;
const amp: number = 0;

function draw() {
  //const freq = constrain(map(mouseX, 0, width, 80, 880), 80, 880);

  if (playing) {
    osc.freq(freq, 0.05);
    osc.amp(amp, 0.05);
  }

  background(30);
  fill(220);
  noStroke();
  text(playing
      ? `${wave}   ${round(freq)} Hz   amp ${amp.toFixed(2)}`
      : "klik en sleep: toonhoogte (X) en volume (Y)",
    width / 2,
    height / 2 - 24
  );
  text("1 sine   2 triangle   3 sawtooth   4 square", width / 2, height / 2 + 16);
}

function mousePressed() {
  ensureAudio();

  let stepX = width / 4;
  if (mouseX % stepX === 0) {
    console.log(mouseX, "mouseX", stepX, "stepX");
  }

  makeSound(60);
}

function makeSound(midi: number = 72) {
  const osc = new p5.Oscillator(midiToFreq(midi));
  osc.amp(0.5);

  const env = new p5.Envelope(0.1, 1);
  const delay = new p5.Delay(0.25, 0.4);
  delay.wet(0.35);

  osc.disconnect();
  osc.connect(env);
  env.disconnect();
  env.connect(delay);

  osc.start();
  env.play();
}

function mouseReleased() {
  playing = false;
  osc.amp(0, 0.08);
}