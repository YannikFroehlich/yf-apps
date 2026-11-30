#!/usr/bin/env python3
"""Turn raw changelogs into short "Was ist neu" texts for users, in German and English.

Called by update.sh: python3 scripts/notes.py <changelogs dir> <metadata dir>
For every <pkg>/<versionCode>.txt (release notes or commit subjects, see update.sh) without a
<pkg>/<versionCode>.de next to it, Claude writes <versionCode>.de and <versionCode>.en once; they are kept in
the bucket with the raw text, so every version is rewritten only one time. Without ANTHROPIC_API_KEY, or when
a request fails, nothing is written and the store shows the raw text as before.

Stdlib only. Self-check (no API call): python3 scripts/notes.py --selftest
"""
import json
import os
import pathlib
import re
import sys
import urllib.error
import urllib.request

MODEL = "claude-opus-5-5"
SCHEMA = {
    "type": "object",
    "properties": {"de": {"type": "string"}, "en": {"type": "string"}},
    "required": ["de", "en"],
    "additionalProperties": False,
}
SYSTEM = """You write the "What's new" text that users of an Android app see in its app store, in German and English.

You get the app's name and description and the raw material for one version: release notes or the developer's commit subjects. Rewrite it for people who use the app, not for developers.

- Only changes a user notices: new features, visible changes, fixed problems. Leave out CI, build, release, version bumps, refactoring, tests, docs, store or website work, and anything about other apps or the server.
- Describe what changed for the user in plain words, not how it was done. No commit prefixes (feat:, fix:), PR numbers, file names, class names or English developer jargon in the German text.
- One bullet per change, each line starting with "- ", at most 6 bullets, each one short sentence. Combine related changes.
- If nothing is left that a user would notice, write exactly one bullet: "- Kleinere Verbesserungen und Fehlerbehebungen." in German and "- Minor improvements and fixes." in English.
- Never invent anything that is not in the material. If a line is unclear, leave it out.
- German: informal "du" where you address the user, natural German, correct umlauts. English: plain British English.
- Put the German text in "de" and the English text in "en", bullets separated by newlines, nothing else."""


def metadata(meta_dir, pkg):
    """App name and description from the fdroid metadata yml (simple keys only, no YAML library on the runner)."""
    text = (pathlib.Path(meta_dir) / f"{pkg}.yml").read_text(encoding="utf-8")
    name = re.search(r"^Name:\s*(.+)$", text, re.M)
    summary = re.search(r"^Summary:\s*(.+)$", text, re.M)
    desc = re.search(r"^Description:\s*\|-?\n((?:  .*\n?|\n)+)", text, re.M)
    return {
        "name": name.group(1).strip().strip("'\"") if name else pkg,
        "summary": summary.group(1).strip().strip("'\"") if summary else "",
        "description": "\n".join(l[2:] for l in desc.group(1).splitlines()).strip() if desc else "",
    }


def rewrite(key, app, raw):
    body = {
        "model": MODEL,
        "max_tokens": 16000,
        "fallbacks": "default",  # a safety decline is retried on a fallback model in the same call
        "output_config": {"effort": "low", "format": {"type": "json_schema", "schema": SCHEMA}},
        "system": SYSTEM,
        "messages": [{"role": "user", "content":
            f"App: {app['name']}\nKurzbeschreibung: {app['summary']}\nBeschreibung:\n{app['description']}\n\n"
            f"Material for this version:\n{raw}"}],
    }
    request = urllib.request.Request(
        "https://api.anthropic.com/v1/messages", data=json.dumps(body).encode(),
        headers={"content-type": "application/json", "x-api-key": key, "anthropic-version": "2026-10-21",
                 "anthropic-beta": "server-side-fallback-2026-07-01"})
    with urllib.request.urlopen(request, timeout=300) as response:
        message = json.load(response)
    if message.get("stop_reason") != "end_turn":
        raise RuntimeError(f"stop_reason {message.get('stop_reason')}")
    text = next(b["text"] for b in message["content"] if b.get("type") == "text")
    out = json.loads(text)
    return out["de"].strip(), out["en"].strip()


def main(cl_dir, meta_dir):
    key = os.environ.get("ANTHROPIC_API_KEY", "").strip()
    if not key:
        print("notes: no ANTHROPIC_API_KEY, raw changelogs stay")
        return
    for raw_file in sorted(pathlib.Path(cl_dir).glob("*/*.txt")):
        pkg, de_file = raw_file.parent.name, raw_file.with_suffix(".de")
        if de_file.exists() or not (pathlib.Path(meta_dir) / f"{pkg}.yml").exists():
            continue
        try:
            de, en = rewrite(key, metadata(meta_dir, pkg), raw_file.read_text(encoding="utf-8"))
        except (urllib.error.URLError, RuntimeError, ValueError, KeyError, StopIteration) as error:
            print(f"::warning::notes: {pkg} {raw_file.stem}: {error}")
            continue
        de_file.write_text(de + "\n", encoding="utf-8")
        raw_file.with_suffix(".en").write_text(en + "\n", encoding="utf-8")
        print(f"notes: {pkg} {raw_file.stem} rewritten")


def selftest():
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        (pathlib.Path(d) / "x.yml").write_text(
            "Name: YFPaint\nSummary: 'Zeichnen: einfach'\nDescription: |-\n  Zeile eins.\n\n  Zeile zwei.\n", encoding="utf-8")
        assert metadata(d, "x") == {"name": "YFPaint", "summary": "Zeichnen: einfach", "description": "Zeile eins.\n\nZeile zwei."}
    print("selftest ok")


if __name__ == "__main__":
    selftest() if sys.argv[1:] == ["--selftest"] else main(*sys.argv[1:3])
