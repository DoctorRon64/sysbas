import { MuziekNoot } from "./muzieknoot";
import { tekst } from "./tekst";

export class Vierkant {
    label: ReturnType<typeof createDiv>;
    muzieknoot?: MuziekNoot;
    x: number = 0;
    y: number = 0;
    size: number = 0;
    colorAan: string;
    colorUit: string;
    colorMuted: string;
    muted: boolean = false;
    noot: number = 60;
    huidigeKleur: ReturnType<typeof color>;
    huidigeRand: ReturnType<typeof color>;
    // 0 = verandert nooit, 1 = springt meteen naar de nieuwe kleur
    lerpSnelheid: number = .45;

    constructor(colorAan: string, colorUit: string, colorMuted: string, noot: MuziekNoot) {
        this.colorAan = colorAan;
        this.colorUit = colorUit;
        this.colorMuted = colorMuted;
        this.huidigeKleur = color(colorUit);
        this.huidigeRand = color(0);
        this.muzieknoot = noot;

        this.label = tekst(undefined, "", 0, 0, { kleur: "black", grootte: 12, midden: true });
    }

    toonTekst(inhoud: string) {
        // WEBGL origin = midden; HTML overlay origin = linksboven
        this.label = tekst(
            this.label,
            inhoud,
            this.x + width / 2,
            this.y + height / 2 + this.size * 0.9,
            { kleur: "black", grootte: 12, midden: true }
        );
    }

    nootMove(x: number, y: number) {
        this.muzieknoot?.move(x, y);
    }

    nootUpdate() {
        this.muzieknoot?.update();
    }

    setNootLength(length: number) {
        this.muzieknoot?.setLength(length);
    }

    toggleMute() {
        this.muted = !this.muted;
    }

    verwijder() {
        this.label.remove();
    }

    update() {
        this.teken();
    }

    private teken() {
        box(this.size);
    }

    rotate(angle: number) {
        rotateX(angle * frameCount);
        rotateY(angle * frameCount);
    }

    move(x: number, y: number) {
        this.x = x;
        this.y = y;
        translate(x, y, 0);
    }

    nootNaam(noot: number): string {
        let namen: string[] = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
        return namen[noot % 12] + (floor(noot / 12) - 1) + ' (' + String(noot) + ')' ;
    }

    select(mx: number, my: number): boolean {
        // mouseX/mouseY beginnen linksboven, WEBGL-coördinaten in het midden.
        // Iets ruimere hitbox: kubus roteert, projectie is groter dan size/2.
        let dx: number = mx - width / 2 - this.x;
        let dy: number = my - height / 2 - this.y;
        const hit = this.size * 0.75;
        return abs(dx) <= hit && abs(dy) <= hit;
    }

    color(aan: boolean, alpha: number = 1, noot?: number) {
        let c: ReturnType<typeof color>;
        let rand: ReturnType<typeof color>;
        if (this.muted) {
            c = color(this.colorMuted);
            alpha = 1;
            rand = color(250);
        } else {
            rand = color(0);
            if (aan && noot !== undefined) {
                // lage noot = rood, hoge noot = paars
                let kleurtoon: number = constrain(map(noot, 50, 90, 0, 300), 0, 300);
                colorMode(HSB, 360, 100, 100, 255);
                c = color(kleurtoon, 90, 100);
                colorMode(RGB, 255);
            } else if (aan) {
                c = color(this.colorAan);
            } else {
                c = color(this.colorUit);
            }
        }
        c.setAlpha(alpha * 255);

        this.huidigeKleur = lerpColor(this.huidigeKleur, c, this.lerpSnelheid);
        this.huidigeRand = lerpColor(this.huidigeRand, rand, this.lerpSnelheid);
        this.muzieknoot?.color(lerpColor(this.huidigeKleur, c, this.lerpSnelheid));
        fill(this.huidigeKleur);
        stroke(this.huidigeRand);
    }
}