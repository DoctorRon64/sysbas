// Max → sketch:  [udpsend 127.0.0.1 9001]
// sketch → Max:  [udpreceive 9000]
// Bericht: /note pitch amp length bpm
export {};

const serverIp = "127.0.0.1";
const serverPort = 9001;
const maxPort = 9000;

let server: Server;
let client: Client;
let laatsteBericht = "wacht op OSC";
let audioAan = false;

// vorm = [x, y, hoogte, breedte]
type Controller = {
  vorm: number[];
  label: string;
  rond: boolean;
  vinger: number | null;
};

let controllers: Controller[] = [];

function setup() {
  createCanvas(windowWidth, windowHeight);
  textAlign(CENTER, CENTER);
  textSize(18);

  controllers = [
    { vorm: [24, height - 120, 64, 168], label: "toon", rond: false, vinger: null },
    { vorm: [width - 130, height - 130, 96, 96], label: "lengte", rond: true, vinger: null },
  ];

  server = new Server();
  server.startServer(serverIp, serverPort);
  server.getMessage((address, value) => oscReceiver(address, value));

  client = new Client();
  client.startClient(serverIp, maxPort);
}

function draw() {
  background(30);
  fill(230);
  text(`Max stuurt naar  ${serverIp}:${serverPort}`, width / 2, 48);
  text(`Max ontvangt op  ${serverIp}:${maxPort}`, width / 2, 80);
  text("Max:  /note  pitch  amp  length  bpm", width / 2, 112);
  text(laatsteBericht, width / 2, 152);
  text(audioAan ? "audio aan" : "tik een keer, daarna mag Max noten sturen", width / 2, 188);
  text("twee vingers slepen de controllers", width / 2, controllers[0].vorm[1] - 28);

  for (let c of controllers) tekenController(c);
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  for (let c of controllers) {
    c.vorm[0] = constrain(c.vorm[0], 0, width - c.vorm[3]);
    c.vorm[1] = constrain(c.vorm[1], 0, height - c.vorm[2]);
  }
}

function oscReceiver(address: string, value: any) {
  laatsteBericht = `${address}  ${JSON.stringify(value)}`;
  if (address !== "/note") return;

  const args = Array.isArray(value) ? value : [value];
  const pitch = Number(args[0]);
  const amplitude = Number(args[1]);
  const lengthMs = Number(args[2]);
  if (!Number.isFinite(pitch) || !Number.isFinite(amplitude) || !Number.isFinite(lengthMs)) return;

  makeSound(pitch, amplitude, lengthMs);
}

function makeSound(pitch: number, amplitude: number, lengthMs: number) {
  ensureAudio();

  const amp = constrain(amplitude, 0, 1);
  const lengthSec = Math.max(lengthMs, 30) / 1000;
  const env = new p5.Envelope(0.01, Math.max(0.05, lengthSec - 0.01), 0, 0.08);
  const osc = new p5.Oscillator(midiToFreq(pitch), "square");

  osc.amp(amp);
  osc.disconnect();
  osc.connect(env);
  osc.start();
  env.play(lengthSec);

  setTimeout(() => {
    try {
      osc.stop();
    } catch {
      // noot is al gestopt
    }
  }, lengthSec * 1000 + 200);
}

type Aanraking = { pointerType?: string; pointerId?: number };

function mousePressed(event?: Aanraking) {
  ensureAudio();
  audioAan = true;

  if (isAanraking(event)) {
    if (volgVingers(true, event)) return false;
  } else {
    let geraakt = onderMuis();
    if (geraakt) {
      stuur();
      return false;
    }
  }

  stuur();
  return false;
}

function mouseDragged(event?: Aanraking) {
  if (isAanraking(event)) {
    volgVingers(false, event);
    return false;
  }

  let geraakt = onderMuis();
  if (geraakt) verplaats(geraakt.vorm, mouseX, mouseY);
  return false;
}

function mouseMoved(event?: Aanraking) {
  if (!isAanraking(event)) return;
  if (!controllers.some((c) => c.vinger !== null)) return;
  volgVingers(false, event);
  return false;
}

function mouseReleased(event?: Aanraking) {
  let id = event?.pointerId;
  if (!isAanraking(event) || id === undefined) return;
  for (let c of controllers) {
    if (c.vinger === id) c.vinger = null;
  }
}

