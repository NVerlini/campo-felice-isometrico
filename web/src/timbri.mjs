/**
 * Timbri estivi · Campo Felice — itinerari escursionistici sulle cime > 1.900 m
 * e nei luoghi naturali e paleontologici attorno alla piana di Campo Felice.
 * Verifica GPS reale nel browser, progressi salvati in localStorage.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

export const CHIAVE_TIMBRI = "cf-timbri-v1";

export const TIMBRI_CF = [
  {
    id: "timbro-monte-cagno",
    luogoId: "monte-cagno",
    sentieroId: null,
    nome: "Monte Cagno",
    nomeEn: "Monte Cagno",
    quota: "2.153 m",
    motto: "La vetta più alta a nord della piana",
    mottoEn: "Highest summit north of the plateau",
    lat: 42.2458315,
    lon: 13.4645774,
    raggioM: 250,
    icona: "vetta",
  },
  {
    id: "timbro-monte-cefalone",
    luogoId: "monte-cefalone",
    sentieroId: "cai-10a",
    nome: "Monte Cefalone",
    nomeEn: "Monte Cefalone",
    quota: "2.142 m",
    motto: "Cresta panoramica sul Sirente-Velino",
    mottoEn: "Panoramic ridge over Sirente-Velino",
    lat: 42.2426685,
    lon: 13.4365957,
    raggioM: 250,
    icona: "vetta",
  },
  {
    id: "timbro-monte-rotondo",
    luogoId: "monte-rotondo",
    sentieroId: "cai-1b",
    nome: "Monte Rotondo",
    nomeEn: "Monte Rotondo",
    quota: "2.060 m",
    motto: "Traversata in quota sul versante sud",
    mottoEn: "High ridge traverse on the south side",
    lat: 42.1983263,
    lon: 13.482705,
    raggioM: 250,
    icona: "vetta",
  },
  {
    id: "timbro-punta-azzocchio",
    luogoId: "punta-dell-azzocchio",
    sentieroId: "cai-1b",
    nome: "Punta dell'Azzocchio",
    nomeEn: "Punta dell'Azzocchio",
    quota: "1.992 m",
    motto: "Cima sul sentiero CAI 1B",
    mottoEn: "Peak along CAI trail 1B",
    lat: 42.1968516,
    lon: 13.4362651,
    raggioM: 250,
    icona: "vetta",
  },
  {
    id: "timbro-colle-nibbio",
    luogoId: "colle-del-nibbio",
    sentieroId: "cai-1b",
    nome: "Colle del Nibbio",
    nomeEn: "Colle del Nibbio",
    quota: "1.917 m",
    motto: "Balcone sui Piani di Campo Felice",
    mottoEn: "Balcony overlooking Campo Felice",
    lat: 42.1986874,
    lon: 13.446494,
    raggioM: 250,
    icona: "vetta",
  },
  {
    id: "timbro-cima-serralunga",
    luogoId: "cima-serralunga",
    sentieroId: "cai-9c",
    nome: "Cima Serralunga",
    nomeEn: "Cima Serralunga",
    quota: "1.909 m",
    motto: "Salita diretta dalla piana sul CAI 9C",
    mottoEn: "Direct climb from the basin via CAI 9C",
    lat: 42.226675,
    lon: 13.4598321,
    raggioM: 250,
    icona: "vetta",
  },
  {
    id: "timbro-impronte-dinosauro",
    luogoId: "impronte-di-dinosauro",
    sentieroId: null,
    nome: "Impronte di dinosauro",
    nomeEn: "Dinosaur Footprints",
    quota: "1.935 m",
    motto: "Sito paleontologico cretacico",
    mottoEn: "Cretaceous paleontological site",
    lat: 42.2391208,
    lon: 13.4739819,
    raggioM: 220,
    icona: "fossile",
  },
  {
    id: "timbro-colle-forcamiccia",
    luogoId: "colle-di-forcamiccia",
    sentieroId: "cai-r11a",
    nome: "Colle di Forcamiccia",
    nomeEn: "Colle di Forcamiccia",
    quota: "1.716 m",
    motto: "Valico escursionistico sul CAI R11A",
    mottoEn: "Hiking pass along CAI R11A",
    lat: 42.2280797,
    lon: 13.4542043,
    raggioM: 250,
    icona: "passo",
  },
  {
    id: "timbro-fonte-cefalone",
    luogoId: "fonte-cefalone",
    sentieroId: "cai-10b",
    nome: "Fonte Cefalone",
    nomeEn: "Fonte Cefalone Spring",
    quota: "2.031 m",
    motto: "Sorgente in quota sul versante nord-ovest",
    mottoEn: "High mountain spring on the NW slope",
    lat: 42.2415306,
    lon: 13.4343413,
    raggioM: 250,
    icona: "sorgente",
  },
  {
    id: "timbro-piani-campo-felice",
    luogoId: "piani-di-campo-felice",
    sentieroId: "cai-9c",
    nome: "Piani di Campo Felice",
    nomeEn: "Campo Felice Plateau",
    quota: "1.526 m",
    motto: "Partenza degli itinerari estivi nella piana carsica",
    mottoEn: "Trailhead of summer hikes in the karst basin",
    lat: 42.2178708,
    lon: 13.4549007,
    raggioM: 400,
    icona: "sentiero",
  },
];

export const TIMBRO_PER_SENTIERO = {
  "cai-1b": "timbro-monte-rotondo",
  "cai-9c": "timbro-cima-serralunga",
  "cai-10a": "timbro-monte-cefalone",
  "cai-10b": "timbro-fonte-cefalone",
  "cai-r11a": "timbro-colle-forcamiccia",
};

export const GRADI_TIMBRI = [
  { min: 0, it: "Esploratore", en: "Explorer" },
  { min: 2, it: "Escursionista", en: "Hiker" },
  { min: 5, it: "Conoscitore della Piana", en: "Plateau Connoisseur" },
  { min: 8, it: "Alpinista delle Rocche", en: "Rocche Mountaineer" },
  { min: 10, it: "Maestro di Campo Felice", en: "Master of Campo Felice" },
];

export function gradoTimbri(presi, lang = "it") {
  let g = GRADI_TIMBRI[0];
  for (const x of GRADI_TIMBRI) if (presi >= x.min) g = x;
  return lang === "en" ? g.en : g.it;
}

export function trovaTimbroPerLuogo(luogoId) {
  return TIMBRI_CF.find((t) => t.luogoId === luogoId) || null;
}

export function trovaTimbroPerSentiero(sentieroId) {
  const id = TIMBRO_PER_SENTIERO[sentieroId];
  return id ? TIMBRI_CF.find((t) => t.id === id) || null : null;
}

export function distanzaMetri(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const r = Math.PI / 180;
  const dLat = (lat2 - lat1) * r;
  const dLon = (lon2 - lon1) * r;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function esitoTimbro(lat, lon, timbro) {
  const d = Math.round(distanzaMetri(lat, lon, timbro.lat, timbro.lon));
  const raggio = timbro.raggioM || 250;
  return { ok: d <= raggio, distanzaM: d, raggioM: raggio };
}

export function formattaDistanza(m, lang = "it") {
  if (!Number.isFinite(m) || m < 0) return "";
  if (m < 1000) return Math.round(m) + " m";
  const km = (m / 1000).toFixed(1);
  return (lang === "en" ? km : km.replace(".", ",")) + " km";
}

export function testoCondivisioneTimbri(presi, totale, lang = "it") {
  const grado = gradoTimbri(presi, lang);
  if (lang === "en") {
    return `I collected ${presi}/${totale} summer hiking stamps on Campo Felice Isometrico (${grado})!`;
  }
  return `Ho raccolto ${presi}/${totale} timbri estivi su Campo Felice Isometrico (${grado})!`;
}

const SVG_ICONE = {
  vetta: '<path d="M3 19L10.5 6L15 13.5L17.5 10L21 19Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8.5 10.5L10.5 12L12.8 9.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  passo: '<path d="M3 17L8.5 9L12 13L15.5 9L21 17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M9.5 16H14.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  fossile: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 12m-1.5 0a1.5 1.5 0 1 0 3 0a3 3 0 1 0 -6 0a4.5 4.5 0 1 0 9 0" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  sorgente: '<path d="M12 4C9.2 8 7 11 7 14a5 5 0 0 0 10 0c0-3-2.2-6-5-10Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  sentiero: '<path d="M6 19C6 15 11 15 11 11.5C11 8.5 17 8.5 17 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="6" cy="19" r="1.6" fill="currentColor"/><circle cx="17" cy="5" r="1.6" fill="currentColor"/>',
};

export function svgIconaTimbro(chiave) {
  const path = SVG_ICONE[chiave] || SVG_ICONE.vetta;
  return `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${path}</svg>`;
}
