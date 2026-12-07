# Recorded demo

[docs/media/demo.webm](media/demo.webm) is a silent screen recording (about 70 seconds, captions on screen) of the real app on synthetic data. Open it from the file view on GitHub, or play it locally.

**Not a medical device and gives no clinical advice.** Synthetic patients only.

## What it shows, in order
1. The SMART launcher in front of a local HAPI server, then a launch for one patient (a real launch, with a token; not a mock).
2. The controller and rescue strips: confirmed, provisional and not-known days drawn differently (shape and pattern), and each figure saying how many days it rests on.
3. A not-known day selected: "not known", never zero. A provisional day selected: both inhalers, the state and the source record.
4. Lung function as points, no line and no verdict; a reading's source record.
5. Last sync for each sensor, with the reminder that a sync does not mean every puff arrived.
6. Late data landing: a second patient opened on the 2026-09-15 late-sync export, the 2026-10-22 export loaded into the server, then Refresh data: the changed days are marked "updated" and the last sync moves.
7. The summary box.

## The summary box is in its "unavailable" state
**No model was called and no money was spent.** The recording was made with no `ANTHROPIC_API_KEY` in the summary service, so the box says the summary is "not available right now" and the strips stand alone. It does not show a summary. A recording of a real summary needs a key, a cost cap and Dan's go-ahead ([ADR 0015](adr/0015-first-paid-run-protocol.md)); this one does not.

Compose reads an untracked `.env` as well as the shell, so unsetting the variable is not enough if `.env` holds a key. The recording was made with `ANTHROPIC_API_KEY=` (empty) in the shell, which takes precedence over `.env`, and the container's key was checked to be empty before recording.

## Making it again
With the stack up and loaded (`scripts/demo.sh`) and the key empty:

```bash
cd app
ANTHROPIC_API_KEY= RECORD=1 npx playwright test e2e/record-demo.spec.ts
```

The script ([app/e2e/record-demo.spec.ts](../app/e2e/record-demo.spec.ts)) skips itself without `RECORD=1`, so CI never runs it. It loads the earlier export, drives the app, and puts the full export back at the end. Playwright writes a webm to `app/test-results/demo-video/`, and the script copies it to `docs/media/demo.webm`. The captions are drawn over the page by the script, outside the app's own markup.

## Format and where it lives
A webm in the repo, under 1 MB. No ADR: it is a media file, easy to replace, and the format and the place are not decisions that are costly to reverse. The cost is that a replaced video stays in git history, so a re-recording adds its size to the repository for good; if the video is re-recorded often, move it out of git and link to it. The raw recording from Playwright was about 7 MB; it was re-encoded to VP9 at a lower frame rate with the ffmpeg build that ships with Playwright.
