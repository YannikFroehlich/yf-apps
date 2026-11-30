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

# Beta channel: an app may also have a rolling pre-release tagged "beta" (built from develop). Its APK goes into the
# repo next to the stable one, and the metadata gets CurrentVersionCode = the stable version, so fdroid marks every
# newer version as release channel "Beta" in the index. YFAppstore offers those only to devices that opted in for
# that app. Beta APKs are marked with changelogs/<pkg>/<versionCode>.beta; only the current beta stays in the repo.
#
# "Was ist neu" per version: changelogs/<pkg>/<versionCode>.txt in the bucket, published as repo/changelogs.json.
# Written once per version:
# - a release tagged with exactly this version (v1.2.3 or 1.2.3): its notes, without GitHub's PR boilerplate;
# - otherwise (rolling "latest" or "beta" release, rebuilt on every push), for the version of a current release:
#   the commit subjects since the previously published version. <versionCode>.sha remembers each current
#   release's commit for that.
declare -A repo_of token_of tag_for stable_code beta_code
clean() {
  sed -E -e "/^#+ What.s Changed/d" -e '/^\*\*Full Changelog\*\*/d' -e '/^\* (Release v|chore: version)/d' \
    -e 's# by @[A-Za-z0-9_-]+ in https://github\.com/[^ ]+##' | cat -s | awk 'NF{p=1} p' | tac | awk 'NF{p=1} p' | tac
}
notes() {  # notes <dir> <pkg> <versionCode> <versionName>
  local cl=$1 pkg=$2 code=$3 name=$4 repo=${repo_of[$2]:-} body= tag prev
  local f="$cl/$pkg/$code" cur=${tag_for[$2:$3]:-}
  [ -n "$repo" ] || return 0
  mkdir -p "$cl/$pkg"
  [ -z "$cur" ] || [ -f "$f.sha" ] || GH_TOKEN=${token_of[$pkg]} gh api "repos/$repo/commits/$cur" -q .sha > "$f.sha"
  [ ! -f "$f.txt" ] || return 0
  for tag in "v$name" "$name"; do
    body=$(GH_TOKEN=${token_of[$pkg]} gh release view -R "$repo" "$tag" --json body -q .body 2>/dev/null) && break || body=
  done
  if [ -n "$body" ]; then
    clean <<<"$body" > "$f.txt"
  elif [ -f "$f.sha" ]; then
    prev=$(ls "$cl/$pkg"/*.sha | sed -E 's#.*/([0-9]+)\.sha$#\1#' | awk -v c="$code" '$1 < c' | sort -n | tail -1)
    [ -z "$prev" ] || GH_TOKEN=${token_of[$pkg]} gh api "repos/$repo/compare/$(cat "$cl/$pkg/$prev.sha")...$(cat "$f.sha")" \
      -q '.commits[] | select(.parents | length == 1) | .commit.message | split("\n")[0]' | tail -15 | sed 's/^/* /' > "$f.txt"
  fi
  [ -s "$f.txt" ] || rm -f "$f.txt"
}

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
    tag=$(GH_TOKEN=$token gh release view -R "$repo" --json tagName -q .tagName)
    GH_TOKEN=$token gh release download -R "$repo" beta -p "$pattern" -D "$d/beta" 2>/dev/null || true  # optional
    for apk in "$d"/*.apk "$d"/beta/*.apk; do
      [ -e "$apk" ] || continue
      badging=$("$aapt2" dump badging "$apk" | head -1)
      pkg=$(sed -E "s/^package: name='([^']+)'.*/\1/" <<<"$badging")
      code=$(sed -E "s/.* versionCode='([0-9]+)'.*/\1/" <<<"$badging")
      [ -f "$target/metadata/$pkg.yml" ] || { echo "::error::$repo: $target/metadata/$pkg.yml missing"; exit 1; }
      if [[ $apk == "$d"/beta/* ]]; then
        # develop not built since the last stable release: no beta right now
        [ "$code" -gt "${stable_code[$pkg]:-0}" ] || { echo "$target: $pkg beta $code not newer than stable, skipped"; continue; }
        beta_code[$pkg]=$code; tag_for[$pkg:$code]=beta
      else
        stable_code[$pkg]=$code; tag_for[$pkg:$code]=$tag
      fi
      repo_of[$pkg]=$repo; token_of[$pkg]=$token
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
  # Changelogs: fetch the stored ones, add missing ones, publish them as changelogs.json, store them again.
  cl="$target/changelogs"
  rm -rf "$cl" && mkdir -p "$cl"
  s3 sync "s3://$bucket/changelogs/" "$cl/" --only-show-errors
  for p in "${!beta_code[@]}"; do mkdir -p "$cl/$p" && touch "$cl/$p/${beta_code[$p]}.beta"; done
  for f in "$target/repo"/*.apk; do
    [ -e "$f" ] || continue
    b=$(basename "$f" .apk); p=${b%_*}; c=${b##*_}
    if [ -f "$cl/$p/$c.beta" ] && [ "$c" != "${beta_code[$p]:-}" ]; then echo "$target: dropping old beta $b"; rm "$f"; fi
  done
  for p in "${!stable_code[@]}"; do
    m="$target/metadata/$p.yml"
    [ -f "$m" ] || continue
    sed -i '/^CurrentVersionCode:/d' "$m" && echo "CurrentVersionCode: ${stable_code[$p]}" >> "$m"
  done
  for f in "$target/repo"/*.apk; do
    [ -e "$f" ] || continue
    badging=$("$aapt2" dump badging "$f" | head -1)
    pkg=$(sed -E "s/^package: name='([^']+)'.*/\1/" <<<"$badging")
    code=$(sed -E "s/.* versionCode='([0-9]+)'.*/\1/" <<<"$badging")
    name=$(sed -E "s/.* versionName='([^']*)'.*/\1/" <<<"$badging")
    notes "$cl" "$pkg" "$code" "$name" || echo "::warning::$pkg $code: no changelog"
  done
  # fdroid only puts a changelog into the index for source-built apps (Builds:), so the store reads them from
  # repo/changelogs.json: {"<pkg>": {"<versionCode>": "text"}}. Display text only, not part of the signed index.
  python3 - "$cl" > "$target/repo/changelogs.json" <<'PY'
import json, pathlib, sys
out = {}
for f in sorted(pathlib.Path(sys.argv[1]).glob("*/*.txt")):
    out.setdefault(f.parent.name, {})[f.stem] = f.read_text().strip()
json.dump(out, sys.stdout, ensure_ascii=False, indent=1)
PY
  s3 sync "$cl/" "s3://$bucket/changelogs/" --only-show-errors
  cp icon.png "$target/icon.png"  # repo icon (yfserver logo); fdroid copies config repo_icon (default icon.png) into repo/icons/
  (cd "$target" && fdroid update --pretty)
  rm -rf "$target/archive"
  s3 sync "$target/repo/" "s3://$bucket/repo/" --delete --only-show-errors
  echo "$target: published $(find "$target/repo" -maxdepth 1 -name '*.apk' | wc -l) APKs"
done
