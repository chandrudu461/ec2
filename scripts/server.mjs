import { createHash, timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { createQueue } from "./queue.mjs";

const token = process.env.SERVICE_TOKEN;
if (!token || token.length < 24)
  throw new Error(
    "Set SERVICE_TOKEN to a random secret of at least 24 characters",
  );
const digest = (text) => createHash("sha256").update(text).digest();
const expected = digest(`Bearer ${token}`);
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 8080);
const queue = await createQueue(resolve(process.env.DATA_DIR || "data/jobs"));
const files = new Map([
  ["short.mp4", "video/mp4"],
  ["thumbnail.png", "image/png"],
  ["script.txt", "text/plain; charset=utf-8"],
  ...["episode.json", "usage.json", "timing.json", "verification.json"].map(
    (name) => [name, "application/json"],
  ),
]);
const maxBody = 29 * 1024 * 1024;

function reply(res, status, value) {
  res.writeHead(status, {
    "content-type": "application/json",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(value));
}

async function body(req) {
  if (
    !/^application\/json(?:\s*;|$)/iu.test(req.headers["content-type"] || "")
  ) {
    throw Object.assign(new Error("Expected application/json"), {
      status: 415,
    });
  }
  if (Number(req.headers["content-length"]) > maxBody)
    throw Object.assign(new Error("Request too large"), { status: 413 });
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > maxBody)
      throw Object.assign(new Error("Request too large"), { status: 413 });
    parts.push(part);
  }
  return JSON.parse(Buffer.concat(parts).toString("utf8"));
}

function publicJob(job) {
  const { input, reference, ...status } = job;
  return {
    ...status,
    ...(job.status === "completed"
      ? {
          files: [
            ...files.keys(),
            ...(job.result?.telegram &&
            job.result.telegram.status !== "disabled" &&
            job.result.telegram.reason !== "delivery_record_unavailable"
              ? ["delivery.json"]
              : []),
          ],
        }
      : {}),
  };
}

async function handle(req, res) {
  const path = new URL(req.url, "http://localhost").pathname;
  if (path === "/health" && req.method === "GET") {
    const ok = queue.healthy();
    return reply(res, ok ? 200 : 503, { ok });
  }
  if (!timingSafeEqual(expected, digest(req.headers.authorization || ""))) {
    return reply(res, 401, { error: "Unauthorized" });
  }
  if (req.method === "POST" && path === "/jobs") {
    try {
      const job = await queue.submit(await body(req));
      res.setHeader("location", `/jobs/${job.id}`);
      return reply(res, 202, publicJob(job));
    } catch (error) {
      if (error.code?.startsWith("E") && error.code !== "ERR_INVALID_URL")
        throw error;
      return reply(res, error.status ?? 400, { error: error.message });
    }
  }
  const match = /^\/jobs\/([^/]+)(?:\/files\/([^/]+))?$/u.exec(path);
  if (req.method === "GET" && match) {
    const [, id, name] = match;
    if (!name) {
      const job = await queue.get(id);
      return job
        ? reply(res, 200, publicJob(job))
        : reply(res, 404, { error: "Job not found" });
    }
    if (files.has(name) || name === "delivery.json") {
      const file = await queue.artifact(id, name);
      if (file) {
        const { size } = await stat(file);
        res.writeHead(200, {
          "content-type": files.get(name) ?? "application/json",
          "content-length": size,
          "content-disposition": `attachment; filename="${name}"`,
          "cache-control": "no-store",
        });
        return pipeline(createReadStream(file), res);
      }
    }
  }
  return reply(res, 404, { error: "Not found" });
}

const server = createServer((req, res) => {
  void handle(req, res).catch((error) => {
    if (res.destroyed) return;
    console.error(error.message);
    if (res.headersSent) res.destroy();
    else reply(res, 500, { error: "Service error" });
  });
});
server.requestTimeout = 60_000;
server.listen(port, host, () =>
  console.log(`Design Under Load listening on ${host}:${port}`),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    queue.stop();
    server.close();
  });
