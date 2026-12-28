#!/usr/bin/env bash
# Buduje paczki wtyczki dla Firefoksa (AMO) i Chrome (Chrome Web Store / Edge Add-ons).
# extension/manifest.json jest wersja dla Firefoksa; wersje dla Chrome generujemy z niej.
# Wynik: web-ext-artifacts/practiscore_ranking_cyklu-<wersja>-{firefox,chrome}.zip
# oraz rozpakowane katalogi dist/firefox i dist/chrome (do testow "Load unpacked").
set -euo pipefail
cd "$(dirname "$0")"

PLIKI=(
    manifest.json PaFka_ikona.png
    background.js
    ranking.html ranking.css
    ranking.js view.js app.js
)

node --test test/ranking.test.js

rm -rf dist
mkdir -p dist/firefox dist/chrome web-ext-artifacts
for p in "${PLIKI[@]}"; do
    cp "extension/$p" dist/firefox/
    cp "extension/$p" dist/chrome/
done

node - <<'EOF'
const fs = require("node:fs");
const m = JSON.parse(fs.readFileSync("extension/manifest.json", "utf-8"));
// Chrome MV3: tlo tylko jako service worker, bez kluczy specyficznych dla Firefoksa.
m.background = { service_worker: "background.js" };
delete m.browser_specific_settings;
m.minimum_chrome_version = "121";
fs.writeFileSync("dist/chrome/manifest.json", JSON.stringify(m, null, 2) + "\n");
EOF

WERSJA=$(node -p 'require("./extension/manifest.json").version')

npx --yes web-ext lint --source-dir dist/firefox --self-hosted=false

for przegladarka in firefox chrome; do
    ZIP="web-ext-artifacts/practiscore_ranking_cyklu-${WERSJA}-${przegladarka}.zip"
    rm -f "$ZIP"
    (cd "dist/$przegladarka" && zip -q -X -r "../../$ZIP" .)
    echo "Gotowe: $ZIP"
done
