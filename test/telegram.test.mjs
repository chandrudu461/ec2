import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  deliverTelegram,
  recoverTelegramDelivery,
} from "../scripts/telegram.mjs";

const env = {
  TELEGRAM_BOT_TOKEN: "123456:test-token",
  TELEGRAM_CHAT_ID: "778899",
};
const verification = { width: 1080, height: 1920, durationSeconds: 56.3 };

async function outputFolder(t) {
  const dir = await mkdtemp(join(tmpdir(), "shorts-telegram-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, "short.mp4"), "mp4 fixture");
  await writeFile(join(dir, "thumbnail.png"), "png fixture");
  return dir;
}

test("delivers the verified video and custom cover in a private Telegram message", async (t) => {
  const output = await outputFolder(t);
  let requests = 0;
  const result = await deliverTelegram({
    output,
    title: "Why retries pile up",
    verification,
    env,
    fetcher: async (url, request) => {
      requests++;
      assert.equal(
        url,
        "https://api.telegram.org/bot123456:test-token/sendVideo",
      );
      assert.equal(
        JSON.parse(await readFile(join(output, "delivery.json"), "utf8"))
          .status,
        "sending",
      );
      assert.equal(request.body.get("chat_id"), env.TELEGRAM_CHAT_ID);
      assert.equal(request.body.get("caption"), "Why retries pile up");
      assert.equal(request.body.get("supports_streaming"), "true");
      assert.equal(await request.body.get("video").text(), "mp4 fixture");
      assert.equal(await request.body.get("cover").text(), "png fixture");
      return Response.json({ ok: true, result: { message_id: 42 } });
    },
  });
  assert.equal(requests, 1);
  assert.deepEqual(result, { status: "sent", messageId: 42 });
  assert.deepEqual(await recoverTelegramDelivery(output), result);
});

test("retains the MP4 on rejection and suppresses uncertain automatic retries", async (t) => {
  const output = await outputFolder(t);
  const inputs = { output, title: "Example", verification, env };
  const rejected = await deliverTelegram({
    ...inputs,
    fetcher: async () =>
      Response.json(
        { ok: false, error_code: 403, description: "Sensitive upstream text" },
        { status: 403 },
      ),
  });
  assert.deepEqual(rejected, {
    status: "failed",
    reason: "telegram_rejected",
    code: 403,
  });
  assert.equal(
    await readFile(join(output, "short.mp4"), "utf8"),
    "mp4 fixture",
  );
  let requests = 0;
  const unknown = await deliverTelegram({
    ...inputs,
    fetcher: async () => {
      requests++;
      throw Error("Sensitive URL containing bot token");
    },
  });
  assert.equal(requests, 1);
  assert.deepEqual(unknown, {
    status: "unknown",
    reason: "upload_unconfirmed",
  });
  const report = await readFile(join(output, "delivery.json"), "utf8");
  assert.doesNotMatch(report, /token|Sensitive/);
  await writeFile(join(output, "delivery.json"), '{"status":"sending"}');
  assert.deepEqual(await recoverTelegramDelivery(output), {
    status: "unknown",
    reason: "interrupted",
  });
});

test("requires both private Telegram settings and leaves delivery disabled by default", async (t) => {
  const output = await outputFolder(t);
  const args = {
    output,
    title: "Example",
    verification,
    fetcher: async () => {
      assert.fail("A request should not be sent");
    },
  };
  assert.deepEqual(await deliverTelegram({ ...args, env: {} }), {
    status: "disabled",
  });
  assert.deepEqual(
    await deliverTelegram({ ...args, env: { TELEGRAM_CHAT_ID: "778899" } }),
    {
      status: "failed",
      reason: "invalid_configuration",
    },
  );
});
