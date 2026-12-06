// Keten: osc.disconnect(); osc.connect(env); env.disconnect(); env.connect(effect); env.play();

enum Klank {
  Droog = "droog",
  Reverb = "reverb",
  Filter = "filter",
  Delay = "delay",
}

let vlakken: vlak[] = [];
const kolommen = 2;
const rijen = 2;

let controller: number[] = [24, 214, 56, 120];
let controller2: number[] = [676, 492, 76, 76];

let controllerBeweegt = false;
let controllerRichting = 1;
let sleeptController = false;

class vlak {
  x: number;
  y: number;
  w: number;
  h: number;
  kleur: string;
  naam: string;
  hint: string;
  soort: Klank;
  golf: OscWaveform;
  basisNoot: number;
  actief = false;

  constructor(
    x: number,
    y: number,
    w: number,
    h: number,
    kleur: string,
    naam: string,
    hint: string,
    soort: Klank,
    golf: OscWaveform,
    basisNoot: number
  ) {
    this.x = x;
    this.y = y;
    this.w = w;
    this.h = h;
    this.kleur = kleur;
    this.naam = naam;
    this.hint = hint;
    this.soort = soort;
    this.golf = golf;
    this.basisNoot = basisNoot;
  }

  has(mx: number, my: number): boolean {
    return mx >= this.x && mx < this.x + this.w && my >= this.y && my < this.y + this.h;
  }

  draw() {
    fill(this.actief ? "#f5f5f5" : this.kleur);
    stroke(20);
    strokeWeight(4);
    rect(this.x, this.y, this.w, this.h);
    noStroke();
    fill(25);
    textSize(28);
    text(this.naam, this.x + this.w / 2, this.y + this.h / 2 - 16);
    textSize(14);
    text(this.hint, this.x + this.w / 2, this.y + this.h / 2 + 18);
  }

  play(mx: number, my: number) {
    for (let v of vlakken) {
      v.actief = false;
    }
    this.actief = true;

    let xRel = constrain((mx - this.x) / this.w, 0, 1);
    let yRel = constrain((my - this.y) / this.h, 0, 1);

    if (this.soort === Klank.Droog) {
      let env = new p5.Envelope(0.01, 0.3, 0, 0.12);
      let noot = this.basisNoot + round(xRel * 12);
      makeSound(this.golf, noot, map(yRel, 0, 1, 0.5, 0.08), env);
      return;
    }

    if (this.soort === Klank.Reverb) {
      let env = new p5.Envelope(0.35, 1.1, 0, 0.7);
      let reverb = new p5.Reverb(map(yRel, 0, 1, 1.2, 5));
      reverb.wet(map(xRel, 0, 1, 0.2, 0.9));
      makeSound(this.golf, this.basisNoot, 0.32, env, reverb);
      return;
    }

    if (this.soort === Klank.Filter) {
      let env = new p5.Envelope(0.02, 0.5, 0, 0.2);
      let lowpass = new p5.LowPass(map(xRel, 0, 1, 180, 4800));
      lowpass.res(map(yRel, 0, 1, 2, 30));
      makeSound(this.golf, this.basisNoot, 0.22, env, lowpass);
      return;
    }

    let env = new p5.Envelope(0.005, 0.09, 0, 0.05);
    let delay = new p5.Delay(map(xRel, 0, 1, 0.08, 0.7), map(yRel, 0, 1, 0.15, 0.72));
    delay.wet(0.6);
    makeSound(this.golf, this.basisNoot, 0.28, env, delay);
  }
}

function setup() {
  createCanvas(800, 600);
  textAlign(CENTER, CENTER);

  let celW = width / kolommen;
  let celH = height / rijen;

  vlakken.push(new vlak(0, 0, celW, celH, "#7eb6d9", "sine", "X toon    Y volume", Klank.Droog, "sine", 60));
  vlakken.push(new vlak(celW, 0, celW, celH, "#8fbf9f", "reverb", "X nat    Y lengte", Klank.Reverb, "triangle", 67));
  vlakken.push(new vlak(0, celH, celW, celH, "#e0a15a", "filter", "X cutoff    Y resonantie", Klank.Filter, "sawtooth", 43));
  vlakken.push(new vlak(celW, celH, celW, celH, "#d47a8a", "delay", "X tijd    Y feedback", Klank.Delay, "square", 79));
}

