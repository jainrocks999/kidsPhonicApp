#!/usr/bin/env python3
"""
Generate the voice lines the app still speaks with device TTS, as real mp3 clips, using
Chatterbox (MIT, runs locally) cloned from one of our existing recordings so the voice matches.

  Lines (written under rn_assets/audio/):
    level_N/unit_NN/<lessonKey>/03_stretch.mp3   stretched word, e.g. "C-C-Cat" — stitched from the
                                                 recorded phoneme/rime/vocab clips; TTS only for
                                                 pieces without a clip            (every lesson)
    level_N/unit_NN/<lessonKey>/04_sentence.mp3  lesson sentence                     (every lesson)
    letters/is_for_<a>.mp3                       "A is for"                          (level 1)
    letters/story_<a>.mp3                        "The A story"                       (level 1)

  Usage (from the repo root, inside the venv — see the setup steps in the PR / chat):
    python scripts/generate-tts-lines.py --manifest       # 1. write scripts/tts_lines.csv, check/edit texts
    python scripts/generate-tts-lines.py --limit 5        # 2. try a few, listen
    python scripts/generate-tts-lines.py                  # 3. generate everything still missing
    python scripts/generate-tts-lines.py --force --only L2U01   # redo some lines
  Then: npm run assets   (registers the new files with Metro)

The app plays a clip when it exists and falls back to TTS when it doesn't, so this can be run
in parts. Needs ffmpeg (brew install ffmpeg).
"""
import argparse
import csv
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "rn_assets"
AUDIO = ASSETS / "audio"
MANIFEST = ROOT / "scripts" / "tts_lines.csv"

# Voice references (cloned). Sound-step lines take the teacher voice; letter-story lines sit next
# to the vocab clips, so they take that voice (several short vocab clips joined into one ~10 s ref).
DEFAULT_REF_SOUND = "audio/level_1/unit_01/L1U01_A_apple/00_sound_intro.mp3"
DEFAULT_REF_LETTERS_DIR = "audio/level_1/unit_01/L1U01_A_apple/vocab"


def slug(word: str) -> str:
    return re.sub(r"[\s-]+", "_", word.lower())


def lesson_dir(level: dict, unit: dict, lesson: dict) -> str:
    """Same as lessonAssetKey()/lessonDir() in src/ — keep in sync."""
    key = f"{level['id']}U{unit['number']:02d}_{lesson['letter']}_{slug(lesson['words'][0]['word'])}"
    return f"audio/level_{level['number']}/unit_{unit['number']:02d}/{key}"


# onsets/ first: its consonant clips are clearer and much louder than phonemes/ (phonemes/c.mp3 is
# a ~0.14 s, -29 dB burst that sounded like a click next to the word).
SOUND_DIRS = ("audio/onsets", "audio/phonemes", "audio/rimes", "audio/find_rime")


def stretched_parts(level: dict, lesson_d: str, stretched: str) -> str:
    """
    "C-C-Cat" is a phonics segmentation — each piece is a *sound*, which TTS reads badly (letter
    names, or garbled). So stitch it from our real recordings: phoneme/rime clips for the sounds and,
    in level 1, the vocab clip for the final word. Pieces with no clip fall back to TTS.
    Returned as CSV text: parts joined by " | ", a part is "file:<path>" or words to speak.
    """
    segs = stretched.split("-")
    parts = []
    for i, seg in enumerate(segs):
        if level["number"] == 1 and i == len(segs) - 1:
            vocab = sorted((ASSETS / lesson_d / "vocab").glob("01_*.mp3"))
            if vocab:
                parts.append(f"file:{vocab[0].relative_to(ASSETS)}")
                continue
        found = next((f"{d}/{seg.lower()}.mp3" for d in SOUND_DIRS if (ASSETS / d / f"{seg.lower()}.mp3").exists()), None)
        parts.append(f"file:{found}" if found else seg.lower())
    return " | ".join(parts)


