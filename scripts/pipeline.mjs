import { spawn } from "node:child_process";
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  rm,
  stat,
  readdir,
} from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createProvider, planEpisode } from "./providers.mjs";
import { deliverTelegram } from "./telegram.mjs";
import { validateEpisode } from "./episode.mjs";

export const root = fileURLToPath(new URL("../", import.meta.url));
const remotion = join(root, "node_modules", ".bin", "remotion");
const ffmpeg = process.env.FFMPEG || "ffmpeg";
const ffprobe = process.env.FFPROBE || "ffprobe";
const python = process.env.PYTHON || "python3";
const modelDir = resolve(process.env.MODEL_DIR || join(root, ".models"));
export const maxReferenceBytes = 20 * 1024 * 1024;
const imageMimes = new Map([
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".webp", "image/webp"],
]);
const videos = new Set([".mp4", ".mov", ".webm", ".mkv"]);
const texts = new Set([".txt", ".md", ".srt", ".vtt"]);

export function referenceType(name) {
  const extension = extname(name).toLowerCase();
  if (imageMimes.has(extension)) return "image";
  if (videos.has(extension)) return "video";
  if (texts.has(extension)) return "text";
  throw new Error(
    "Reference must be a TXT, MD, SRT, VTT, PNG, JPEG, WebP, MP4, MOV, WebM or MKV file",
  );
}

export function run(program, args, timeout = 20 * 60_000) {
  return new Promise((done, reject) => {
    const child = spawn(program, args, {
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"],
      timeout,
      killSignal: "SIGKILL",
    });
    let output = "";
    let errors = "";
    child.stdout.on("data", (data) => {
      output = (output + data).slice(-64000);
    });
    child.stderr.on("data", (data) => {
      errors = (errors + data).slice(-5000);
    });
    child.once("error", reject);
    child.once("close", (code, signal) => {
      if (code === 0) done({ output, errors });
      else
        reject(
          new Error(
            `${program.split("/").pop()} failed (${code ?? signal}): ${errors.trim() || output.trim().slice(-1400)}`,
          ),
        );
    });
  });
}

export function validateInput(input, hasFile = false) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("Expected a job object");
  const result = {};
  for (const [key, limit] of [
    ["idea", 4000],
    ["referenceText", 32000],
    ["referenceUrl", 2000],
  ]) {
    if (input[key] === undefined) continue;
    if (typeof input[key] !== "string" || input[key].length > limit)
      throw new Error(`Invalid ${key} (max ${limit} characters)`);
    if (input[key].trim()) result[key] = input[key].trim();
  }
  if (result.referenceUrl) {
    const url = new URL(result.referenceUrl);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      url.hostname === "localhost" ||
      !/^[a-z0-9.-]+\.[a-z]{2,}$/iu.test(url.hostname) ||
      /\.(local|internal|test)$/iu.test(url.hostname)
    ) {
      throw new Error("Reference URL must be a public HTTPS URL");
    }
  }
  if (!hasFile && !Object.keys(result).length)
    throw new Error("Provide an idea, text, public URL or reference file");
  return result;
}

async function readReference(path, provider, work) {
  if (!path) return {};
  const type = referenceType(path);
  if ((await stat(path)).size > maxReferenceBytes)
    throw new Error("Reference exceeds 20 MiB");
  if (type === "text")
    return { text: (await readFile(path, "utf8")).slice(0, 32000) };
  if (type === "image") {
    const imagePath = join(work, "reference.jpg");
    await run(
      ffmpeg,
      [
        "-nostdin",
        "-v",
        "error",
        "-y",
        "-protocol_whitelist",
        "file,pipe",
        "-i",
        path,
        "-vf",
        "scale=1024:1024:force_original_aspect_ratio=decrease",
        "-frames:v",
        "1",
        imagePath,
      ],
      60_000,
    );
    return {
      media: [
        {
          mime: "image/jpeg",
          data: (await readFile(imagePath)).toString("base64"),
        },
      ],
    };
  }
  if (provider === "gemini") {
    const video = join(work, "reference.mp4");
    await run(
      ffmpeg,
      [
        "-nostdin",
        "-v",
        "error",
        "-y",
        "-protocol_whitelist",
        "file,pipe",
        "-i",
        path,
        "-t",
        "180",
        "-map",
        "0:v:0",
        "-map",
        "0:a:0?",
        "-vf",
        "fps=1,scale=512:512:force_original_aspect_ratio=decrease:force_divisible_by=2",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-b:v",
        "180k",
        "-c:a",
        "aac",
        "-ac",
        "1",
        "-b:a",
        "40k",
        "-movflags",
        "+faststart",
        video,
      ],
      180_000,
    );
    return {
      media: [
        { mime: "video/mp4", data: (await readFile(video)).toString("base64") },
      ],
    };
  }
  await run(
    ffmpeg,
    [
      "-nostdin",
      "-v",
      "error",
      "-y",
      "-protocol_whitelist",
      "file,pipe",
      "-i",
      path,
      "-t",
      "180",
      "-vf",
      "fps=1/10:start_time=0:round=up,scale=768:768:force_original_aspect_ratio=decrease",
      "-frames:v",
      "12",
      join(work, "frame-%02d.jpg"),
    ],
    180_000,
  );
  const files = (await readdir(work))
    .filter((name) => /^frame-\d+\.jpg$/u.test(name))
    .sort();
  if (!files.length)
    throw new Error("No frames decoded from the reference video");
  return {
    media: await Promise.all(
      files.map(async (name) => ({
        mime: "image/jpeg",
        data: (await readFile(join(work, name))).toString("base64"),
      })),
    ),
  };
}

