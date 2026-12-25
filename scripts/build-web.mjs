/**
 * Build di produzione del viewer statico in web/dist/.
 * Bundle ESM con esbuild + copia asset statici e piramide tessere WebP.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUB = path.join(ROOT, "web/public");
const DIST = path.join(ROOT, "web/dist");

function dimensioneCartella(dir) {
  let bytes = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) bytes += dimensioneCartella(full);
    else bytes += statSync(full).size;
  }
  return bytes;
}

async function main() {
  if (!existsSync(path.join(PUB, "tiles"))) {
    throw new Error("Manca web/public/tiles. Esegui prima npm run render && npm run export.");
  }
  if (existsSync(DIST)) rmSync(DIST, { recursive: true, force: true });
  mkdirSync(DIST, { recursive: true });

  cpSync(PUB, DIST, { recursive: true });

  await build({
    entryPoints: [path.join(ROOT, "web/src/client.mjs")],
    bundle: true,
    format: "esm",
    minify: true,
    target: ["es2022"],
    outfile: path.join(DIST, "app.js"),
  });

  const bytes = dimensioneCartella(DIST);
  const mb = (bytes / 1024 / 1024).toFixed(2);
  console.log(`Build completata in web/dist (${mb} MB)`);
  if (bytes > 50 * 1024 * 1024) {
    throw new Error(`web/dist supera 50 MB (${mb} MB)`);
  }
}

main().catch((err) => {
  console.error("ERRORE BUILD:", err);
  process.exit(1);
});
