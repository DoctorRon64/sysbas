import { Vierkant } from "./vierkant";
import { MuziekNoot } from "./muzieknoot";
import { COLORS } from "./colors";
import { Sneltoets } from "./sneltoets";
import { tekst } from "./tekst";

let performRandomAct: boolean = false;

const sneltoetsen: Sneltoets[] = [
    { toetsen: [' '], naam: 'spatie', beschrijving: 'play / pause', actie: togglePlay },
    { toetsen: ['q'], beschrijving: 'alles randomizen', actie: randomizeAllValues },
    { toetsen: ['o'], beschrijving: 'notenlijst omdraaien', actie: () => reverse() },
    { toetsen: ['r', 'arrowright'], naam: 'r / →', beschrijving: 'rechts roteren', actie: () => shiftRight(1) },
    { toetsen: ['l', 'arrowleft'], naam: 'l / ←', beschrijving: 'links roteren', actie: () => shiftLeft(1) },
    { toetsen: ['a'], beschrijving: 'random noot +', actie: () => addNote(randomNote()) },
    { toetsen: ['t'], beschrijving: 'toonsoort noot +', actie: () => addNote(randomNoteInScale()) },
    { toetsen: ['b'], beschrijving: 'laatste noot -', actie: () => deleteNote(true) },
    { toetsen: ['d'], beschrijving: 'eerste noot -', actie: () => deleteNote(false) },
    { toetsen: ['+', '='], naam: '+', beschrijving: 'semitoon ↑', actie: () => transponeer(1) },
    { toetsen: ['-'], beschrijving: 'semitoon ↓', actie: () => transponeer(-1) },
    { toetsen: ['s'], beschrijving: 'toonladder ↑', actie: () => transponeerInToonladder(1) },
    { toetsen: ['x'], beschrijving: 'toonladder ↓', actie: () => transponeerInToonladder(-1) },
    { toetsen: ['v'], beschrijving: 'notelength = notetoon', actie: () => notelengthFromMidiNote() },
    { toetsen: ['z'], beschrijving: 'random acties aan/uit', actie: () => { performRandomAct = !performRandomAct; return `random acties ${performRandomAct ? 'aan' : 'uit'}`; } },
];

const randomToetsen: string[] = ['o', 'r', 'l', 'a', 't', 'b', 'd', '+', '-', 's', 'x'];

type MuziekData = {
    midiNote: number;
    amplitude: number;
    length: number;
    muted: boolean;
};

let muziekData: MuziekData[] = [
    { midiNote: 60, amplitude: 0.9, length: 0.9, muted: false },
    { midiNote: 64, amplitude: 0.4, length: 1, muted: false },
    { midiNote: 67, amplitude: 0.6, length: 0.7, muted: false },
    { midiNote: 72, amplitude: 0.3, length: 0.8, muted: false },
    { midiNote: 71, amplitude: 0.5, length: 0.6, muted: false },
    { midiNote: 60, amplitude: 0.7, length: 0.9, muted: false },
    { midiNote: 73, amplitude: 0.4, length: 0.5, muted: false }
];

const minAantalNoten: number = 2;
const maxAantalNoten: number = 16;
const laagsteNoot: number = 36;
const hoogsteNoot: number = 96;

const grondtoon: number = 60;
const toonladder: number[] = [0, 2, 4, 5, 7, 9, 11];

let bpm: number = 500;
let lastStepTime: number = 0;
let stap: number = 0;
let counter: number = 0;
let play: boolean = false;

let vierkanten: Vierkant[] = [];
const tussenruimte:  number = 10;
const maxGrootte:  number = 60;
let afstand: number = 0;

let volume: number = 0.5;
let feedbackTekst: ReturnType<typeof createDiv> | undefined;
let legenda: ReturnType<typeof createDiv> | undefined;