def build_lines() -> list[dict]:
    cur = json.loads((ASSETS / "data" / "curriculum.json").read_text())
    lines, letters = [], {}
    for level in cur["levels"]:
        for unit in level["units"]:
            for lesson in unit["lessons"]:
                d = lesson_dir(level, unit, lesson)
                key = d.rsplit("/", 1)[1]
                if lesson.get("stretchedWord"):
                    lines.append({"id": f"{key}/stretch", "group": "sound", "path": f"{d}/03_stretch.mp3",
                                  "text": stretched_parts(level, d, lesson["stretchedWord"])})
                if lesson.get("sentence"):
                    lines.append({"id": f"{key}/sentence", "group": "sound", "path": f"{d}/04_sentence.mp3",
                                  "text": lesson["sentence"]})
                if level["number"] == 1:
                    letters.setdefault(lesson["displayLetter"][0].upper(), True)
    for L in letters:
        lines.append({"id": f"letter/{L}/is_for", "group": "letters",
                      "path": f"audio/letters/is_for_{L.lower()}.mp3", "text": f"{L} is for"})
        lines.append({"id": f"letter/{L}/story", "group": "letters",
                      "path": f"audio/letters/story_{L.lower()}.mp3", "text": f"The {L} story"})
    return lines


def read_manifest() -> list[dict]:
    with MANIFEST.open(newline="") as f:
        return list(csv.DictReader(f))


def write_manifest(lines: list[dict]) -> None:
    with MANIFEST.open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["id", "group", "path", "text"])
        w.writeheader()
        w.writerows(lines)


def ffmpeg(*args: str) -> None:
    subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", *args], check=True)


def make_refs(tmp: Path, ref_sound: str | None, ref_letters: str | None) -> dict[str, str]:
    """Chatterbox wants a wav reference of ~5–15 s."""
    refs = {}
    sound_src = Path(ref_sound) if ref_sound else ASSETS / DEFAULT_REF_SOUND
    refs["sound"] = str(tmp / "ref_sound.wav")
    ffmpeg("-i", str(sound_src), "-ac", "1", "-t", "15", refs["sound"])

    refs["letters"] = str(tmp / "ref_letters.wav")
    if ref_letters:
        ffmpeg("-i", ref_letters, "-ac", "1", "-t", "15", refs["letters"])
    else:
        clips = sorted((ASSETS / DEFAULT_REF_LETTERS_DIR).glob("*.mp3"))
        lst = tmp / "concat.txt"
        lst.write_text("".join(f"file '{c}'\n" for c in clips))
        ffmpeg("-f", "concat", "-safe", "0", "-i", str(lst), "-ac", "1", "-ar", "24000", "-t", "15", refs["letters"])
    return refs


def load_model(device: str):
    import torch

    if device == "auto":
        device = "mps" if torch.backends.mps.is_available() else "cpu"
    # Chatterbox checkpoints were saved on CUDA; on a Mac, map them to our device.
    original = torch.load

    def patched(*a, **kw):
        kw.setdefault("map_location", torch.device(device))
        return original(*a, **kw)

    torch.load = patched
    from chatterbox.tts import ChatterboxTTS

    print(f"loading Chatterbox on {device} (first run downloads the model)…")
    return ChatterboxTTS.from_pretrained(device=device)


# Trim leading/trailing silence, then match the app's other clips: mono, 44.1 kHz, 64 kbps, no tags.
TRIM = ("silenceremove=start_periods=1:start_threshold=-45dB,areverse,"
        "silenceremove=start_periods=1:start_threshold=-45dB,areverse")
GAP_S = 0.45  # pause between the pieces of a stretched word
# Gentler trim for short sound clips (keeps a plosive's quiet onset) + a little padding.
TRIM_SOFT = ("silenceremove=start_periods=1:start_threshold=-55dB,areverse,"
             "silenceremove=start_periods=1:start_threshold=-55dB,areverse,"
             "adelay=40,apad=pad_dur=0.04")


def peak_db(path: Path) -> float:
    r = subprocess.run(["ffmpeg", "-nostdin", "-i", str(path), "-af", "volumedetect", "-f", "null", "-"],
                       capture_output=True, text=True)
    m = re.search(r"max_volume: (-?[\d.]+) dB", r.stderr)
    return float(m.group(1)) if m else 0.0


def normalize(path: Path, out: Path, target_db: float = -1.5) -> None:
    """Peak-normalize so every piece of a stretched word is equally loud."""
    ffmpeg("-i", str(path), "-af", f"volume={target_db - peak_db(path):.1f}dB", str(out))


def tts_wav(model, text: str, ref: str, args, out: Path, tmp: Path) -> None:
    """Speak `text` → trimmed, slowed (--speed) 44.1 kHz mono wav."""
    import torchaudio as ta

    wav = model.generate(text, audio_prompt_path=ref, exaggeration=args.exaggeration, cfg_weight=args.cfg)
    raw = tmp / "raw.wav"
    ta.save(str(raw), wav, model.sr)
    ffmpeg("-i", str(raw), "-af", f"atempo={args.speed},{TRIM}", "-ac", "1", "-ar", "44100", str(out))


