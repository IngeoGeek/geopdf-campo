#!/usr/bin/env bash
# Construye el sitio y lo sube a la rama gh-pages, que es la que muestra GitHub Pages.
set -euo pipefail
cd "$(dirname "$0")/.."
npm test && npm run build
URL=$(git remote get-url origin); MSG="Sitio: versión $(node -p "require('./package.json').version") desde $(git rev-parse --short HEAD)"
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
if git ls-remote --exit-code --heads origin gh-pages >/dev/null 2>&1; then git clone -q --depth 1 --branch gh-pages "$URL" "$T/s"; else git init -q -b gh-pages "$T/s"; git -C "$T/s" remote add origin "$URL"; fi
find "$T/s" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -a dist/. "$T/s/"
git -C "$T/s" add -A
if git -C "$T/s" diff --cached --quiet; then echo "El sitio ya estaba al día"; exit 0; fi
git -C "$T/s" -c user.name="$(git config user.name)" -c user.email="$(git config user.email)" commit -q -m "$MSG"
git -C "$T/s" push -q origin gh-pages
echo "$MSG"
