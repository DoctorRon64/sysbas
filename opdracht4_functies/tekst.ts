type TekstOpties = {
    kleur?: string;
    grootte?: number;
    uitlijning?: "left" | "center";
    breedte?: number;
    midden?: boolean;
};

/**
 * HTML-tekst boven de WEBGL-canvas.
 * p5 text() heeft in WEBGL een geladen font nodig, en p5 2
 * behandelt style("color: white") als een getter (retourneert een string).
 */
export function tekst(
    element: ReturnType<typeof createDiv> | undefined,
    inhoud: string,
    x: number,
    y: number,
    opties: TekstOpties = {}
): ReturnType<typeof createDiv> {
    const el = element ?? createDiv("");
    el.html(inhoud);
    el.position(x, y);
    el.style("color", opties.kleur ?? "white");
    el.style("font-family", "monospace");
    el.style("font-size", `${opties.grootte ?? 12}px`);
    el.style("pointer-events", "none");
    el.style("margin", "0");
    el.style("transform", opties.midden ? "translate(-50%, -50%)" : "none");

    if (opties.breedte !== undefined) {
        el.style("width", `${opties.breedte}px`);
        el.style("text-align", opties.uitlijning ?? "left");
    }

    return el;
}