async function verify(video, thumbnail, timeline) {
  const args = ["-v", "error", "-show_streams", "-show_format", "-of", "json"];
  const read = async (file) =>
    JSON.parse((await run(ffprobe, [...args, file])).output);
  const [mp4, png] = await Promise.all([read(video), read(thumbnail)]);
  const picture = mp4.streams.find((stream) => stream.codec_type === "video");
  const audio = mp4.streams.find((stream) => stream.codec_type === "audio");
  const durationSeconds = Number(mp4.format.duration);
  if (
    picture?.codec_name !== "h264" ||
    picture.width !== 1080 ||
    picture.height !== 1920 ||
    picture.pix_fmt !== "yuv420p" ||
    picture.r_frame_rate !== "30/1" ||
    Number(picture.nb_frames) !== timeline.frames ||
    audio?.codec_name !== "aac" ||
    !(durationSeconds >= 50 && durationSeconds <= 60)
  )
    throw new Error("Rendered MP4 failed format or duration checks");
  if (
    png.streams[0]?.codec_name !== "png" ||
    png.streams[0].width !== 1080 ||
    png.streams[0].height !== 1920
  ) {
    throw new Error("Thumbnail failed PNG format or dimensions check");
  }
  const playback = await run(ffmpeg, [
    "-nostdin",
    "-hide_banner",
    "-v",
    "info",
    "-xerror",
    "-i",
    video,
    "-af",
    "volumedetect",
    "-f",
    "null",
    "-",
  ]);
  const meanDb = Number(
    playback.errors.match(/mean_volume:\s*(-?\d+(?:\.\d+)?) dB/u)?.[1],
  );
  if (!Number.isFinite(meanDb) || meanDb < -45)
    throw new Error("Rendered narration is silent or missing");
  return {
    durationSeconds,
    videoCodec: "h264",
    audioCodec: "aac",
    width: 1080,
    height: 1920,
    fps: 30,
    frames: timeline.frames,
    narrationMeanDb: meanDb,
  };
}

export async function generate({
  input = {},
  referenceFile,
  offlinePlan,
  outputDir,
  workDir,
  onStage = async () => {},
  providerOptions,
} = {}) {
  const output = resolve(outputDir);
  const work = resolve(workDir);
  const deliverables = join(work, "result");
  const publicDir = join(work, "public");
  await mkdir(deliverables, { recursive: true });
  const json = (path, value) =>
    writeFile(path, JSON.stringify(value, null, 2) + "\n");
  await onStage("planning");
  let api;
  let planned;
  if (offlinePlan)
    planned = { episode: validateEpisode(offlinePlan), usage: [] };
  else {
    const brief = validateInput(input, Boolean(referenceFile));
    api = createProvider(providerOptions);
    const reference = await readReference(referenceFile, api.provider, work);
    if (reference.text)
      brief.referenceText = [brief.referenceText, reference.text]
        .filter(Boolean)
        .join("\n")
        .slice(0, 32000);
    planned = await planEpisode(api, brief, reference.media);
  }
  const { episode, usage } = planned;
  const episodePath = join(deliverables, "episode.json");
  const timelinePath = join(deliverables, "timing.json");
  await json(episodePath, episode);
  await json(join(deliverables, "usage.json"), {
    provider: api?.provider ?? null,
    model: api?.model ?? null,
    calls: usage,
  });
  await writeFile(
    join(deliverables, "script.txt"),
    episode.title +
      "\n\n" +
      episode.scenes.map((scene) => scene.narration.join(" ")).join("\n\n") +
      "\n",
  );
  await onStage("narrating");
  await run(python, [
    join(root, "scripts", "narrate.py"),
    episodePath,
    modelDir,
    publicDir,
    timelinePath,
  ]);
  const timeline = JSON.parse(await readFile(timelinePath, "utf8"));
  const props = join(work, "props.json");
  await json(props, { episode, timeline });
  const video = join(deliverables, "short.mp4");
  const thumbnail = join(deliverables, "thumbnail.png");
  const options = [
    `--props=${props}`,
    `--public-dir=${publicDir}`,
    "--log=error",
  ];
  await onStage("rendering");
  await run(remotion, [
    "render",
    "Short",
    video,
    ...options,
    "--codec=h264",
    "--audio-codec=aac",
    "--pixel-format=yuv420p",
    "--crf=18",
    `--concurrency=${process.env.RENDER_CONCURRENCY || "2"}`,
  ]);
  await run(remotion, ["still", "Thumbnail", thumbnail, ...options]);
  await onStage("verifying");
  const report = await verify(video, thumbnail, timeline);
  await json(join(deliverables, "verification.json"), report);
  await rename(deliverables, output);
  await rm(work, { recursive: true, force: true });
  const delivery = await deliverTelegram({
    output,
    title: episode.title,
    verification: report,
  }).catch(() => ({
    status: "unknown",
    reason: "delivery_record_unavailable",
  }));
  return { ...report, telegram: delivery };
}
