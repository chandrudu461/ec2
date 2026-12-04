# Design Under Load

Turn a system-design topic or reference into a narrated, captioned 50–60 second vertical Short, thumbnail, script, and title. One hosted model drafts and reviews an episode. Kokoro-82M with the built-in English voice `af_heart` runs on the same machine as Remotion and FFmpeg.

## Run on EC2

Install Docker Engine and its Compose plugin. Clone this repository, then run:

```sh
cp .env.example .env
openssl rand -hex 32
```

Put the generated secret in `SERVICE_TOKEN` in `.env`. Set `MODEL_PROVIDER=openai` and `OPENAI_API_KEY`, or set `MODEL_PROVIDER=gemini` and `GEMINI_API_KEY`. `MODEL_ID` is optional. Defaults are `gpt-6.2-sol` and `gemini-3.8-flash`. The image downloads the pinned Kokoro weights and Remotion browser during build.

```sh
docker compose up --build -d
curl -fsS http://localhost:8080/health
```

Compose binds to loopback on the EC2 host and persists jobs in the `jobs` volume. Use SSH port forwarding to reach it from your computer, or put it behind your HTTPS ingress. The service processes one job at a time. Queued work resumes after restart. If a restart interrupts a running job, the service records it as failed so it cannot silently incur another model charge. Keep the volume to retain your files.

## Submit and retrieve a Short

Set your shell’s `SERVICE_TOKEN` to the same value used by the service.

```sh
curl -fsS http://localhost:8080/jobs \
  -H "Authorization: Bearer $SERVICE_TOKEN" \
  -H 'Content-Type: application/json' \
  --data '{"idea":"Explain why retries can make an overloaded service worse."}'
```

The response has the job ID. Substitute it below and check for `completed`:

```sh
curl -fsS "http://localhost:8080/jobs/$JOB_ID" \
  -H "Authorization: Bearer $SERVICE_TOKEN"

curl -fsS "http://localhost:8080/jobs/$JOB_ID/files/short.mp4" \
  -H "Authorization: Bearer $SERVICE_TOKEN" -o short.mp4

curl -fsS "http://localhost:8080/jobs/$JOB_ID/files/thumbnail.png" \
  -H "Authorization: Bearer $SERVICE_TOKEN" -o thumbnail.png
```

The file endpoint also serves `script.txt`, `episode.json` (including suggested title), `usage.json`, `timing.json`, and `verification.json`. The usage report records input, billable output and reasoning tokens when the provider returns them. Public URL analysis can add a model call and provider tool fees.

Use any combination of `idea`, `referenceText`, `referenceUrl`, or `referenceFile: { "name": "example.mp4", "base64": "..." }`. Files may be up to 20 MiB. The CLI below accepts a local file directly. Supported inputs are TXT, MD, SRT, VTT, PNG, JPEG, WebP, MP4, MOV, WebM and MKV.

- Gemini can inspect uploaded video with its audio, up to the first three minutes. Public YouTube references use Gemini’s video input. Other public HTTPS URLs use its URL context tool.
- OpenAI can inspect sampled frames from uploaded video, up to the first two minutes of frames. Include the transcript if its spoken content matters. Its web search tool can read accessible public pages.
- References are sent to the selected provider. Output uses three reusable diagram layouts in the series’ dark teal and lime style. The workflow saves local artifacts and can send completed Shorts to your private Telegram chat.

## Telegram delivery

Create a dedicated bot with [@BotFather](https://t.me/BotFather) using `/newbot`. Run the pairing helper on the EC2 instance, from your Shorts checkout:

```sh
python3 scripts/configure-telegram.py
sudo docker compose up -d --no-build
```

The helper prompts for the bot token without echoing it, then asks you to send a one-time pairing message to the bot. It saves the token and your private numeric chat ID to the local `.env` file with mode 0600. Use `docker compose` without `sudo` if your account already has Docker access. For native CLI runs, export the Telegram settings in the shell.

When a render passes verification, both the service and CLI send the MP4 as a playable Telegram video with its title and custom cover. The MP4 stays in your output directory or jobs volume. Telegram's cloud Bot API accepts videos up to 50 MB. Keep both configuration values unset to disable delivery.

The completed job includes a separate `result.telegram` status. Configured deliveries write `delivery.json` beside the video. Delivery failures leave the verified video available. An interrupted or timed-out upload is marked `unknown` because Telegram may already have received it. Check your chat before trying again. [Telegram Bot API](https://core.telegram.org/bots/api#sendvideo)

## CLI and offline smoke test

Native execution needs Node.js 24, Python 3.11–3.13, FFmpeg, FFprobe, and `curl`. On Linux, Chrome also needs its system libraries. The Dockerfile declares them.

```sh
npm ci
python3 -m venv .venv
.venv/bin/python -m pip install -r scripts/requirements.txt
./scripts/fetch-models.sh
npm test
npm run lint
PYTHON=.venv/bin/python npm run generate -- --plan fixtures/episode.json --out data/offline-demo
```

The offline command runs actual synthesis, rendering and verification without an API key. For live generation, load your provider key into the environment and run:

```sh
PYTHON=.venv/bin/python npm run generate -- \
  --idea 'Explain cache stampedes' --reference ./notes.md --out data/cache-stampedes
```

The CLI also accepts `--url`, `--provider` and `--model`. Give every run a new output directory. Use `npm run dev` to inspect the layout in Remotion Studio. The project spec is [PROJECT_SPEC.md](PROJECT_SPEC.md).
