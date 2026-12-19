#!/bin/sh
# Cloudflare Pages build (project yf-apps-web, command "sh web/build.sh", output "dist"): copies web/ to dist/ and
# puts a content hash on the CSS/JS links, so a change needs no manual ?v= bump and no hard reload.
set -eu
rm -rf dist && cp -r web dist && rm dist/build.sh
for f in yfserver/yfserver.css yfserver/yfserver.js yfserver/yf-analytics.js store.css app.js; do
  v=$(sha1sum "web/$f" | cut -c1-10)
  sed -i "s#\"$f\"#\"$f?v=$v\"#" dist/index.html dist/datenschutz.html
done
grep -o '?v=[0-9a-f]*' dist/index.html | wc -l | grep -qx 5 || { echo "build.sh: not all 5 links hashed" >&2; exit 1; }
