# LIBERO-Droid Rollouts

A static viewer for DROID policy rollouts on **LIBERO-Droid**. It covers the 40 LIBERO tasks (Spatial, Object, Goal, Long), rendered with the DROID scene and Filament renderer, with five starts per task and 200 rollouts per policy.

**Live:** https://bell-boy.github.io/libero-droid-rollouts/

| Policy | Success | Task progress |
|---|---|---|
| π0.5 DROID (joint position) | 29.0% | 41.0% |
| MolmoBot-DROID | 10.5% | 26.3% |
| FLUX 3 Action DROID (step-distilled FP8r) | 10.0% | 22.8% |
| π0-FAST-DROID | 1.5% | 9.1% |
| PaliGemma Diffusion DROID | 1.5% | 8.2% |
| PaliGemma FAST+ DROID | 0.0% | 5.5% |

Success is the native LIBERO task predicate. Task progress gives partial credit for milestones (grasp, deliver, …).

## Using the viewer

- Pick a task on the left. The dots show successes per policy, one dot per trial.
- Pick a trial. All policies play **in sync** from the same start: trial *n* uses the same LIBERO init state and sampling seed for every policy.
- The **Stats** tab breaks success rate and task progress down by suite and by task; click a task row to jump to its videos.
- Click a policy card at the top to hide or show it. Links are shareable: `#<suite>/<task_id>/<trial>`.
- Keys: `space` play/pause, `←`/`→` step one frame (`shift` for 10 frames), `[`/`]` change trial, `j`/`k` change task.

Each video shows the exterior camera (left) and the wrist camera (right) at 15 fps.

## Layout

```
index.html  style.css  app.js     # the viewer (no build step)
data.json                         # per-episode metadata
videos/<policy>/<suite>/<task_id>-<trial>.mp4
scripts/build.py                  # regenerates videos/ and data.json
```

## Rebuilding

Each source is a run directory from the LIBERO-Droid `modal_compare.py` evaluation, laid out as `<suite>/<task_id>/<trial>/{trajectory.mp4, episode.json}`:

```sh
python3 scripts/build.py \
  pi05=…/paired20261125/droid_filament \
  molmobot=…/molmobot20261130/droid_filament_molmobot \
  pi0_fast=…/pi0fast20261201/droid_filament_pi0_fast \
  paligemma_diffusion=…/paligemma20261130/droid_filament_diffusion \
  paligemma_fast=…/paligemmafast20261130/droid_filament_fast
```

Videos are remuxed with `+faststart` and not re-encoded. Three PaliGemma FAST+ videos were truncated during the run (Spatial 3/trial 2, Spatial 6/trial 2, Object 8/trial 3, all failures). Their metadata still counts toward the metrics, and the viewer shows those videos as unavailable.

### Add FLUX 3 Action DROID

After downloading the completed DROID Filament run from Modal, add its 200 episodes to the existing viewer data and remux its videos:

```sh
python3 scripts/build.py flux3_action=../LIBERO-Droid/outputs/droid_filament_flux3_action
```

The source uses the step-distilled FP8r checkpoint, with a black image for its right exterior input because LIBERO-Droid renders one exterior camera.

To preview locally: `python3 -m http.server` and open http://localhost:8000.
