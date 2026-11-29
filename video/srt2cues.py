# Converts the narration subtitle files (public/vo/*.srt, written by edge-tts) into src/cues.json:
# { "<scene>": [ { "start": seconds, "end": seconds, "text": "..." }, ... ] } so visuals can be cued to the voice.
import json, pathlib, re

out = {}
for srt in sorted(pathlib.Path("public/vo").glob("*.srt")):
    cues = []
    for block in srt.read_text(encoding="utf-8").strip().split("\n\n"):
        lines = block.strip().splitlines()
        m = re.match(r"(\d+):(\d+):(\d+),(\d+) --> (\d+):(\d+):(\d+),(\d+)", lines[1])
        t = [int(x) for x in m.groups()]
        start = t[0] * 3600 + t[1] * 60 + t[2] + t[3] / 1000
        end = t[4] * 3600 + t[5] * 60 + t[6] + t[7] / 1000
        cues.append({"start": round(start, 3), "end": round(end, 3), "text": " ".join(lines[2:])})
    out[srt.stem] = cues
pathlib.Path("src/cues.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
print({k: len(v) for k, v in out.items()})
