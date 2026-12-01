#!/usr/bin/env python3
"""Collect LIBERO-Droid rollout videos into this site.

Each source directory is a run root laid out as <suite>/<task_id>/<trial>/
{trajectory.mp4, episode.json}, as written by benchmark_scripts/modal_compare.py.

    python scripts/build.py pi05=/path/to/droid_filament molmobot=/path/... ...

Videos are remuxed (no re-encode) with +faststart so they stream on Pages, and
written to videos/<model>/<suite>/<task_id>-<trial>.mp4. Metadata goes to data.json.
"""
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

MODELS = {
    "pi05": dict(label="π0.5 DROID", detail="joint position", color="#2f5a9e"),
    "molmobot": dict(label="MolmoBot-DROID", detail="allenai/MolmoBot-DROID", color="#137a6b"),
    "pi0_fast": dict(label="π0-FAST-DROID", detail="pi0_fast_droid", color="#a8395a"),
    "paligemma_diffusion": dict(label="PaliGemma Diffusion", detail="DROID", color="#ad5a22"),
    "paligemma_fast": dict(label="PaliGemma FAST+", detail="DROID", color="#744f9e"),
}
SUITES = [
    ("libero_spatial", "Spatial"),
    ("libero_object", "Object"),
    ("libero_goal", "Goal"),
    ("libero_10", "Long"),
]


def playable(path):
    probe = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                           capture_output=True)
    return probe.returncode == 0


def remux(src, dst):
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.exists() and dst.stat().st_mtime >= src.stat().st_mtime:
        return
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", str(src), "-c", "copy", "-movflags", "+faststart", str(dst)],
        check=True,
    )


def main(args):
    sources = dict(a.split("=", 1) for a in args)
    missing = set(MODELS) - set(sources)
    if missing:
        sys.exit(f"missing sources for: {', '.join(sorted(missing))}")

    tasks = {}
    jobs = []
    for model, src in sources.items():
        for ep_path in sorted(Path(src).glob("*/*/*/episode.json")):
            ep = json.loads(ep_path.read_text())
            suite, task_id, trial = ep["suite"], int(ep["task_id"]), int(ep["trial"])
            video = ep_path.with_name("trajectory.mp4")
            rel = f"videos/{model}/{suite}/{task_id}-{trial}.mp4"
            if video.exists() and playable(video):
                jobs.append((video, ROOT / rel))
            else:
                # Keep the episode in the metrics; the viewer shows the video as unavailable.
                print(f"unplayable video, metadata only: {video}", file=sys.stderr)
                rel = None
            t = tasks.setdefault((suite, task_id), dict(suite=suite, task_id=task_id, prompt=ep["task"], runs={}))
            t["runs"].setdefault(model, []).append(dict(
                trial=trial,
                success=bool(ep["success"]),
                tp=round(float(ep["tp"]), 4),
                steps=int(ep["steps"]),
                milestones={k: float(v) for k, v in ep["milestones"].items() if k != "success"},
                video=rel,
            ))

    with ThreadPoolExecutor(8) as pool:
        list(pool.map(lambda j: remux(*j), jobs))

    suite_order = {s: i for i, (s, _) in enumerate(SUITES)}
    ordered = sorted(tasks.values(), key=lambda t: (suite_order[t["suite"]], t["task_id"]))
    for t in ordered:
        for runs in t["runs"].values():
            runs.sort(key=lambda r: r["trial"])

    data = dict(
        models=[dict(id=k, **v) for k, v in MODELS.items()],
        suites=[dict(id=s, label=l) for s, l in SUITES],
        tasks=ordered,
    )
    (ROOT / "data.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    counts = {m: sum(len(t["runs"].get(m, [])) for t in ordered) for m in MODELS}
    print(f"{len(ordered)} tasks, {len(jobs)} videos", counts)


if __name__ == "__main__":
    main(sys.argv[1:])
