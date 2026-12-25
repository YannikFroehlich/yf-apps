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

# "Was ist neu" per version: changelogs/<pkg>/<versionCode>.txt in the bucket (raw), rewritten for users into
# <versionCode>.de / .en when someone writes a user-facing text by hand (put the file into the bucket), published
# as repo/changelogs.json and repo/changelogs-en.json.
# Written once per version:
# - a release tagged with exactly this version (v1.2.3 or 1.2.3): its notes, without GitHub's PR boilerplate;
# - otherwise (rolling "latest" release, rebuilt on every push), for the version of the current release: the commit
#   subjects since the previously published version. <versionCode>.sha remembers each version's commit for that.
declare -A repo_of token_of tag_of release_code
clean() {
  sed -E -e "/^#+ What.s Changed/d" -e '/^\*\*Full Changelog\*\*/d' -e '/^\* (Release v|chore: version)/d' \
    -e 's# by @[A-Za-z0-9_-]+ in https://github\.com/[^ ]+##' | cat -s | awk 'NF{p=1} p' | tac | awk 'NF{p=1} p' | tac
}
notes() {  # notes <dir> <pkg> <versionCode> <versionName>
  local cl=$1 pkg=$2 code=$3 name=$4 repo=${repo_of[$2]:-} body= tag sha prev
  local f="$cl/$pkg/$code"
  [ -n "$repo" ] && [ ! -f "$f.txt" ] || return 0
  mkdir -p "$cl/$pkg"
  for tag in "v$name" "$name"; do
    body=$(GH_TOKEN=${token_of[$pkg]} gh release view -R "$repo" "$tag" --json body -q .body 2>/dev/null) && break || body=
  done
  if [ -n "$body" ]; then
    clean <<<"$body" > "$f.txt"
  elif [ "$code" = "${release_code[$pkg]:-}" ]; then
    sha=$(GH_TOKEN=${token_of[$pkg]} gh api "repos/$repo/commits/${tag_of[$pkg]}" -q .sha)
    echo "$sha" > "$f.sha"
    prev=$(ls "$cl/$pkg"/*.sha | grep -v "/$code.sha$" | sort -V | tail -1 || true)
    [ -z "$prev" ] || GH_TOKEN=${token_of[$pkg]} gh api "repos/$repo/compare/$(cat "$prev")...$sha" \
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
  while read -r t repo pattern release_tag; do
    [ "$t" = "$target" ] || continue
    d="dl/${repo#*/}"
    # This repo's own release (the store app) is read with the workflow token, the others with APPS_READ_TOKEN.
    [ "$repo" = "${GITHUB_REPOSITORY:-}" ] && token=$OWN_TOKEN || token=$GH_TOKEN
    if [ -n "${release_tag:-}" ]; then
      GH_TOKEN=$token gh release download "$release_tag" -R "$repo" -p "$pattern" -D "$d" || { echo "::warning::$repo ($release_tag): no release with $pattern"; continue; }
      tag=$release_tag
    else
      GH_TOKEN=$token gh release download -R "$repo" -p "$pattern" -D "$d" || { echo "::warning::$repo: no release with $pattern"; continue; }
      tag=$(GH_TOKEN=$token gh release view -R "$repo" --json tagName -q .tagName)
    fi
    for apk in "$d"/*.apk; do
      badging=$("$aapt2" dump badging "$apk" | head -1)
      pkg=$(sed -E "s/^package: name='([^']+)'.*/\1/" <<<"$badging")
      code=$(sed -E "s/.* versionCode='([0-9]+)'.*/\1/" <<<"$badging")
      [ -f "$target/metadata/$pkg.yml" ] || { echo "::error::$repo: $target/metadata/$pkg.yml missing"; exit 1; }
      repo_of[$pkg]=$repo; token_of[$pkg]=$token; tag_of[$pkg]=$tag; release_code[$pkg]=$code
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
  # Hand-written user-facing texts (German .de, English .en) win over the raw text: changelogs.json (read by the
  # store app and the German website) gets the German one, changelogs-en.json the English one.
  # Written next to the repo and copied in after fdroid update: fdroid treats every file in repo/ as a
  # package and fails on two identical ones (no hand-written texts = German and English the same).
  python3 - "$cl" "$target" <<'PY'
import json, pathlib, sys
cl, repo = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
for lang, name in (("de", "changelogs.json"), ("en", "changelogs-en.json")):
    out = {}
    for f in sorted(cl.glob("*/*.txt")):
        nice = f.with_suffix("." + lang)
        out.setdefault(f.parent.name, {})[f.stem] = (nice if nice.exists() else f).read_text(encoding="utf-8").strip()
    (repo / name).write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
PY
  s3 sync "$cl/" "s3://$bucket/changelogs/" --only-show-errors
  cp icon.png "$target/icon.png"  # repo icon (yfserver logo); fdroid copies config repo_icon (default icon.png) into repo/icons/
  # fdroid's APK cache holds when each version was first added; without it every rebuild dates all versions "now".
  mkdir -p "$target/tmp"
  s3 cp "s3://$bucket/cache/apkcache.json" "$target/tmp/apkcache.json" --only-show-errors 2>/dev/null || echo "$target: no APK cache yet"
  (cd "$target" && fdroid update --pretty)
  cp "$target/changelogs.json" "$target/changelogs-en.json" "$target/repo/"
  s3 cp "$target/tmp/apkcache.json" "s3://$bucket/cache/apkcache.json" --only-show-errors
  rm -rf "$target/archive"
  # windows.json is written below, not by fdroid: without the exclude --delete removed it until then (404, YFSRV-39).
  s3 sync "$target/repo/" "s3://$bucket/repo/" --delete --exclude windows.json --only-show-errors
  echo "$target: published $(find "$target/repo" -maxdepth 1 -name '*.apk' | wc -l) APKs"
done

# Windows catalogs for the web store and YFAppCenter:
# - windows.tsv -> s3://yf-apps/repo/windows.json (public)
# - private-windows.tsv -> s3://yf-apps-private/repo/windows.json (behind login)
# ({repo: {version, date, name, size, url, sha256, key}}). Every run, cheap; a failing app is left out, never fatal.
build_windows_catalog() {
  local tsv=$1 bucket=$2 label=$3
  [ -f "$tsv" ] || return 0
  {
    echo '{'
    first=1
    while read -r repo pattern key release_tag; do
      local tag_args=()
      [ -n "${release_tag:-}" ] && tag_args=("$release_tag")
      entry=$(GH_TOKEN=${OWN_TOKEN:-$GH_TOKEN} gh release view "${tag_args[@]}" -R "$repo" --json tagName,publishedAt,assets \
        --jq "{tag: (.tagName | ltrimstr(\"v\")), date: .publishedAt, asset: ([.assets[] | select(.name | test(\"$pattern\"))][0])}
              | select(.asset) | {version: ((.asset.name | try (capture(\"Setup-(?<v>.+)[.]exe$\").v) catch null) // .tag), date, name: .asset.name, size: .asset.size, url: .asset.url,
                                 sha256: (.asset.digest // \"\" | ltrimstr(\"sha256:\")), key: \"$key\"}" 2>/dev/null) || continue
      [ -n "$entry" ] || { echo "::warning::$label: $repo has no asset matching $pattern" >&2; continue; }
      [ $first = 1 ] || echo ','
      first=0
      printf '"%s": %s\n' "$repo" "$entry"
    done < <(grep -v '^\s*#' "$tsv" | grep .)
    echo '}'
  } > "${label}.json"
  python3 -m json.tool "${label}.json" > /dev/null && s3 cp "${label}.json" "s3://$bucket/repo/windows.json" --content-type application/json --only-show-errors \
    && echo "$label: $(python3 -c "import json; print(len(json.load(open('${label}.json'))))") apps" || echo "::warning::${label}.json not published"
}

build_windows_catalog windows.tsv yf-apps windows
build_windows_catalog private-windows.tsv yf-apps-private private-windows
