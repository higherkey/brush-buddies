# Branch Notes: feat/profile-progress-tools

## 1. Discoveries & Deviations
- Hidden progress tools edit only the active guest or owned account profile; the entry code is a UI shortcut, not authentication.
- Daily visitors are randomly chosen and persisted for the local calendar day; jellyfish has no default priority.
- Fixed stale visitors in apps left open overnight and Simple settings overriding Adventure; avoid consecutive-day repeats and preserve active trips during normal rollover.
- Current-profile editing uses Neon owner RLS, column-limited PATCH, revision CAS and server revision trigger. Preserve credited sessions during edits/undo; fresh baseline on sync carries changes across devices. Migration 002 applied to the verified dedicated project.
- Home now prioritizes the visitor, scene and timer: single Settings header action, compact mode switch, clearer visitor/unlock copy, smaller buttons, subtle camera/music row, backups in Settings and collapsible credits. Mobile cap remains 430px.
- Verified 72 unit tests, four local browser suites (including 40 camera assertions), and live Neon API/browser ownership, cross-device edit/undo, stale revision and offline rejection checks. Independent security and mobile design reviewers report no remaining actionable defects.
- Follow-up: permanent buddies are earned through achievements and discoveries. Both modes show the next brushing milestone, while three Adventure trips still open the buddy's home route.
- Mirrored 39 shared animal illustrations and removed the trail's second flip. Verified the follow-up with 93 unit tests and the achievements, progress tools, and expedition browser suites.
- Dynamic audio, buddy interaction, and brush tracking: added `audio-engine.js` with master `DynamicsCompressorNode` boost, volume slider, procedural percussion/arpeggios/habitat accents/stage fanfares, and species-specific animal voices; enabled tapping the buddy directly on the Adventure trail (plus keyboard support in both modes) with cheer particles and quips; added per-stage progress/skip badges, `#skip-button`, `#progress-scrubber` to start partway through with the Adventure trail following, Screen Wake Lock, `localStorage` session auto-save/restore, and stopped-brush recovery banner (`#recover-banner`). Verified with 96 unit tests and all 6 browser suites.
- Camera mode rework & detection fixes: hid the live camera picture during normal brushing (keeping `#motion-preview` in a `1px × 1px` transparent sink so frame decoding stays active, with on-demand `#motion-preview-open` / `#motion-settings-preview` / `#motion-preview-hide` for area tweaks), added `#motion-indicator` (On / Brushing / Stopped / Move into view) + Adventure `.is-brushing` scene sync, normalized `#motion-strength`, added post-activation hysteresis (`activeUntil`) in `camera-motion.js`, and fixed `camera-worker.js` calibration loss and lip-occlusion tracking drops (`[33, 263, 168]` upper-face tracking, `0.35` MediaPipe confidence, `<= 320px` worker downscale, `clearDetectorHistory()`). Adversarial audit surfaced 7 A11y/UI/State/Concurrency defects (contrast on `--pine` and `.preview-hide-button`, `object-fit: contain` overlay alignment, `uncertain` vs `stopped`/`electric` state precedence, `resumeMotion()` preview hide, focus restore to `.camera-diagnostics summary`, and `pendingAreaPreview` race), all resolved and re-verified with 100 unit tests and all 6 local browser suites (48 camera assertions).
- Pre-commit peer review (`/peer-review-with-quality`): fixed paused-break state clearing in `jump()` / `skipStage()` / `seekToElapsed()`, Wake Lock in-flight race in `syncWakeLock()`, keyboard `ArrowUp`/`ArrowDown` stage reordering on `.stage-drag-handle`, focus-ring & progress-bar/sticker contrast in `brand.css` and `expedition.css`, and `brush-tracking-browser.cjs` parallel timing determinism; bumped `sw.js` cache to `v24`. Verified 100/100 unit tests and 6/6 browser suites.

## 2. Blockers & Risks (4a)
- Physical-phone/PWA cookie checks and live physical-webcam brushing checks remain manual. No configured SonarCloud or PR CI; runtime suites and Pages deployment are the gates.

## 3. Quick Wins (4b)
- Remove the animal's white badge while preserving portrait camera/path fixes.
- Included one-save undo, cancel-without-save, stale-reward protection and server-denied anonymous/cross-owner/identity updates.
- Made backup restore keyboard accessible and rolled back partial local-storage writes. Removed task-created synthetic accounts/profiles after live checks.
- Included keyboard-reachable backup restore and rollback if device writes fail partway through a progress edit.
- Sitewright stylesheet audits pass. HTML audit retains existing animal/stage emoji by product choice; its four-field lead-form cap does not apply to the six-field progress editor.

## 4. Deferred Items (4c)
- None.
