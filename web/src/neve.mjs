/**
 * Selezione automatica della piramide di tessere (estate / neve reale Sentinel-2 / neve completa)
 * e formattazione della nota fonte Sentinel-2 (IT/EN).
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
  if (typeof impianti.pisteAperte === "number") return impianti.pisteAperte > 0;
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

export function testoFonteSentinel2(neveReale, lingua = "it") {
  if (!neveReale?.dataIt) return "";
  const it = lingua === "it";
  return it
    ? `Neve osservata da satellite Sentinel-2 · ${neveReale.dataIt}`
    : `Snow observed by Sentinel-2 satellite · ${neveReale.dataIt}`;
}