function isAanraking(event?: Aanraking): boolean {
  return event?.pointerType === "touch";
}

function vingers(event?: Aanraking): { x: number; y: number; id: number }[] {
  let lijst = touches.map((t) => t as { x: number; y: number; id: number });
  if (!isAanraking(event) || event?.pointerId === undefined) return lijst;

  let huidig = { x: mouseX, y: mouseY, id: event.pointerId };
  let index = lijst.findIndex((t) => t.id === huidig.id);
  if (index >= 0) lijst[index] = huidig;
  else lijst.push(huidig);
  return lijst;
}

// p5 stuurt een vinger door als muisklik. touches houdt elke vinger apart bij.
function volgVingers(speelNieuw: boolean, event?: Aanraking): boolean {
  let geraakt = false;

  for (let t of vingers(event)) {
    let vast = controllers.find((c) => c.vinger === t.id);
    if (vast) {
      verplaats(vast.vorm, t.x, t.y);
      geraakt = true;
      continue;
    }

    let vrij = controllers.find((c) => c.vinger === null && puntInController(t.x, t.y, c.vorm));
    if (!vrij) continue;

    vrij.vinger = t.id;
    if (speelNieuw) stuur();
    else verplaats(vrij.vorm, t.x, t.y);
    geraakt = true;
  }

  return geraakt;
}

function onderMuis(): Controller | undefined {
  return controllers.find((c) => mouseInController(c.vorm));
}

function mouseInController(vorm: number[]): boolean {
  return puntInController(mouseX, mouseY, vorm);
}

function puntInController(x: number, y: number, vorm: number[]): boolean {
  return x >= vorm[0] && x <= vorm[0] + vorm[3] && y >= vorm[1] && y <= vorm[1] + vorm[2];
}

function verplaats(vorm: number[], x: number, y: number) {
  vorm[0] = constrain(x - vorm[3] / 2, 0, width - vorm[3]);
  vorm[1] = constrain(y - vorm[2] / 2, 0, height - vorm[2]);
}

function vormMet(label: string): number[] {
  return controllers.find((c) => c.label === label)!.vorm;
}

function nootVan(): { pitch: number; amp: number; lengthMs: number; bpm: number } {
  let toon = vormMet("toon");
  let lengte = vormMet("lengte");
  let pitch = Math.round(map(toon[0], 0, Math.max(width - toon[3], 1), 45, 100));
  let amp = constrain(map(toon[1], 0, Math.max(height - toon[2], 1), 1, 0), 0, 1);
  let lengthMs = map(lengte[0], 0, Math.max(width - lengte[3], 1), 80, 1400);
  let bpm = Math.round(map(lengte[1], 0, Math.max(height - lengte[2], 1), 500, 40));
  return { pitch, amp, lengthMs, bpm };
}

function stuur() {
  let n = nootVan();
  client.sendMessage("/note", n.pitch, n.amp, n.lengthMs, n.bpm);
}

function tekenVorm(x: number, y: number, breedte: number, hoogte: number, rond: boolean, schaduw: boolean) {
  let dx = schaduw ? 3 : 0;
  let dy = schaduw ? 4 : 0;
  if (rond) ellipse(x + breedte / 2 + dx, y + hoogte / 2 + dy, breedte, hoogte);
  else rect(x + dx, y + dy, breedte, hoogte, 12);
}

function tekenController(c: Controller) {
  let [x, y, hoogte, breedte] = c.vorm;
  let n = nootVan();
  let regels = c.label === "toon"
    ? [String(n.pitch), n.amp.toFixed(2)]
    : [`${Math.round(n.lengthMs)} ms`, `${n.bpm} bpm`];

  noStroke();
  fill(0, 0, 0, 50);
  tekenVorm(x, y, breedte, hoogte, c.rond, true);

  stroke(c.rond ? "#f6f1e7" : "#1a1a1a");
  strokeWeight(3);
  fill(c.rond ? "#242424" : "#f6f1e7");
  tekenVorm(x, y, breedte, hoogte, c.rond, false);

  noStroke();
  fill(c.rond ? "#f6f1e7" : "#1a1a1a");
  textSize(13);
  text(regels[0], x + breedte / 2, y + hoogte / 2 - 8);
  text(regels[1], x + breedte / 2, y + hoogte / 2 + 12);
}
