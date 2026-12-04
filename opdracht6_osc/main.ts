// Max stuurt naar deze poort: [udpsend 127.0.0.1 9001]
// Bericht: /note pitch amp length
//   pitch   = MIDI-noot
//   amp     = 0.0 .. 1.0
//   length  = nootlengte in milliseconden
export {};

const serverIp = "127.0.0.1";
const serverPort = 9001;

let server: Server;
let client: Client;
let laatsteBericht = "wacht op OSC";
let audioAan = false;

function setup() {
  createCanvas(800, 600);
  textAlign(CENTER, CENTER);
  textSize(18);

  server = new Server();
  server.startServer(serverIp, serverPort);
  server.getMessage((address, value) => oscReceiver(address, value));

  // Zelfde poort als de server, zodat een klik hier ook oscReceiver() bereikt.
  client = new Client();
  client.startClient(serverIp, serverPort);
}

function draw() {
  background(30);
  fill(230);
  text(`luistert op  ${serverIp}:${serverPort}`, width / 2, height / 2 - 48);
  text("Max:  /note  pitch  amp  length", width / 2, height / 2 - 12);
  text(laatsteBericht, width / 2, height / 2 + 28);
  text(
    audioAan ? "audio aan" : "klik een keer, daarna mag Max noten sturen",
    width / 2,
    height / 2 + 68
  );
}

function oscReceiver(address: string, value: any) {
  console.log(address, value);
  laatsteBericht = `${address}  ${JSON.stringify(value)}`;

  if (address !== "/note") return;

  const args = Array.isArray(value) ? value : [value];
  const pitch = Number(args[0]);
  const amplitude = Number(args[1]);
  const lengthMs = Number(args[2]);
  if (!Number.isFinite(pitch) || !Number.isFinite(amplitude) || !Number.isFinite(lengthMs)) {
    return;
  }

  makeSound(pitch, amplitude, lengthMs);
}

function makeSound(pitch: number, amplitude: number, lengthMs: number) {
  ensureAudio();

  const amp = constrain(amplitude, 0, 1);
  const lengthSec = Math.max(lengthMs, 30) / 1000;
  const attack = 0.01;
  const decay = Math.max(0.05, lengthSec - attack);

  const osc = new p5.Oscillator(midiToFreq(pitch), "triangle");
  const env = new p5.Envelope(attack, decay, 0, 0.08);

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

function mousePressed() {
  ensureAudio();
  audioAan = true;
  client.sendMessage("/note", 60, 0.5, 400);
}
