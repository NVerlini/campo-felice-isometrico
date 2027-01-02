/**
 * Fase lunare e qualità del cielo notturno (calcolo astronomico puro, nessuna chiave API).
 * Epoca di riferimento: Luna Nuova del 6 gennaio 2000, 18:14 UTC (mese sinodico 29,530588853 giorni).
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

const EPOCA_LUNA_NUOVA_MS = Date.UTC(2000, 0, 6, 18, 14, 0);
const MESE_SINODICO_MS = 29.530588853 * 86_400_000;

export const FASI_LUNARI = [
  { chiave: "nuova", it: "Luna nuova", en: "New Moon", icona: "🌑" },
  { chiave: "crescente", it: "Luna crescente", en: "Waxing Crescent", icona: "🌒" },
  { chiave: "primo-quarto", it: "Primo quarto", en: "First Quarter", icona: "🌓" },
  { chiave: "gibbosa-crescente", it: "Gibbosa crescente", en: "Waxing Gibbous", icona: "🌔" },
  { chiave: "piena", it: "Luna piena", en: "Full Moon", icona: "🌕" },
  { chiave: "gibbosa-calante", it: "Gibbosa calante", en: "Waning Gibbous", icona: "🌖" },
  { chiave: "ultimo-quarto", it: "Ultimo quarto", en: "Last Quarter", icona: "🌗" },
  { chiave: "calante", it: "Luna calante", en: "Waning Crescent", icona: "🌘" },
];

/** Calcola fase lunare (0..1), percentuale di illuminazione (0..100) ed etichette IT/EN. */
export function faseLunare(ms = Date.now()) {
  const diff = ms - EPOCA_LUNA_NUOVA_MS;
  const fase = (((diff % MESE_SINODICO_MS) + MESE_SINODICO_MS) % MESE_SINODICO_MS) / MESE_SINODICO_MS;
  const illuminazione = Math.round(((1 - Math.cos(fase * 2 * Math.PI)) / 2) * 100);
  const idx = Math.floor((fase * 8 + 0.5) % 8);
  const info = FASI_LUNARI[idx];
  return {
    fase: Math.round(fase * 1000) / 1000,
    illuminazione,
    chiave: info.chiave,
    nomeIt: info.it,
    nomeEn: info.en,
    icona: info.icona,
  };
}

/**
 * Valuta la visibilità del cielo notturno combinando fase lunare e copertura nuvolosa Open-Meteo (0..100%).
 * Se nuvolePct non è disponibile, restituisce solo fase e illuminazione senza inventare il cielo.
 */
export function valutaCieloNotturno(ms = Date.now(), nuvolePct = null, lang = "it") {
  const en = lang === "en";
  const luna = faseLunare(ms);
  const nome = en ? luna.nomeEn : luna.nomeIt;
  const nuv = typeof nuvolePct === "number" && Number.isFinite(nuvolePct) ? Math.max(0, Math.min(100, Math.round(nuvolePct))) : null;

  let cielo = null;
  let qualita = null;
  if (nuv != null) {
    if (nuv > 70) {
      qualita = "nuvoloso";
      cielo = en ? `Cloudy (${nuv}%)` : `Nuvoloso (${nuv}%)`;
    } else if (nuv > 35) {
      qualita = "discreto";
      cielo = en ? `Partly cloudy (${nuv}%)` : `Parzialmente nuvoloso (${nuv}%)`;
    } else if (luna.illuminazione <= 35) {
      qualita = "ottimo";
      cielo = en ? "Excellent for stargazing" : "Ottimo per osservare le stelle";
    } else {
      qualita = "sereno-luna";
      cielo = en ? "Clear sky (bright moon)" : "Sereno (luna luminosa)";
    }
  }

  return {
    ...luna,
    nome,
    nuvolePct: nuv,
    qualita,
    cielo,
    rigaBreve: cielo ? `${luna.icona} ${nome} (${luna.illuminazione}%) · ${cielo}` : `${luna.icona} ${nome} (${luna.illuminazione}%)`,
  };
}
