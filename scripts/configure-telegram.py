"""Pair one private Telegram chat with an existing Shorts deployment."""
import getpass
import json
import os
from pathlib import Path
import re
import secrets
import tempfile
import urllib.error
import urllib.request


def telegram(token, method, payload):
    request = urllib.request.Request(
        f"https://api.telegram.org/bot{token}/{method}",
        json.dumps(payload).encode(),
        {"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=25) as response:
            data = json.load(response)
    except urllib.error.HTTPError as exc:
        raise SystemExit(f"Telegram rejected {method} (HTTP {exc.code}).") from None
    except (OSError, ValueError):
        raise SystemExit(f"Could not complete Telegram {method}.") from None
    if data.get("ok") is not True:
        raise SystemExit(f"Telegram rejected {method}.")
    return data["result"]


def main():
    env = Path(__file__).resolve().parent.parent / ".env"
    if not env.is_file():
        raise SystemExit("Create your deployment .env before pairing Telegram.")
    token = getpass.getpass("BotFather token: ").strip()
    if not re.fullmatch(r"\d+:[a-zA-Z0-9_-]+", token):
        raise SystemExit("Enter a valid BotFather token.")
    bot = telegram(token, "getMe", {})
    challenge = "link " + secrets.token_hex(5)
    print(f"Open https://t.me/{bot['username']}, tap Start, and send: {challenge}")
    input("Press Enter once you've sent that exact text. ")
    updates = telegram(token, "getUpdates", {"limit": 100, "allowed_updates": ["message"]})
    matches = []
    for update in updates:
        message = update.get("message", {})
        chat = message.get("chat", {})
        if message.get("text") == challenge and chat.get("type") == "private":
            matches.append(str(chat["id"]))
    if len(set(matches)) != 1:
        raise SystemExit("The pairing message could not be matched. Use a dedicated bot and try again.")
    names = {"TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"}
    lines = [
        line for line in env.read_text().splitlines()
        if line.lstrip().split("=", 1)[0].strip() not in names
    ]
    lines.extend([f"TELEGRAM_BOT_TOKEN={token}", f"TELEGRAM_CHAT_ID={matches[0]}"])
    fd, temporary = tempfile.mkstemp(prefix=".env.telegram-", dir=env.parent)
    try:
        with os.fdopen(fd, "w") as stream:
            stream.write("\n".join(lines) + "\n")
        os.replace(temporary, env)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)
    print("Paired. Recreate the Shorts container to load the settings.")


if __name__ == "__main__":
    main()
