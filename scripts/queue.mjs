import { randomUUID } from "node:crypto";
import {
  access,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { extname, join } from "node:path";
import {
  generate,
  maxReferenceBytes,
  referenceType,
  validateInput,
} from "./pipeline.mjs";

import { recoverTelegramDelivery } from "./telegram.mjs";

const objectPath = "job.json";
const allowedId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u;
const now = () => new Date().toISOString();

function decodeReference(file) {
  if (file === undefined) return;
  if (typeof file?.name !== "string" || typeof file.base64 !== "string")
    throw new Error("Provide referenceFile.name and referenceFile.base64");
  referenceType(file.name);
  const content = Buffer.from(file.base64, "base64");
  if (
    content.toString("base64") !== file.base64 ||
    !content.length ||
    content.length > maxReferenceBytes
  ) {
    throw new Error(
      "Reference requires canonical base64 and a file up to 20 MiB",
    );
  }
  return { content, name: "reference" + extname(file.name).toLowerCase() };
}

export async function createQueue(dir, runner = generate) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const pending = [];
  const worker = { running: false, closed: false };
  const jobDir = (id) => join(dir, id);
  async function get(id) {
    if (!allowedId.test(id)) return null;
    try {
      return JSON.parse(await readFile(join(jobDir(id), objectPath), "utf8"));
    } catch (error) {
      if (error.code === "ENOENT") return null;
      throw error;
    }
  }
  async function save(path, job) {
    const temporary = join(path, ".job-next");
    await writeFile(temporary, JSON.stringify(job, null, 2) + "\n", {
      mode: 0o600,
    });
    await rename(temporary, join(path, objectPath));
  }
  async function execute(id) {
    let job = await get(id);
    const folder = jobDir(id);
    const update = async (changes) => {
      job = { ...job, ...changes, updatedAt: now() };
      await save(folder, job);
    };
    try {
      await update({ status: "running", stage: "planning" });
      const result = await runner({
        input: job.input,
        referenceFile: job.reference && join(folder, job.reference),
        workDir: join(folder, "work"),
        outputDir: join(folder, "result"),
        onStage: async (stage) => update({ stage }),
      });
      await update({ status: "completed", stage: "completed", result });
    } catch (error) {
      const detail = error.message.slice(0, 1200);
      console.error(`Job ${id}: ${detail}`);
      await update({ status: "failed", error: detail });
    } finally {
      await rm(join(folder, "work"), { recursive: true, force: true });
    }
  }
  async function drain() {
    if (worker.running || worker.closed) return;
    worker.running = true;
    try {
      while (pending.length && !worker.closed) await execute(pending.shift());
    } finally {
      worker.running = false;
    }
  }
  const kick = () =>
    void drain().catch((error) => {
      console.error(`Queue stopped: ${error.message}`);
      process.exitCode = 1;
      worker.closed = true;
    });
  const recovered = [];
  for (const id of await readdir(dir)) {
    const job = await get(id);
    if (job?.status === "queued") recovered.push(job);
    if (job?.status === "running") {
      const committed = await readFile(
        join(jobDir(id), "result", "verification.json"),
        "utf8",
      ).catch((error) => {
        if (error.code === "ENOENT") return null;
        throw error;
      });
      const changes = committed
        ? {
            status: "completed",
            stage: "completed",
            result: {
              ...JSON.parse(committed),
              telegram: await recoverTelegramDelivery(
                join(jobDir(id), "result"),
              ),
            },
          }
        : {
            status: "failed",
            error:
              "Process restarted while this job was running. Submit a new job to retry.",
          };
      await save(jobDir(id), { ...job, ...changes, updatedAt: now() });
      await rm(join(jobDir(id), "work"), { recursive: true, force: true });
    }
  }
  pending.push(
    ...recovered
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((job) => job.id),
  );
  kick();
  let inFlight = 0;
  async function submit(payload) {
    if (worker.closed || pending.length + inFlight >= 20)
      throw Object.assign(new Error("Queue unavailable or full"), {
        status: 503,
      });
    const reference = decodeReference(payload?.referenceFile);
    const input = validateInput(payload, Boolean(reference));
    const id = randomUUID();
    const staging = join(dir, ".pending-" + id);
    const job = {
      id,
      input,
      reference: reference?.name,
      status: "queued",
      createdAt: now(),
      updatedAt: now(),
    };
    inFlight++;
    try {
      await mkdir(staging, { mode: 0o700 });
      if (reference)
        await writeFile(join(staging, reference.name), reference.content, {
          mode: 0o600,
        });
      await save(staging, job);
      await rename(staging, jobDir(id));
      pending.push(id);
      kick();
      return job;
    } finally {
      inFlight--;
      await rm(staging, { recursive: true, force: true });
    }
  }
  async function artifact(id, name) {
    const job = await get(id);
    if (job?.status !== "completed") return null;
    const path = join(jobDir(id), "result", name);
    try {
      await access(path);
      return path;
    } catch (error) {
      if (error.code === "ENOENT") return null;
      throw error;
    }
  }
  return {
    get,
    submit,
    artifact,
    healthy: () => !worker.closed,
    stop: () => {
      worker.closed = true;
    },
  };
}
