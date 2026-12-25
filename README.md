# Campo Felice Isometrico

Mappa isometrica interattiva e guida civico-turistica di **Campo Felice** (Rocca di Cambio, AQ, Abruzzo — Parco Naturale Regionale Sirente-Velino), basata su dati aperti (OpenStreetMap ODbL + Copernicus DEM GLO-30) e dati live ufficiali.

## Caratteristiche principali
- **Rilievo isometrico 3D (estate + inverno innevato)**: due piramidi Deep Zoom WebP (`512×512`, `z=2..8`, `6156×4716 px`) perfettamente allineate, con cambio automatico estate/neve guidato da satellite (NASA GIBS VIIRS + fallback NOAA IMS e Open-Meteo).
- **11 webcam ufficiali cliccabili sulla mappa**: 2 panoramiche 360° Feratel e 9 ipcam Witel da `campofelice.it`, posizionate alle coordinate reali delle rispettive stazioni impianti OSM.
- **Dati live utili ai visitatori**: meteo in piana (1.530 m) e in quota su Monte Rotondo (2.060 m), qualità dell'aria, luce giorno/alba/tramonto/notte con orologio esatto `Europe/Rome`, bollettino impianti/piste live da `campofelice.it` e clima storico ERA5 degli ultimi 12 mesi.
- **Guida completa IT/EN**: 8 sentieri CAI con lunghezze OSM e quote/dislivelli dal Copernicus DEM GLO-30, scheda Parco Naturale Regionale Sirente-Velino, accesso stradale (A24 Tornimparte / SR 696 / Galleria del Serralunga), parcheggi pubblici OSM e sicurezza in montagna (112 NUE / CNSAS / Meteomont).
- **Cloudflare Worker locale (`mcp-worker/`) + Agent-Readiness**: endpoint `/api/impianti`, `/api/webcam`, `/api/neve`, `/api/clima`, `POST /mcp` (9 tool read-only), `llms.txt`, `llms-full.txt` e `dati/agenti.json`.

## Comandi locali
```bash
npm run render       # render isometrico estivo
npm run render:neve  # render isometrico invernale innevato
npm run export       # esporta piramidi WebP estate + neve e dati JSON
npm run build        # compila web/dist/
npm test             # esegue tutti i test (pipeline + mcp-worker)
```

## Autore e licenza
Copyright (c) 2026 **Nicola Verlini** — Licenza MIT.
Dati geografici: © OpenStreetMap contributors (ODbL) · Copernicus DEM GLO-30 (ESA / AWS Open Data) · Open-Meteo · NASA GIBS · Campo Felice Srl.