function setup() {
    createCanvas(800, 600, WEBGL);

    legenda = tekst(
        legenda,
        sneltoetsen.map((s) => `${s.naam ?? s.toetsen[0]} = ${s.beschrijving}`).join("<br>") +
            "<br>↑ / ↓ = volume (ingedrukt houden)<br>klik = kubus muten",
        10,
        10,
        { kleur: "white", grootte: 12 }
    );

    feedbackTekst = tekst(feedbackTekst, "", 0, height - 40, {
        kleur: "black",
        grootte: 24,
        uitlijning: "center",
        breedte: width,
    });

    for (let i = 0; i < muziekData.length; i++) {
        vierkanten.push(createVierkant());
    }
    
    randomizeAllValues();
}

function togglePlay(): string {
    play = !play;
    if (play) {
        ensureAudio();
        lastStepTime = millis();
    }
    return play ? 'play' : 'pause';
}

function randomizeAllValues() {
    muziekData = muziekData.map((data) => ({
        midiNote: randomNote(),
        amplitude: randomAmplitude(),
        length: randomNoteLength(),
        muted: data.muted
    }));
    updateVierkanten();
}

/** Map duration factor (0.3..1) → vlaggetjes: 4=kwart, 8=achtste, 16=zestiende */
function lengthToNoteValue(length: number): number {
    if (length >= 0.75) return 4;
    if (length >= 0.45) return 8;
    return 16;
}

const randomNote = (): number => round(random(50, 90));
const randomNoteInScale = (): number => {
    let octaaf: number = floor(random(-1, 2)) * 12;
    return grondtoon + octaaf + random(toonladder);
};
const randomAmplitude = (): number => round(random(0.2, 0.8), 2);
const randomNoteLength = (): number => round(random(0.3, 1), 2);

function addNote(noot: number): string | void {
    if (muziekData.length >= maxAantalNoten) {
        return `maximaal ${maxAantalNoten} noten`;
    }

    muziekData.push({
        midiNote: noot,
        amplitude: randomAmplitude(),
        length: randomNoteLength(),
        muted: false
    });

    vierkanten.push(createVierkant());
    updateVierkanten();
}

function deleteNote(lastNote: boolean): string | void {
    if (muziekData.length <= minAantalNoten) {
        return `minimaal ${minAantalNoten} noten`;
    }

    if (lastNote) {
        muziekData.pop();
        vierkanten.pop()?.verwijder();
    } else {
        muziekData.shift();
        vierkanten.shift()?.verwijder();
    }
    updateVierkanten();
}

function transponeer(semitonen: number) {
    muziekData = muziekData.map((data) => ({ ...data,
        midiNote: constrain(
            data.midiNote + semitonen,
            laagsteNoot,
            hoogsteNoot
        )
    }));
}

function transponeerInToonladder(stappen: number) {
    muziekData = muziekData.map((data) => {
        let index = toonladderPositie(data.midiNote) + stappen;
        index = constrain( index, toonladderPositie(laagsteNoot), toonladderPositie(hoogsteNoot));
        return { ...data, midiNote: nootVanToonladderPositie(index) };
    });
}

function toonladderPositie(noot: number): number {
    let relatief = noot - grondtoon;
    let octaaf = floor(relatief / 12);
    let positie = ((relatief % 12) + 12) % 12;

    let index = toonladder.filter(
        (toon) => toon <= positie
    ).length - 1;

    return octaaf * toonladder.length + index;
}

function nootVanToonladderPositie(index: number): number {
    let octaaf = floor(index / toonladder.length);
    let toonIndex = ((index % toonladder.length) + toonladder.length)
        % toonladder.length;

    return grondtoon + octaaf * 12 + toonladder[toonIndex];
}

function notelengthFromMidiNote() {
    muziekData = muziekData.map((data) => ({ ...data,
        length: round(
            map(data.midiNote, 50, 90, 1, 0.3, true),
            2
        )
    }));
}

function reverse() {
    muziekData.reverse();
}

function shiftLeft(amount: number) {
    for(let i: number = 0; i < amount; i++) {
        muziekData.unshift(muziekData.pop()!)
    }
}

function shiftRight(amount: number) {
    for (let i: number = 0; i < amount; i++ ) {
        muziekData.push(muziekData.shift()!);
    }
}

