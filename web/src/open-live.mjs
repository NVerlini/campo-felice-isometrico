/**
 * Formattatori UI (IT/EN) per i dati open data live dai Cloudflare Workers:
 * - Allerte meteo ufficiali (MeteoAlarm / Protezione Civile);
 * - Sismicità recente (INGV FDSN);
 * - Rischio incendi boschivi FWI (Copernicus EFFIS);
 * - Carburanti nei dintorni (MIMIT Osservaprezzi).
 * Nessun dato inventato: se una fonte non è disponibile, mostra solo stato/link pulito.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

const COLORI_ALLERTA = {
  giallo: { bg: "#fef08a", fg: "#422006", bd: "#eab308", it: "Gialla", en: "Yellow" },
  arancione: { bg: "#fed7aa", fg: "#431407", bd: "#f97316", it: "Arancione", en: "Orange" },
  rosso: { bg: "#fecaca", fg: "#450a0a", bd: "#dc2626", it: "Rossa", en: "Red" },
};

const COLORI_FWI = {
  "molto-basso": { bg: "#dcfce7", fg: "#14532d" },
  basso: { bg: "#ecfccb", fg: "#365314" },
  moderato: { bg: "#fef08a", fg: "#422006" },
  alto: { bg: "#fed7aa", fg: "#431407" },
  "molto-alto": { bg: "#fecaca", fg: "#7f1d1d" },
  estremo: { bg: "#ef4444", fg: "#ffffff" },
};

export function preparaAllerteUi(dati, lang = "it") {
  const en = lang === "en";
  const url = dati?.urlUfficiale || "https://meteoalarm.org/";
  const titolo = en ? "Weather alerts" : "Allerte meteo";
  if (!dati?.disponibile) {
    return {
      disponibile: false,
      attive: [],
      titolo,
      testoVuoto: en ? "Official alerts on MeteoAlarm" : "Allerte ufficiali su MeteoAlarm",
      linkTesto: "MeteoAlarm ↗",
      url,
    };
  }
  const attive = (dati.attive || []).map((a) => {
    const c = COLORI_ALLERTA[a.livello] || COLORI_ALLERTA.giallo;
    const validita = a.inizio && a.fine ? `${a.inizio} – ${a.fine}` : (a.fine || a.inizio || "");
    return {
      livello: a.livello,
      etichettaLivello: en ? c.en : c.it,
      fenomeno: en ? (a.fenomenoEn || a.fenomeno) : a.fenomeno,
      validita,
      bg: c.bg,
      fg: c.fg,
      bd: c.bd,
      url: a.url || url,
    };
  });
  return {
    disponibile: true,
    attive,
    livelloMax: dati.livelloMax || null,
    titolo,
    testoVuoto: en ? "No active weather alerts" : "Nessuna allerta meteo attiva",
    linkTesto: en ? "MeteoAlarm / Civil Protection ↗" : "MeteoAlarm / Protezione Civile ↗",
    url,
  };
}

export function preparaTerremotiUi(dati, lang = "it") {
  const en = lang === "en";
  const url = dati?.urlUfficiale || "https://terremoti.ingv.it/";
  const titolo = en ? "Recent seismicity (INGV)" : "Sismicità recente (INGV)";
  if (!dati?.disponibile) {
    return {
      disponibile: false,
      eventi: [],
      titolo,
      testoVuoto: en ? "Official INGV seismic bulletin" : "Bollettino sismico INGV",
      linkTesto: "INGV ↗",
      url,
    };
  }
  const eventi = (dati.eventi || []).map((e) => {
    const mag = typeof e.magnitudo === "number"
      ? (en ? e.magnitudo.toFixed(1) : e.magnitudo.toFixed(1).replace(".", ","))
      : "";
    const prof = typeof e.profonditaKm === "number"
      ? (en ? `depth ${e.profonditaKm.toFixed(1)} km` : `prof. ${e.profonditaKm.toFixed(1).replace(".", ",")} km`)
      : null;
    const riga = [`${e.tipoMag || "M"} ${mag}`, e.luogo, prof, e.dataOra].filter(Boolean).join(" · ");
    return { ...e, riga, url: e.url || url };
  });
  const raggio = dati.raggioKm || 30;
  const giorni = dati.giorni || 7;
  const minM = dati.minMagnitudo ?? 2.0;
  return {
    disponibile: true,
    eventi,
    titolo,
    testoVuoto: en
      ? `No M≥${minM.toFixed(1)} earthquakes within ${raggio} km (last ${giorni} days)`
      : `Nessuna scossa M≥${minM.toFixed(1).replace(".", ",")} entro ${raggio} km (ultimi ${giorni} giorni)`,
    linkTesto: en ? "INGV bulletin ↗" : "Bollettino INGV ↗",
    url,
  };
}

export function preparaIncendiUi(dati, lang = "it") {
  const en = lang === "en";
  const url = dati?.urlUfficiale || "https://effis.jrc.ec.europa.eu/";
  const titolo = en ? "Wildfire danger (EFFIS)" : "Rischio incendi (EFFIS)";
  if (!dati?.disponibile || !dati.classe) {
    return { disponibile: false, elevato: false, titolo, linkTesto: "EFFIS ↗", url };
  }
  const c = COLORI_FWI[dati.classe] || COLORI_FWI["molto-basso"];
  const etichetta = en ? (dati.etichettaEn || dati.etichettaIt) : dati.etichettaIt;
  const val = typeof dati.valore === "number"
    ? (en ? dati.valore.toFixed(1) : dati.valore.toFixed(1).replace(".", ","))
    : null;
  return {
    disponibile: true,
    elevato: Boolean(dati.elevato),
    classe: dati.classe,
    etichetta,
    valoreTxt: val ? `FWI ${val}` : "",
    bg: c.bg,
    fg: c.fg,
    titolo,
    linkTesto: en ? "Copernicus EFFIS portal ↗" : "Portale Copernicus EFFIS ↗",
    url,
  };
}

export function preparaCarburantiUi(dati, lang = "it") {
  const en = lang === "en";
  const url = dati?.urlUfficiale || "https://carburanti.mise.gov.it/";
  const titolo = en ? "Nearby fuel prices (MIMIT)" : "Carburanti nei dintorni (MIMIT)";
  const fmt = (v) => typeof v === "number" && Number.isFinite(v)
    ? (en ? `€${v.toFixed(3)}` : `${v.toFixed(3).replace(".", ",")} €`)
    : null;
  if (!dati?.disponibile || !Array.isArray(dati.impianti) || !dati.impianti.length) {
    return {
      disponibile: false,
      impianti: [],
      titolo,
      linkTesto: en ? "Official MIMIT Osservaprezzi ↗" : "Osservaprezzi Carburanti MIMIT ↗",
      url,
    };
  }
  const impianti = dati.impianti.map((imp) => {
    const dist = typeof imp.distanzaKm === "number"
      ? (en ? `${imp.distanzaKm.toFixed(1)} km` : `${imp.distanzaKm.toFixed(1).replace(".", ",")} km`)
      : null;
    const benz = imp.benzina ? `${en ? "Petrol" : "Benzina"} ${fmt(imp.benzina.prezzo)}${imp.benzina.self ? " (self)" : ""}` : null;
    const gas = imp.gasolio ? `${en ? "Diesel" : "Gasolio"} ${fmt(imp.gasolio.prezzo)}${imp.gasolio.self ? " (self)" : ""}` : null;
    const dataTxt = imp.aggiornato
      ? (en ? imp.aggiornato : imp.aggiornato.split("-").reverse().join("/"))
      : null;
    return {
      nome: imp.nome,
      bandiera: imp.bandiera,
      distanzaTxt: dist,
      prezziTxt: [benz, gas].filter(Boolean).join(" · "),
      dataTxt,
    };
  });
  return {
    disponibile: true,
    impianti,
    titolo,
    fonte: en ? "MIMIT Osservaprezzi Carburanti (IODL 2.0)" : "MIMIT, Osservaprezzi Carburanti (IODL 2.0)",
    linkTesto: en ? "MIMIT Osservaprezzi ↗" : "Osservaprezzi MIMIT ↗",
    url,
  };
}
