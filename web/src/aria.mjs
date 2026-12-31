/**
 * Qualità dell'aria, Indice UV e Pollini live: Open-Meteo Air Quality (modello CAMS Europe).
 * Funzioni pure condivise, testabili in Node.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

export const FONTE_ARIA = "Open-Meteo · CAMS";

/** Fasce ufficiali dell'indice europeo della qualità dell'aria (EEA). */
export const FASCE_EAQI = [
  { max: 20, classe: "ottima", etichetta: "Ottima", etichettaEn: "Good" },
  { max: 40, classe: "buona", etichetta: "Buona", etichettaEn: "Fair" },
  { max: 60, classe: "discreta", etichetta: "Discreta", etichettaEn: "Moderate" },
  { max: 80, classe: "scarsa", etichetta: "Scarsa", etichettaEn: "Poor" },
  { max: 100, classe: "molto-scarsa", etichetta: "Molto scarsa", etichettaEn: "Very poor" },
  { max: Infinity, classe: "pessima", etichetta: "Pessima", etichettaEn: "Extremely poor" },
];

export function classificaEaqi(valore, lang = "it") {
  if (typeof valore !== "number" || !Number.isFinite(valore) || valore < 0) return null;
  const f = FASCE_EAQI.find((x) => valore <= x.max) ?? null;
  if (!f) return null;
  return {
    classe: f.classe,
    etichetta: lang === "en" ? f.etichettaEn : f.etichetta,
  };
}

export const POLLINI_NOMI = {
  alder_pollen: ["Ontano", "Alder"],
  birch_pollen: ["Betulla", "Birch"],
  grass_pollen: ["Graminacee", "Grass"],
  mugwort_pollen: ["Artemisia", "Mugwort"],
  olive_pollen: ["Olivo", "Olive"],
  ragweed_pollen: ["Ambrosia", "Ragweed"],
};

const CAMPIONI_POLLINI = Object.keys(POLLINI_NOMI);

/** URL Open-Meteo Air Quality (CAMS Europe): EAQI, inquinanti, UV attuale/max e pollini. */
export function urlAria(lat, lon) {
  const campi = [
    "european_aqi", "pm10", "pm2_5", "nitrogen_dioxide", "ozone", "uv_index",
    ...CAMPIONI_POLLINI,
  ].join(",");
  return (
    "https://air-quality-api.open-meteo.com/v1/air-quality" +
    "?latitude=" + encodeURIComponent(String(lat)) +
    "&longitude=" + encodeURIComponent(String(lon)) +
    "&current=" + campi +
    "&daily=uv_index_max&forecast_days=1&timezone=Europe%2FRome"
  );
}

const numValido = (v) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

/** Normalizza la risposta JSON di Open-Meteo Air Quality. */
export function leggiAria(risposta, nome = "") {
  const item = Array.isArray(risposta) ? risposta[0] : risposta;
  const c = item?.current;
  if (!c || typeof c !== "object") return null;
  const pollini = {};
  let haPollini = false;
  for (const k of CAMPIONI_POLLINI) {
    const val = numValido(c[k]);
    if (val != null) {
      pollini[k] = val;
      haPollini = true;
    }
  }
  const voce = {
    nome,
    eaqi: numValido(c.european_aqi),
    pm25: numValido(c.pm2_5),
    pm10: numValido(c.pm10),
    no2: numValido(c.nitrogen_dioxide),
    o3: numValido(c.ozone),
    uv: numValido(c.uv_index),
    uvMax: numValido(item?.daily?.uv_index_max?.[0]),
    pollini: haPollini ? pollini : null,
  };
  const vuota =
    [voce.eaqi, voce.pm25, voce.pm10, voce.no2, voce.o3, voce.uv, voce.uvMax].every((v) => v == null) &&
    !haPollini;
  return vuota ? null : voce;
}

const UV_IT = { basso: "Basso", moderato: "Moderato", alto: "Alto", "molto-alto": "Molto alto", estremo: "Estremo" };
const UV_EN = { basso: "Low", moderato: "Moderate", alto: "High", "molto-alto": "Very high", estremo: "Extreme" };

