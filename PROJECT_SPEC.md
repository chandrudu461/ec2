# Design Under Load

This is the authoritative project spec. SCRIPT.md is the publication copy and PROJECT_MEMORY.md captures cross-session context.

## 1. Pilot scope and production choices — 2026-12-04

- One English vertical Short, 50–60 seconds, plus a separate PNG. The story starts on two confirmed 7 PM cricket turf bookings, then rewinds into a two-lane request trace. The term “race condition” appears after the bad outcome.
- Model fixed predefined slots, with slot ID as the unique key in the bookings table. Chose this model over arbitrary time intervals because the example needs a single shared key for both requests. A duplicate insert maps to “Slot already booked.”
- Chose local Kokoro-82M v1.0 ONNX with the built-in `af_heart` voice over a hosted TTS API because synthesis must run on the computer without a paid API or voice cloning. Chose measured chunk clocks over an estimated words-per-minute timeline so narration changes can regenerate visual timing.
- Use the installed official Remotion agent skill. Compose reusable phones, requests, captions and a database with a separate thumbnail still. The original dark teal and lime treatment uses the supplied description because this chat has no reference-media attachment.
- This chat exposes a local Mac shell. Codex lists a saved cloud configuration, but its handoff tool cannot move this chat to cloud. Proceed on the Mac for this render. No YouTube upload, purchase, voice cloning or scheduled run.
- Verification at this stage: script drafted and project being scaffolded. Resume with synthesis, composition, render and playback verification.

## 2. First render and revision — 2026-12-04

- The first complete export was 51.80 seconds. Frame sampling showed two fresh rechecks before either save, then the race condition label and the database fix. Each of the 14 rendered narration chunks matched its source waveform at its caption frame.
- The current implementation uses Remotion’s `Html5Audio` for local PCM WAVs. The `@remotion/media` import caused “Waiting for root component to load” in the CLI renderer, including when exporting a still. A minimal still rendered with the same bundled browser, and the real compositions rendered after switching audio components. Chose to keep the bundled browser.
- Split the closing narration into two clips because the first phone-size review showed a four-line caption. The close now introduces its final visual emphasis when the second clip starts. Resume with final export checks and source archive.

## 3. Final pilot delivered — 2026-12-04

- Current state / resume here. Final render is `out/design-under-load-pilot.mp4`. It is 51.50 seconds of H.264 video at 1080 × 1920, 30 fps and yuv420p, with AAC narration and burned-in captions. The separate 1080 × 1920 PNG is `out/thumbnail.png`. Publication copy and suggested title are in `SCRIPT.md`.
- Verified the final MP4 decodes end to end. All 15 Kokoro audio chunks match their source waveforms at their assigned caption frames (minimum correlation 0.9987), with a peak of −1.99 dBFS. Checked the thumbnail and sampled rendered frames for the opening, rewind, checks, database constraint, inserts and ending. Inspected key frames at 360 × 640 and saw no clipped labels or captions.
- Verified Remotion Studio loads the pilot, lint and type checks pass, and the pinned npm dependency tree reports zero audit findings. The project archive includes the source, lockfile, generated cue data and 15 WAVs, plus instructions for regenerating narration and rendering.
- Open follow-up. A future cloud or scheduled run would require an explicit request and a cloud configuration with this project available. The pilot was rendered and verified on the Mac. Cloud rendering, publishing and scheduling remain untested and unperformed.

## 4. Per-episode automation estimate — 2026-12-04

- The user accepted the pilot and requested a per-video API cost estimate for a future topic/reference-to-video pipeline. They will handle EC2. The current request is estimation only.
- Estimate assumes the model supplies a script, structured scene settings, title and thumbnail copy, with a review and small revision. Local Kokoro and reusable Remotion scenes produce the files. Budget 5,000–15,000 inputs and 2,000–6,000 billable outputs per Short for a topic or short text reference. A full video reference adds model-specific media tokens.
- Rates checked against official provider pages on 2026-12-04. The estimate is based on list rates and assumed token counts. An automated pipeline, model choice, and measured per-episode usage are open.

## 5. EC2 production workflow — 2026-12-04

- User asked to replace the tracked contents of `chandrudu461/ec2` and push the complete workflow. Use a normal commit on its default branch so the prior version can be recovered. The user owns EC2 provisioning.
- Use a persistent local job queue with a single worker plus a CLI for direct and offline use. Chose a disk queue over adding a database or managed queue because one EC2 instance is the stated deployment. Store one immutable input and isolated render outputs per job.
- Limit model output to a validated episode document. Chose reusable scene types over generated executable code so API use stays bounded and render behavior can be verified. Support OpenAI and Gemini with direct HTTP calls. OpenAI or Gemini can analyze local reference frames; public URL support uses provider tools.
- Use the pilot’s visual language and Kokoro timing approach. Measure speech before rendering, and verify output with FFmpeg/FFprobe. Stage deployment locally and push code only.
- Resume with implementation and offline verification. Live paid-provider and EC2 runs are pending.

## 6. Native verification and Linux image — 2026-12-05

- The workflow accepts an idea, text or reference and emits scene JSON, script, token counts, a verified H.264/AAC MP4, and a separate PNG. Keep the approved pilot in its original workspace. The repository fixture exercises the reusable renderer.
- Local proof: all four tests, lint, and type checks passed. The offline CLI rendered and verified a 53.547-second 1080 × 1920 Short with real Kokoro audio. Sampled frames and the thumbnail were inspected at phone size. The authenticated HTTP service accepted a text-file reference, completed the job with a mocked OpenAI adapter and real media processing, and returned the MP4 and usage report.
- Linux proof: Docker Compose config validates and the Linux arm64 image builds. The container boots as the non-root Node user and serves its health endpoint. An authenticated container job is in progress. Live provider calls and deployment on EC2 have not been performed.

## 7. Release verification — 2026-12-05

- Current state / resume here. The Linux arm64 container completed an authenticated HTTP job using mocked OpenAI responses and real Kokoro, Remotion, and FFmpeg. Its output verified at 53.547 seconds, H.264/AAC, 1080 × 1920, 30 fps, with a separate PNG. The native offline run and mocked adapter tests also passed.
- The replacement commit removes the previous tracked application and PEM file from the branch tip. Earlier Git commits remain recoverable. No API key, service token, weights, or generated media is tracked.
- To deploy, provision EC2 with Docker and Compose, configure one provider and the service token in `.env`, then use the documented `docker compose up --build -d` entry point. Paid provider calls, EC2 deployment, and Linux amd64 rendering remain unverified. The next production check is one real idea-to-video job with the selected provider on the intended instance.

## 8. Telegram delivery and editorial update — 2026-12-05

- Optional Telegram delivery sends a verified MP4 and its custom cover to one paired private chat. Chose the common generation path so queued and CLI renders behave the same. Output is committed before sending. Persist the delivery result and leave ambiguous uploads for manual inspection because Telegram may already have posted the message.
- A dedicated thumbnail layout and marked status cards improve the opening and cover. The authoring prompts prioritize a concrete opening, one causal mechanism, shorter caption lines, and a concise takeaway. The episode JSON contract and offline path still work with existing plans.
- Verified seven tests, lint, type checks and a full fixture render with a mocked Telegram response. Checked the cover and opening frame at phone size. Live Telegram delivery requires BotFather pairing on the host, as documented in the README.
