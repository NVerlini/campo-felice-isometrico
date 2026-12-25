/**
 * Configurazione del Worker MCP e delle API live di Campo Felice Isometrico.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

export const SITO = "https://nverlini.github.io/campo-felice-isometrico/";
export const SERVER_INFO = { name: "campo-felice-isometrico-mcp", version: "1.0.0" };
export const PROTOCOLLI = ["2025-03-26", "2024-11-05"];
export const PROTOCOLLO_DEFAULT = "2025-03-26";
export const TIMEOUT_MS = 8000;
export const UA = "campo-felice-isometrico-mcp/1.0 (+https://nverlini.github.io/campo-felice-isometrico/)";

export const CAMPO_FELICE = {
  id: "campo-felice",
  nome: "Campo Felice",
  comune: "Rocca di Cambio (AQ)",
  regione: "Abruzzo",
  parco: "Parco Naturale Regionale Sirente-Velino",
  piana: { lat: 42.2128993, lon: 13.4582128, quotaM: 1530 },
  quotaAlta: { nome: "Monte Rotondo", lat: 42.1983263, lon: 13.482705, quotaM: 2060 },
};

export const QUOTE_NEVE = [
  { id: "piana", nome: "Piana di Campo Felice", quotaM: 1530, lat: 42.2128993, lon: 13.4582128 },
  { id: "cisterna", nome: "Lago Cisterna / Intermedio", quotaM: 1651, lat: 42.205711, lon: 13.469684 },
  { id: "monte-rotondo", nome: "Monte Rotondo", quotaM: 2060, lat: 42.1983263, lon: 13.482705 },
];
