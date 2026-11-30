#!/usr/bin/env bash
# Builds both F-Droid repos (public/, private/) from the newest APK release of every app in apps.tsv and
# syncs them to R2 (buckets yf-apps / yf-apps-private, served by worker/ at repo.yfserver.de).
# Runs in GitHub Actions (update.yml). Needs gh (GH_TOKEN with read access to the private app repos),
# aws (R2 keys, R2_ENDPOINT), the Android SDK (aapt2) and, only when something changed, fdroidserver.
# FORCE=1 rebuilds the index even without a new APK (after metadata or config changes).
set -euo pipefail
cd "$(dirname "$0")/.."

s3() { aws s3 --endpoint-url "$R2_ENDPOINT" "$@"; }
aapt2=$(ls "$ANDROID_HOME"/build-tools/*/aapt2 | sort -V | tail -1)

for target in public private; do
  [ "$target" = public ] && bucket=yf-apps || bucket=yf-apps-private
  existing=$(s3 ls "s3://$bucket/repo/" | awk '{print $4}' | grep '\.apk$' || true)

  # Newest release APK of every app; a version already in the bucket is skipped.
  rm -rf dl && mkdir dl
  new=()
  while read -r t repo pattern; do
    [ "$t" = "$target" ] || continue
    d="dl/${repo#*/}"
    # This repo's own release (the store app) is read with the workflow token, the others with APPS_READ_TOKEN.
    [ "$repo" = "${GITHUB_REPOSITORY:-}" ] && token=$OWN_TOKEN || token=$GH_TOKEN
    GH_TOKEN=$token gh release download -R "$repo" -p "$pattern" -D "$d" || { echo "::warning::$repo: no release with $pattern"; continue; }
    for apk in "$d"/*.apk; do
      badging=$("$aapt2" dump badging "$apk" | head -1)
      pkg=$(sed -E "s/^package: name='([^']+)'.*/\1/" <<<"$badging")
      code=$(sed -E "s/.* versionCode='([0-9]+)'.*/\1/" <<<"$badging")
      [ -f "$target/metadata/$pkg.yml" ] || { echo "::error::$repo: $target/metadata/$pkg.yml missing"; exit 1; }
      if grep -qx "${pkg}_${code}.apk" <<<"$existing"; then
        echo "$target: $pkg $code already published"
      else
        echo "$target: new $pkg $code"
        new+=("$apk=${pkg}_${code}.apk")
      fi
    done
  done < <(grep -v '^\s*#' apps.tsv | grep .)

  if [ ${#new[@]} -eq 0 ] && [ "${FORCE:-0}" != 1 ]; then
    echo "$target: up to date"
    continue
  fi

  command -v fdroid >/dev/null || pip install --quiet fdroidserver
  rm -rf "$target/repo" "$target/archive"
  mkdir -p "$target/repo"
  # Keep the versions already published, then add the new ones under fdroid's own file names.
  s3 sync "s3://$bucket/repo/" "$target/repo/" --exclude '*' --include '*.apk' --only-show-errors
  # An app moved to the other repo (or removed) has no metadata here anymore: drop its old APKs, sync --delete removes them from R2.
  for f in "$target/repo"/*.apk; do
    [ -e "$f" ] || continue
    p=$(basename "$f"); p=${p%_*}
    [ -f "$target/metadata/$p.yml" ] || { echo "$target: dropping $(basename "$f") (no metadata)"; rm "$f"; }
  done
  for n in "${new[@]}"; do cp "${n%%=*}" "$target/repo/${n#*=}"; done
  cp icon.png "$target/icon.png"  # repo icon (yfserver logo); fdroid copies config repo_icon (default icon.png) into repo/icons/
  (cd "$target" && fdroid update --pretty)
  rm -rf "$target/archive"
  s3 sync "$target/repo/" "s3://$bucket/repo/" --delete --only-show-errors
  echo "$target: published $(find "$target/repo" -maxdepth 1 -name '*.apk' | wc -l) APKs"
done
