import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { validateEpisode } from "../scripts/episode.mjs";
import { createProvider, planEpisode } from "../scripts/providers.mjs";
import { createQueue } from "../scripts/queue.mjs";
import { validateInput } from "../scripts/pipeline.mjs";

const fixture = JSON.parse(
  await readFile(new URL("../fixtures/episode.json", import.meta.url), "utf8"),
);

test("validates episode shape and constrains copy for the vertical layout", () => {
  assert.equal(validateEpisode(fixture), fixture);
  const invalid = structuredClone(fixture);
  invalid.scenes[0].items.push(invalid.scenes[0].items[0]);
  assert.throws(() => validateEpisode(invalid), /must contain/);
  assert.throws(
    () => validateInput({ referenceUrl: "file:///etc/passwd" }),
    /public HTTPS/,
  );
});

test("OpenAI composes and reviews the full plan, logging separate token usage", async () => {
  let calls = 0;
  const api = createProvider({
    provider: "openai",
    env: { OPENAI_API_KEY: "test" },
    fetcher: async (url, options) => {
      assert.equal(url, "https://api.openai.com/v1/responses");
      const request = JSON.parse(options.body);
      assert.equal(request.store, false);
      assert.equal(request.text.format.strict, true);
      if (calls === 1) assert.match(request.instructions, /Check the opening and cover/);
      calls++;
      return new Response(
        JSON.stringify({
          status: "completed",
          usage: { input_tokens: 70, output_tokens: 45 },
          output: [
            {
              type: "message",
              content: [{ type: "output_text", text: JSON.stringify(fixture) }],
            },
          ],
        }),
      );
    },
  });
  const result = await planEpisode(api, { idea: "double booking" });
  assert.equal(calls, 2);
  assert.deepEqual(
    result.usage.map((row) => row.stage),
    ["draft", "review"],
  );
  assert.equal(result.episode.title, fixture.title);
});

test("Gemini sends video inline, requests schema output, and includes thinking in output usage", async () => {
  const api = createProvider({
    provider: "gemini",
    env: { GEMINI_API_KEY: "test" },
    fetcher: async (url, options) => {
      assert.match(url, /gemini-3.8-flash:generateContent$/u);
      assert.equal(options.headers["x-goog-api-key"], "test");
      const request = JSON.parse(options.body);
      assert.equal(request.generationConfig.responseJsonSchema.type, "object");
      assert.deepEqual(request.contents[0].parts[1], {
        inlineData: { mimeType: "video/mp4", data: "AA==" },
      });
      return new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: "STOP",
              content: {
                parts: [
                  { thought: true, text: "thought" },
                  { text: JSON.stringify(fixture) },
                ],
              },
            },
          ],
          usageMetadata: {
            promptTokenCount: 100,
            candidatesTokenCount: 80,
            thoughtsTokenCount: 23,
          },
        }),
      );
    },
  });
  const result = await api.ask({
    instructions: "test",
    prompt: "test",
    media: [{ mime: "video/mp4", data: "AA==" }],
  });
  assert.equal(result.tokens.output, 103);
  assert.equal(JSON.parse(result.text).title, fixture.title);
});

test("queue persists requests and files and handles interrupted work without duplicate runs", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "shorts-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const interrupted = randomUUID();
  await mkdir(join(dir, interrupted));
  await writeFile(
    join(dir, interrupted, "job.json"),
    JSON.stringify({ id: interrupted, status: "running" }),
  );
  const calls = [];
  const queue = await createQueue(dir, async (job) => {
    calls.push(job.input.idea);
    assert.equal(await readFile(job.referenceFile, "utf8"), "reference");
    await mkdir(job.outputDir);
    await writeFile(join(job.outputDir, "script.txt"), "finished");
    return { durationSeconds: 55 };
  });
  assert.equal((await queue.get(interrupted)).status, "failed");
  const received = await queue.submit({
    idea: "example",
    referenceFile: {
      name: "notes.txt",
      base64: Buffer.from("reference").toString("base64"),
    },
  });
  let status;
  for (let i = 0; i < 50; i++) {
    status = await queue.get(received.id);
    if (status.status === "completed") break;
    await setTimeout(20);
  }
  assert.equal(status.status, "completed");
  assert.deepEqual(calls, ["example"]);
  assert.equal(
    await readFile(await queue.artifact(received.id, "script.txt"), "utf8"),
    "finished",
  );
  queue.stop();
});
