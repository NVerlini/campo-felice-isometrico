/**
 * Tool MCP in sola lettura per Campo Felice Isometrico.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

import { CAMPO_FELICE, SITO } from "./config.mjs";
import { fetchJson } from "./upstream.mjs";
import { ottieniImpianti } from "./impianti.mjs";
import { ottieniWebcam } from "./webcam.mjs";
import { azzeraUltimoNeve } from "./neve.mjs";
import { ottieniClima } from "./clima.mjs";

export class ErroreParametri extends Error {}

export const TOOLS = [
  {
    name: "cerca_luoghi",
    description: "Cerca luoghi di interesse verificati nella mappa isometrica di Campo Felice (cime, impianti, natura, cultura).",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Parola chiave opzionale per nome o descrizione." },
        gruppo: { type: "string", enum: ["stazione", "cime", "natura", "cultura"], description: "Filtro categoria opzionale." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "dettaglio_luogo",
    description: "Restituisce scheda, quota DEM/OSM, coordinate e link OpenStreetMap di un luogo per id.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "Identificativo del luogo (es. campo-felice, monte-rotondo)." } },
      required: ["id"],
      additionalProperties: false,
    },
  },
  {
    name: "meteo_campo_felice",
    description: "Meteo in tempo reale a Campo Felice sia in piana (1.530 m) che in quota su Monte Rotondo (2.060 m), con vento, neve, alba/tramonto e qualità dell'aria (Open-Meteo).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "impianti_e_piste_live",
    description: "Bollettino ufficiale in tempo reale degli impianti di risalita e delle piste di Campo Felice (da campofelice.it).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "webcam_campo_felice",
    description: "Elenco verificato delle 11 webcam ufficiali live di Campo Felice con quote, posizioni OSM e link alle immagini in diretta.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "neve_satellitare_live",
    description: "Copertura nevosa da satellite su Campo Felice (NASA GIBS VIIRS + NOAA IMS + fallback Open-Meteo) campionata su 3 quote reali.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "clima_storico",
    description: "Clima storico ERA5 degli ultimi 12 mesi completi a Campo Felice (temperature medie, minime, massime, pioggia e nevicate).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "sentieri_cai",
    description: "Elenco dei sentieri CAI verificati attorno a Campo Felice con lunghezza reale OSM e quote/dislivello dal Copernicus DEM GLO-30.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "parco_sirente_velino",
    description: "Scheda informativa sul Parco Naturale Regionale Sirente-Velino, la piana carsica di Campo Felice, accesso stradale (A24/SR696/Galleria Serralunga) e numeri di sicurezza in montagna.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
];

export function creaTools({ fetchFn, cache, base = SITO }) {
  const caricaDati = (file) =>
    cache.ottieni("dati:" + file, 10 * 60_000, () => fetchJson(fetchFn, new URL("dati/" + file, base).toString(), { fonte: file }));

  async function meteo() {
    return cache.ottieni("meteo:cf", 5 * 60_000, async () => {
      const uPiana = `https://api.open-meteo.com/v1/forecast?latitude=${CAMPO_FELICE.piana.lat}&longitude=${CAMPO_FELICE.piana.lon}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_gusts_10m,snow_depth,visibility&daily=sunrise,sunset,temperature_2m_min,temperature_2m_max&timezone=Europe%2FRome&forecast_days=1`;
      const uQuota = `https://api.open-meteo.com/v1/forecast?latitude=${CAMPO_FELICE.quotaAlta.lat}&longitude=${CAMPO_FELICE.quotaAlta.lon}&elevation=${CAMPO_FELICE.quotaAlta.quotaM}&current=temperature_2m,wind_speed_10m,wind_gusts_10m,snow_depth,weather_code&timezone=Europe%2FRome&forecast_days=1`;
      const uAria = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${CAMPO_FELICE.piana.lat}&longitude=${CAMPO_FELICE.piana.lon}&current=european_aqi,pm10,pm2_5&timezone=Europe%2FRome`;
      const [piana, quota, aria] = await Promise.all([
        fetchJson(fetchFn, uPiana, { fonte: "Open-Meteo piana" }),
        fetchJson(fetchFn, uQuota, { fonte: "Open-Meteo quota" }),
        fetchJson(fetchFn, uAria, { fonte: "Open-Meteo aria" }).catch(() => null),
      ]);
      return {
        fonte: "Open-Meteo",
        aggiornatoIl: new Date().toISOString(),
        piana: { quotaM: CAMPO_FELICE.piana.quotaM, ...piana.current, alba: piana.daily?.sunrise?.[0] ?? null, tramonto: piana.daily?.sunset?.[0] ?? null },
        quotaAlta: { nome: CAMPO_FELICE.quotaAlta.nome, quotaM: CAMPO_FELICE.quotaAlta.quotaM, ...quota.current },
        aria: aria?.current ?? null,
      };
    });
  }

  return {
    async chiama(nome, args = {}) {
      if (args !== undefined && (typeof args !== "object" || args === null || Array.isArray(args))) {
        throw new ErroreParametri("Gli argomenti devono essere un oggetto JSON");
      }
      switch (nome) {
        case "cerca_luoghi": {
          const { luoghi } = await caricaDati("luoghi.json");
          const q = String(args.query || "").trim().toLowerCase();
          const g = args.gruppo ? String(args.gruppo).trim().toLowerCase() : null;
          const ris = luoghi.filter((l) => {
            if (g && l.gruppo !== g) return false;
            if (!q) return true;
            return [l.nome, l.nomeEn, l.categoria, l.descrizione].some((s) => String(s || "").toLowerCase().includes(q));
          });
          return { totale: ris.length, luoghi: ris };
        }
        case "dettaglio_luogo": {
          const id = String(args.id || "").trim();
          if (!id) throw new ErroreParametri("Campo id obbligatorio");
          const { luoghi } = await caricaDati("luoghi.json");
          const found = luoghi.find((l) => l.id === id);
          if (!found) throw new ErroreParametri(`Luogo non trovato: ${id}`);
          return found;
        }
        case "meteo_campo_felice":
          return await meteo();
        case "impianti_e_piste_live":
          return await ottieniImpianti({ fetchFn });
        case "webcam_campo_felice":
          return ottieniWebcam();
        case "neve_satellitare_live":
          return await azzeraUltimoNeve({ fetchFn, cache });
        case "clima_storico":
          return await ottieniClima({ fetchFn });
        case "sentieri_cai":
          return await caricaDati("sentieri.json");
        case "parco_sirente_velino":
          return {
            parco: "Parco Naturale Regionale Sirente-Velino",
            territorio: "Piana carsica di Campo Felice (1.530 m), Comune di Rocca di Cambio (AQ), Abruzzo",
            ambiente: "Altopiano carsico circondato da vette appenniniche oltre i 2.000 m (Monte Cagno 2.153 m, Monte Cefalone 2.142 m, Monte Rotondo 2.060 m), faggete montane, pascoli d'alta quota e il Laghetto stagionale di Campo Felice.",
            comeArrivare: {
              daRoma: "Autostrada A24 uscita Tornimparte, poi SR 696 fino alla piana di Campo Felice.",
              daAltopianoRocche: "Da Rocca di Cambio lungo la SR 696 attraverso la Galleria del Serralunga.",
            },
            sicurezzaMontagna: {
              emergenzaUnica: "112 (NUE)",
              soccorsoAlpino: "CNSAS Abruzzo (attivabile tramite 112)",
              bollettinoValanghe: "Meteomont Carabinieri (meteomont.gov.it)",
            },
          };
        default:
          throw new ErroreParametri(`Tool sconosciuto: ${nome}`);
      }
    },
  };
}