/** Scala OMS dell'indice UV: 0–2 basso, 3–5 moderato, 6–7 alto, 8–10 molto alto, 11+ estremo. */
export function scalaUv(valore, lang = "it") {
  if (typeof valore !== "number" || !Number.isFinite(valore) || valore < 0) return null;
  const v = Math.round(valore);
  const classe = v <= 2 ? "basso" : v <= 5 ? "moderato" : v <= 7 ? "alto" : v <= 10 ? "molto-alto" : "estremo";
  return { classe, etichetta: (lang === "en" ? UV_EN : UV_IT)[classe] };
}

const num1 = (v, lang) => {
  const r = Math.round(v * 10) / 10;
  return lang === "en" ? String(r) : String(r).replace(".", ",");
};

/** Testo UV: «2 · Basso (max 3)». */
export function testoUv(attuale, max, lang = "it") {
  const rif = attuale ?? max;
  const s = scalaUv(rif, lang);
  if (!s) return null;
  let testo = num1(rif, lang) + " · " + s.etichetta;
  if (attuale != null && max != null && max > attuale + 0.05) testo += " (max " + num1(max, lang) + ")";
  return { testo, classe: s.classe };
}

/** Livello pollinico indicativo (grani/m³). */
export function livelloPolline(v, lang = "it") {
  const en = lang === "en";
  if (v < 10) return en ? "low" : "basso";
  if (v < 50) return en ? "moderate" : "moderato";
  if (v < 200) return en ? "high" : "alto";
  return en ? "very high" : "molto alto";
}

/** Riepilogo pollini: «bassi / fuori stagione» se tutti < 1, altrimenti i 3 principali. */
export function riepilogoPollini(pollini, lang = "it") {
  const en = lang === "en";
  const attivi = Object.entries(pollini ?? {})
    .filter(([k, v]) => POLLINI_NOMI[k] && typeof v === "number" && Number.isFinite(v) && v >= 1)
    .sort((a, b) => b[1] - a[1]);
  if (!attivi.length) return { attivi: [], testo: en ? "low / off-season" : "bassi / fuori stagione" };
  const lista = attivi.slice(0, 3).map(([k, v]) => [POLLINI_NOMI[k][en ? 1 : 0], Math.round(v), livelloPolline(v, lang)]);
  return {
    attivi: lista,
    testo: lista.map(([n, v, l]) => n + " " + v + " (" + l + ")").join(" · ") + (en ? " grains/m³" : " grani/m³"),
  };
}

/**
 * Riepilogo pronto per il pannello meteo espandibile.
 */
export function riepilogoAria(voce, lang = "it") {
  if (!voce) return null;
  const en = lang === "en";
  const fascia = classificaEaqi(voce.eaqi, lang);
  const valori = [];
  if (voce.pm25 != null) valori.push(["PM2.5", num1(voce.pm25, lang)]);
  if (voce.pm10 != null) valori.push(["PM10", num1(voce.pm10, lang)]);
  if (voce.no2 != null) valori.push(["NO₂", String(Math.round(voce.no2))]);
  if (voce.o3 != null) valori.push(["O₃", String(Math.round(voce.o3))]);

  const uvInfo = testoUv(voce.uv, voce.uvMax, lang);
  const polInfo = voce.pollini ? riepilogoPollini(voce.pollini, lang) : null;
  const eaqi = fascia ? Math.round(voce.eaqi) : null;

  const descrizione = en
    ? "Air quality" + (voce.nome ? " at " + voce.nome : "") + ": " +
      (fascia ? fascia.etichetta.toLowerCase() + ", European index " + eaqi : "index unavailable")
    : "Qualità dell'aria" + (voce.nome ? " a " + voce.nome : "") + ": " +
      (fascia ? fascia.etichetta.toLowerCase() + ", indice europeo " + eaqi : "indice non disponibile");

  return {
    titolo: en ? "Air" : "Aria",
    classe: fascia?.classe ?? null,
    etichetta: fascia?.etichetta ?? null,
    eaqi,
    valori,
    uv: uvInfo ? { attuale: voce.uv, max: voce.uvMax, testo: uvInfo.testo, classe: uvInfo.classe } : null,
    pollini: polInfo,
    unita: "µg/m³",
    fonte: FONTE_ARIA,
    descrizione,
  };
}