function draw() {
  beweegController();

  background(30);
  for (let v of vlakken) {
    v.draw();
  }

  tekenController(controller, "delay", false);
  tekenController(controller2, "filter", true);
}

function mousePressed() {
  ensureAudio();

  if (mouseInController(controller)) {
    speelController(controller, "sine", Klank.Delay);
    return;
  }
  if (mouseInController(controller2)) {
    speelController(controller2, "sawtooth", Klank.Filter);
    return;
  }

  for (let v of vlakken) {
    if (v.has(mouseX, mouseY)) {
      v.play(mouseX, mouseY);
      return;
    }
  }
}

function mouseDragged() {
  if (mouseInController(controller)) {
    verplaats(controller);
    controllerBeweegt = true;
    sleeptController = true;
    return;
  }
  if (mouseInController(controller2)) {
    verplaats(controller2);
  }
}

function mouseReleased() {
  sleeptController = false;
}

function mouseInController(controllerArray: number[]): boolean {
  let x = controllerArray[0];
  let y = controllerArray[1];
  let hoogte = controllerArray[2];
  let breedte = controllerArray[3];

  return mouseX >= x && mouseX <= x + breedte && mouseY >= y && mouseY <= y + hoogte;
}

function verplaats(vorm: number[]) {
  vorm[0] = constrain(mouseX - vorm[3] / 2, 0, width - vorm[3]);
  vorm[1] = constrain(mouseY - vorm[2] / 2, 0, height - vorm[2]);
}

function beweegController() {
  if (!controllerBeweegt || sleeptController) {
    return;
  }

  controller[0] += 2 * controllerRichting;
  if (controller[0] <= 0 || controller[0] >= width - controller[3]) {
    controllerRichting *= -1;
    controller[0] = constrain(controller[0], 0, width - controller[3]);
  }
}

function speelController(vorm: number[], golf: OscWaveform, soort: Klank) {
  let env = new p5.Envelope(0.02, 0.4, 0, 0.2);

  if (soort === Klank.Delay) {
    let tijd = map(vorm[0], 0, width, 0.05, 0.7);
    let delay = new p5.Delay(tijd, 0.45);
    delay.wet(0.5);
    makeSound(golf, 64, 0.3, env, delay);
    return;
  }

  let cutoff = map(vorm[0], 0, width, 200, 5000);
  let lowpass = new p5.LowPass(cutoff);
  lowpass.res(14);
  makeSound(golf, 52, 0.25, env, lowpass);
}

function tekenController(vorm: number[], label: string, rond: boolean) {
  let x = vorm[0];
  let y = vorm[1];
  let hoogte = vorm[2];
  let breedte = vorm[3];

  noStroke();
  fill(0, 0, 0, 45);
  if (rond) {
    ellipse(x + breedte / 2 + 3, y + hoogte / 2 + 4, breedte, hoogte);
    stroke("#f6f1e7");
    strokeWeight(3);
    fill("#242424");
    ellipse(x + breedte / 2, y + hoogte / 2, breedte, hoogte);
    noStroke();
    fill("#f6f1e7");
  } else {
    rect(x + 3, y + 4, breedte, hoogte, 12);
    stroke("#1a1a1a");
    strokeWeight(3);
    fill("#f6f1e7");
    rect(x, y, breedte, hoogte, 12);
    noStroke();
    fill("#1a1a1a");
  }

  textSize(14);
  text(label, x + breedte / 2, y + hoogte / 2);
}

function makeSound(
  golf: OscWaveform = "sine",
  midi: number = 64,
  volume: number = 0.5,
  env: P5Envelope = new p5.Envelope(0.1, 1),
  effect?: P5SoundObject
) {
  const note = new p5.Oscillator(midiToFreq(midi), golf);
  note.amp(volume);
  note.disconnect();
  note.connect(env);

  if (effect) {
    env.disconnect();
    env.connect(effect);
  }

  note.start();
  env.play();
}
