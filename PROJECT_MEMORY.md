# Design Under Load memory

- 2026-12-04. User wants a finished, playable pilot and separate thumbnail, with the reusable project kept for possible later scheduling. Treat scheduling, publishing, purchases and voice cloning as out of scope for the pilot. The built-in English narrator is acceptable.
- 2026-12-04. Visual teaching order matters to the user: show both requests passing their recheck before either saves, then show the two confirmations, then name the race condition. Distinguish the read for availability from the write that awards a fixed slot.
- 2026-12-04. For this pilot on macOS, the Remotion CLI gave a “Waiting for root component to load” timeout when the root transitively imported `@remotion/media`. A minimal still rendered with the same Chrome, and switching the local WAV tracks to Remotion’s `Html5Audio` restored both exports. Studio preview alone did not expose this render issue.
- 2026-12-04. User said the pilot looks fine. They will handle EC2 for any future production pipeline and want per-episode model API costs kept separate from infrastructure.
- 2026-12-05. User asked to replace the existing `chandrudu461/ec2` project and push directly. Keep the old commits recoverable. The EC2 job worker marks an interrupted in-flight job failed instead of resubmitting it after a restart, because the earlier model request may already have been billed.
