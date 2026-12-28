#!/bin/sh
# Cloudflare Pages build (project yf-apps-web, command "sh web/build.sh", output "dist"): copies web/ to dist/ and
# puts a content hash on the CSS/JS links, so a change needs no manual ?v= bump and no hard reload.
set -eu
rm -rf dist && cp -r web dist && rm dist/build.sh dist/*.test.mjs
# Screenshots keep their name when they are replaced, and browsers cache them for 4 hours: new URL per deploy.
s=$(echo "${CF_PAGES_COMMIT_SHA:-$(date +%s)}" | cut -c1-10)
sed -i "s#\"\(screens/[^\"]*\.webp\)\"#\"\1?v=$s\"#g" dist/windows-apps.json
grep -q "\.webp?v=$s" dist/windows-apps.json || { echo "build.sh: no screenshot link versioned" >&2; exit 1; }
for f in yfserver/yf-components.css yfserver/yfserver.css yfserver/yfserver.js yfserver/yf-lightbox.js yfserver/yf-analytics.js store.css i18n.js app.js; do
  v=$(sha1sum "dist/$f" | cut -c1-10)
  sed -i "s#\"$f\"#\"$f?v=$v\"#" dist/index.html dist/datenschutz.html dist/privacy.html
done
grep -o '?v=[0-9a-f]*' dist/index.html | wc -l | grep -qx 8 || { echo "build.sh: not all 8 links hashed" >&2; exit 1; }
