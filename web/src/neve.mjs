/**
 * Selezione automatica della piramide di tessere (neve naturale / neve reale piste / estate)
 * e testi chiari del pannello neve senza note tecniche interne.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

export function neveNaturaleAttiva(neveSat, meteo) {
  if (neveSat && typeof neveSat.innevata === "boolean") return neveSat.innevata;
  if (neveSat && typeof neveSat.innevato === "boolean") return neveSat.innevato;
  if (meteo?.piana) {
    const snowPiana = Number(meteo.piana.snow_depth || 0);
    const snowQuota = Number(meteo.quota?.snow_depth || 0);
    return snowPiana >= 0.05 || snowQuota >= 0.15;
  }
  return false;
}

export function pisteApertePresenti(impianti) {
  if (!impianti) return false;
  if (typeof impianti.pisteAperte === "number" && impianti.pisteAperte > 0) return true;
  if (impianti.chiusuraLive && typeof impianti.pisteAperteBollettino === "number" && impianti.pisteAperteBollettino > 0) return true;
  if (typeof impianti.pisteAperte === "number") return false;
  if (Array.isArray(impianti.piste)) {
    return impianti.piste.some((p) => Boolean(p?.aperta));
  }
  return Boolean(impianti.stazioneAperta);
}

/**
 * Restituisce "neve" (tiles-neve/), "neve-reale" (tiles-neve-reale/) o "estate" (tiles/).
 */
export function scegliStagioneMappa({ neveSat = null, meteo = null, impianti = null, tile = {}, overrideStagione = null } = {}) {
  const haNeve = Boolean(tile?.urlNeve);
  const haNeveReale = Boolean(tile?.urlNeveReale);

  if (overrideStagione === "neve" && haNeve) return "neve";
  if (overrideStagione === "neve-reale" && haNeveReale) return "neve-reale";
  if (overrideStagione === "estate") return "estate";

  if (neveNaturaleAttiva(neveSat, meteo) && haNeve) {
    return "neve";
  }
  if (haNeveReale && pisteApertePresenti(impianti)) {
    return "neve-reale";
  }
  return "estate";
}

export function baseTilePerStagione(stagione) {
  if (stagione === "neve") return "tiles-neve/";
  if (stagione === "neve-reale") return "tiles-neve-reale/";
  return "tiles/";
}

/** Formatta YYYY-MM-DD o DD/MM/YYYY come DD/MM per evitare a capo scomodi. */
export function formattaDataGiornoMese(dataRaw) {
  const s = String(dataRaw || "").trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}`;
  const it = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (it) return `${it[1]}/${it[2]}`;
  return s;
}

export function testoNeveNaturale(neveSat, lingua = "it") {
  if (!neveSat) return "";
  const inn = Boolean(neveSat.innevata ?? neveSat.innevato);
  const dt = formattaDataGiornoMese(neveSat.dataOsservazione || neveSat.data);
  if (lingua === "en") {
    const stato = inn ? "present" : "absent";
    return dt ? `Natural snow: ${stato} (satellite ${dt})` : `Natural snow: ${stato}`;
  }
  const stato = inn ? "presente" : "assente";
  return dt ? `Neve naturale: ${stato} (satellite ${dt})` : `Neve naturale: ${stato}`;
}

export function testoFonteSentinel2(neveReale, lingua = "it") {
  if (!neveReale?.dataIt) return "";
  const dt = formattaDataGiornoMese(neveReale.dataIt);
  return lingua === "en"
    ? `Snow-covered slopes: observed ${dt} (Sentinel-2)`
    : `Piste innevate: osservate il ${dt} (Sentinel-2)`;
}
