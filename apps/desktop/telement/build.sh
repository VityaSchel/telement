#!/usr/bin/env sh
# Usage: apps/desktop/telement/build.sh [--reuse-web] [electron-builder arguments, e.g. --dir]
set -eu

desktop_dir=$(cd "$(dirname "$0")/.." && pwd)
web_dir="$desktop_dir/../web"

if [ "${1:-}" = "--reuse-web" ]; then
    shift
else
    pnpm --dir "$web_dir" build
fi

rm -rf "$desktop_dir/webapp" "$desktop_dir/webapp.asar"
# Webpack never clears apps/web/webapp, so this leaves out what's left there of earlier builds
node "$desktop_dir/telement/webapp.ts" copy "$web_dir" "$desktop_dir/webapp"
# Telement's config, with what git mustn't have (the GIPHY key) from release/config.local.json or the environment
node "$desktop_dir/telement/webapp.ts" config "$desktop_dir/telement/release" "$desktop_dir/webapp/config.json"

cd "$desktop_dir"
# The native media helper for every target that Telement releases, which packaging puts in the app
node telement/native.ts
# Microsoft's C runtime, which the search module needs on Windows
case " $* " in
    *" --win "* | *" -w "*) node telement/windowsRuntime.ts ;;
esac
# Ends the build if something would ship without its license notice
node telement/notices/generate.ts
# The notices are found through the source maps, which aren't shipped
node telement/webapp.ts remove-source-maps webapp
pnpm run asar-webapp
# Nx hashes only files git tracks, so it misses the ignored webapp.asar and would restore an older dist from its cache
NX_SKIP_NX_CACHE=true VARIANT_PATH=telement/release/build.json pnpm run build "$@"
