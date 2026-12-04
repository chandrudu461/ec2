import { openAsBlob } from "node:fs";
import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

const maxVideoBytes = 50_000_000;
const tokenPattern = /^\d+:[a-zA-Z0-9_-]+$/u;
const chatIdPattern = /^\d+$/u;

async function saveDelivery(output, delivery) {
  const path = join(output, "delivery.json");
  await writeFile(path + ".next", JSON.stringify(delivery, null, 2) + "\n", {
    mode: 0o600,
  });
  await rename(path + ".next", path);
}

export async function recoverTelegramDelivery(output) {
  try {
    const delivery = JSON.parse(
      await readFile(join(output, "delivery.json"), "utf8"),
    );
    if (delivery.status !== "sending") return delivery;
    const interrupted = { status: "unknown", reason: "interrupted" };
    await saveDelivery(output, interrupted);
    return interrupted;
  } catch (error) {
    if (error.code === "ENOENT") return undefined;
    throw error;
  }
}

export async function deliverTelegram({
  output,
  title,
  verification,
  env = process.env,
  fetcher = fetch,
}) {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = env.TELEGRAM_CHAT_ID?.trim();
  if (!token && !chatId) return { status: "disabled" };

  let delivery;
  if (!tokenPattern.test(token ?? "") || !chatIdPattern.test(chatId ?? "")) {
    delivery = { status: "failed", reason: "invalid_configuration" };
  } else {
    const video = await openAsBlob(join(output, "short.mp4"), {
      type: "video/mp4",
    });
    if (video.size > maxVideoBytes) {
      delivery = { status: "failed", reason: "file_too_large" };
    } else {
      const cover = await openAsBlob(join(output, "thumbnail.png"), {
        type: "image/png",
      });
      const body = new FormData();
      body.set("chat_id", chatId);
      body.set("caption", title);
      body.set("supports_streaming", "true");
      body.set("width", String(verification.width));
      body.set("height", String(verification.height));
      body.set("duration", String(Math.round(verification.durationSeconds)));
      body.set("video", video, "short.mp4");
      body.set("cover", cover, "thumbnail.png");
      await saveDelivery(output, { status: "sending" });
      try {
        const response = await fetcher(
          `https://api.telegram.org/bot${token}/sendVideo`,
          {
            method: "POST",
            body,
            signal: AbortSignal.timeout(120_000),
            redirect: "error",
          },
        );
        const data = await response.json();
        if (
          response.ok &&
          data.ok === true &&
          Number.isInteger(data.result?.message_id)
        ) {
          delivery = { status: "sent", messageId: data.result.message_id };
        } else {
          const code = Number.isInteger(data.error_code)
            ? data.error_code
            : response.status;
          delivery =
            code >= 500
              ? { status: "unknown", reason: "telegram_server_error", code }
              : { status: "failed", reason: "telegram_rejected", code };
        }
      } catch {
        // A timed-out request may still have delivered. The URL contains a secret.
        delivery = { status: "unknown", reason: "upload_unconfirmed" };
      }
    }
  }
  await saveDelivery(output, delivery);
  return delivery;
}