function createVierkant(): Vierkant {
    return new Vierkant(COLORS.VierkantON, COLORS.VierkantOFF, COLORS.VierkantMUTED, new MuziekNoot(
        color(COLORS.Note), color(COLORS.NoteStroke), 25, 10, 16)
    );
}

function updateVierkanten() {
    if (vierkanten.length === 0) return;

    afstand = width / vierkanten.length;

    const grootte = min(
        (afstand - tussenruimte) / sqrt(3),
        maxGrootte
    );

    vierkanten.forEach((vierkant, i) => {
        const data = muziekData[i];
        vierkant.size = grootte;
        vierkant.noot = data.midiNote;
        vierkant.muted = data.muted;
        vierkant.setNootLength(lengthToNoteValue(data.length));
    });
}

function voerUit(sneltoets: Sneltoets, label: string) {
    let melding = sneltoets.actie();
    updateVierkanten();
    feedbackTekst = tekst(
        feedbackTekst,
        `[${label}] ${melding ?? sneltoets.beschrijving}`,
        0,
        height - 40,
        { kleur: "black", grootte: 24, uitlijning: "center", breedte: width }
    );
}

function draw() {
    background(COLORS.Background);
    lights();

    updateSequencer();
    updateRandomActions();
    updateVolume();

    tekenVierkanten();
}

function tekenVierkanten() {
    for (let i = 0; i < vierkanten.length; i++) {
        let vierkant = vierkanten[i];

        let xpos = (frameCount * 2 + i * afstand) % width - width / 2;
        let ypos = sin(frameCount * 0.03 + i) * 30;
        //let ypos = 0;

        push();
        vierkant.move(xpos, ypos);
        vierkant.toonTekst(vierkant.muted ? "mute" : vierkant.nootNaam(vierkant.noot));
        vierkant.rotate(0.01);
        vierkant.color(play && i === counter, 1, vierkant.noot);
        vierkant.update();
        pop();

        push();
        vierkant.nootUpdate();
        vierkant.nootMove(xpos, ypos - 80);
        pop();
    }
}

function updateSequencer() {
    const stepDuration = 60000 / bpm;

    if (millis() - lastStepTime < stepDuration) {
        return;
    }

    lastStepTime = millis();

    // Tijd blijft tikken tijdens pause, maar de playhead schuift niet door.
    if (!play || muziekData.length === 0) {
        return;
    }

    counter = stap % muziekData.length;
    const data = muziekData[counter];

    if (!data.muted && volume > 0) {
        makeNote(data.midiNote, data.amplitude * volume, data.length * 200);
    }

    stap++;
}

function updateVolume() {
    if (keyIsDown(UP_ARROW)) {
        volume = min(volume + 0.01, 1);
        feedbackTekst = tekst(feedbackTekst, `[volume: ${round(volume, 2)}]`, 0, height - 40, {
            kleur: "black",
            grootte: 24,
            uitlijning: "center",
            breedte: width,
        });
    }

    if (keyIsDown(DOWN_ARROW)) {
        volume = max(volume - 0.01, 0);
        feedbackTekst = tekst(feedbackTekst, `[volume: ${round(volume, 2)}]`, 0, height - 40, {
            kleur: "black",
            grootte: 24,
            uitlijning: "center",
            breedte: width,
        });
    }
}

function updateRandomActions() {
    if (!performRandomAct || random() >= 0.01) {
        return;
    }

    let toets = random(randomToetsen);
    let sneltoets = sneltoetsen.find(
        (s) => s.toetsen.includes(toets)
    );

    if (sneltoets) {
        voerUit(sneltoets, 'random');
    }
}

function keyPressed() {
    let sneltoets = sneltoetsen.find((s) => s.toetsen.includes(key.toLowerCase()));
    if (!sneltoets) {
        return;
    }
    voerUit(sneltoets, sneltoets.naam ?? key);
    return false;
}

function mousePressed() {
    ensureAudio();

    for (let i = 0; i < vierkanten.length; i++) {
        if (vierkanten[i].select(mouseX, mouseY)) {
            muziekData[i].muted = !muziekData[i].muted;
            vierkanten[i].muted = muziekData[i].muted;
        }
    }
}
