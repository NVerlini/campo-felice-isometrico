/**
 * Bollettino valanghe Meteomont Carabinieri (scala europea EAWS 1–5).
 * Se il grado non è disponibile, mostra solo il link ufficiale senza inventare gradi.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

export const URL_METEOMONT = "https://meteomont.carabinieri.it/settori-montani";

export const LIVELLI_EAWS = {
  1: { it: "Debole", en: "Low", colore: "#ccff66", testo: "#1b2e0a" },
  2: { it: "Moderato", en: "Moderate", colore: "#ffff00", testo: "#2b2400" },
  3: { it: "Marcato", en: "Considerable", colore: "#ff9900", testo: "#2b1600" },
  4: { it: "Forte", en: "High", colore: "#ff0000", testo: "#ffffff" },
  5: { it: "Molto forte", en: "Very High", colore: "#cc0000", testo: "#ffffff", scacchiera: true },
};

/** Icona EAWS standard (triangolo/scudo con grado 1-5 e colore ufficiale). */
export function svgIconaEaws(grado) {
  const g = Number(grado);
  const info = LIVELLI_EAWS[g];
  if (!info) return "";
  const bg = info.scacchiera
    ? '<rect x="1" y="1" width="22" height="22" rx="4" fill="#111"/><rect x="1" y="1" width="11" height="11" rx="2" fill="#e11d48"/><rect x="12" y="12" width="11" height="11" rx="2" fill="#e11d48"/>'
    : `<rect x="1" y="1" width="22" height="22" rx="4" fill="${info.colore}" stroke="rgba(0,0,0,0.28)" stroke-width="1"/>`;
  return (
    '<svg class="eaws-ico" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">' +
    bg +
    `<text x="12" y="16.5" text-anchor="middle" font-size="13" font-weight="800" font-family="system-ui,sans-serif" fill="${info.testo}">${g}</text>` +
    "</svg>"
  );
}

export function formattaDataValanghe(dataIso, lang = "it") {
  if (!dataIso || !/^\d{4}-\d{2}-\d{2}/.test(dataIso)) return "";
  const [y, m, d] = dataIso.slice(0, 10).split("-");
  return lang === "en" ? `${y}-${m}-${d}` : `${d}/${m}/${y}`;
}

/**
 * Restituisce un modello pronto per la UI.
 * Se disponibile=false o grado assente, segnala mostraSoloLink=true (nessun grado inventato).
 */
export function preparaValangheUi(dati, lang = "it") {
  const en = lang === "en";
  const url = dati?.urlBollettino || URL_METEOMONT;
  const gMax = Number(dati?.gradoMax ?? dati?.grado);
  const gMin = Number(dati?.grado ?? gMax);
  const info = LIVELLI_EAWS[gMax];
  if (!dati?.disponibile || !info) {
    return {
      disponibile: false,
      titolo: en ? "Avalanche bulletin" : "Bollettino valanghe",
      linkTesto: en ? "Official Meteomont bulletin ↗" : "Bollettino ufficiale Meteomont ↗",
      url,
    };
  }
  const scala = gMin && gMin < gMax ? `${gMin}–${gMax}/5` : `${gMax}/5`;
  const nome = en ? info.en : info.it;
  const dataTxt = formattaDataValanghe(dati.dataRif, lang);
  return {
    disponibile: true,
    grado: gMax,
    scala,
    nome,
    colore: info.colore,
    testoColore: info.testo,
    scacchiera: Boolean(info.scacchiera),
    iconaSvg: svgIconaEaws(gMax),
    settore: dati.settore || "",
    dataTxt,
    titolo: en ? "Avalanche danger (EAWS)" : "Pericolo valanghe (EAWS)",
    linkTesto: en ? "Meteomont bulletin ↗" : "Bollettino Meteomont ↗",
    url,
  };
}