def to_mp3(src: Path, out: Path) -> None:
    ffmpeg("-i", str(src), "-ac", "1", "-ar", "44100", "-b:a", "64k", "-map_metadata", "-1", str(out))


def stitch(model, line: dict, ref: str, args, tmp: Path) -> Path:
    """Build a stretched word from its " | " parts (recorded clips + TTS pieces) with pauses between."""
    gap = tmp / "gap.wav"
    if not gap.exists():
        ffmpeg("-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", str(GAP_S), str(gap))
    pieces = []
    for j, part in enumerate(p.strip() for p in line["text"].split("|")):
        cut, piece = tmp / f"cut{j}.wav", tmp / f"part{j}.wav"
        if part.startswith("file:"):
            ffmpeg("-i", str(ASSETS / part[5:]), "-af", TRIM_SOFT, "-ac", "1", "-ar", "44100", str(cut))
        else:
            tts_wav(model, part, ref, args, cut, tmp)
        normalize(cut, piece)
        pieces += [piece, gap]
    lst = tmp / "stitch.txt"
    lst.write_text("".join(f"file '{p}'\n" for p in pieces[:-1]))
    joined = tmp / "joined.wav"
    ffmpeg("-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(joined))
    return joined


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--manifest", action="store_true", help="only (re)write scripts/tts_lines.csv and exit")
    ap.add_argument("--force", action="store_true", help="overwrite clips that already exist")
    ap.add_argument("--only", help="only lines whose id contains this text (e.g. L2U01, letter/A, stretch)")
    ap.add_argument("--limit", type=int, help="stop after this many clips")
    ap.add_argument("--ref-sound", help="reference audio for sound-step lines (default: L1 A sound intro)")
    ap.add_argument("--ref-letters", help="reference audio for letter-story lines (default: L1 A vocab clips)")
    ap.add_argument("--exaggeration", type=float, default=0.5, help="Chatterbox emotion, 0.25–1.0 (default 0.5)")
    ap.add_argument("--cfg", type=float, default=0.3, help="Chatterbox cfg_weight; lower = slower, calmer (default 0.3)")
    ap.add_argument("--speed", type=float, default=0.85,
                    help="tempo of generated speech, pitch kept: 1.0 = as generated, 0.85 = 15%% slower (default)")
    ap.add_argument("--device", default="auto", choices=["auto", "mps", "cpu"])
    args = ap.parse_args()

    if args.manifest or not MANIFEST.exists():
        write_manifest(build_lines())
        print(f"wrote {MANIFEST.relative_to(ROOT)} — edit the 'text' column if you like, then run again")
        if args.manifest:
            return

    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg not found — brew install ffmpeg")

    todo = [l for l in read_manifest()
            if (not args.only or args.only in l["id"]) and (args.force or not (ASSETS / l["path"]).exists())]
    if args.limit:
        todo = todo[: args.limit]
    if not todo:
        print("nothing to generate — all clips exist (use --force to redo)")
        return
    print(f"{len(todo)} clips to generate")

    # Only load the model when some line actually needs TTS (stitched lines may be all recordings).
    needs_tts = any(
        not l["id"].endswith("/stretch") or any(not p.strip().startswith("file:") for p in l["text"].split("|"))
        for l in todo
    )
    model = load_model(args.device) if needs_tts else None
    with tempfile.TemporaryDirectory() as t:
        tmp = Path(t)
        refs = make_refs(tmp, args.ref_sound, args.ref_letters)
        for i, line in enumerate(todo, 1):
            out = ASSETS / line["path"]
            out.parent.mkdir(parents=True, exist_ok=True)
            print(f"[{i}/{len(todo)}] {line['id']}: {line['text']!r}")
            try:
                ref = refs[line["group"]]
                if line["id"].endswith("/stretch"):
                    to_mp3(stitch(model, line, ref, args, tmp), out)
                else:
                    wav = tmp / "line.wav"
                    tts_wav(model, line["text"], ref, args, wav, tmp)
                    to_mp3(wav, out)
            except Exception as e:  # keep going; rerun later picks up what's missing
                print(f"   ✗ failed: {e}")
    print("done. next: npm run assets   (then reload the app)")


if __name__ == "__main__":
    main()
