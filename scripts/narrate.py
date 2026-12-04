"""Produce measured, frame-aligned English Kokoro narration for one episode."""
import argparse
import json
import math
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

FPS = 30
RATE = 24000


def synthesize(model, scenes, public, speed):
    timeline = {"fps": FPS, "frames": 0, "cues": [], "scenes": []}
    for i, scene in enumerate(scenes):
        start = timeline["frames"]
        beats = []
        for j, text in enumerate(scene["narration"]):
            speech, rate = model.create(text, voice="af_heart", speed=speed, lang="en-us")
            if rate != RATE:
                raise ValueError(f"Expected {RATE} Hz, got {rate}")
            audible = np.flatnonzero(np.abs(speech) > 0.004)
            if not len(audible):
                raise ValueError(f"Silent speech in scene {i + 1}, chunk {j + 1}")
            speech = speech[max(0, audible[0] - 420):audible[-1] + 1000]
            fade = min(144, len(speech) // 2)
            speech[:fade] *= np.linspace(0, 1, fade)
            speech[-fade:] *= np.linspace(1, 0, fade)
            peak = float(np.max(np.abs(speech)))
            speech *= min(0.91, 0.89 / peak)
            seconds = len(speech) / RATE
            pause = 0.7 if i == len(scenes) - 1 and j == len(scene["narration"]) - 1 else 0.21
            frames = math.ceil((seconds + pause) * FPS)
            file = f"voice/{i:02d}-{j:02d}.wav"
            sf.write(public / file, speech, RATE)
            beats.append(timeline["frames"] - start)
            timeline["cues"].append({"from": timeline["frames"], "frames": frames, "file": file,
                                     "speechMs": round(seconds * 1000), "caption": text})
            timeline["frames"] += frames
        timeline["scenes"].append({"from": start, "frames": timeline["frames"] - start, "beats": beats})
    return timeline


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("episode", type=Path)
    parser.add_argument("models", type=Path)
    parser.add_argument("public", type=Path)
    parser.add_argument("timeline", type=Path)
    args = parser.parse_args()
    (args.public / "voice").mkdir(parents=True, exist_ok=True)
    episode = json.loads(args.episode.read_text())
    model = Kokoro(str(args.models / "kokoro-v1.0.onnx"), str(args.models / "voices-v1.0.bin"))
    speed = 0.96
    for _ in range(4):
        timeline = synthesize(model, episode["scenes"], args.public, speed)
        seconds = timeline["frames"] / FPS
        if 50 <= seconds <= 59.8:
            args.timeline.write_text(json.dumps(timeline, indent=2) + "\n")
            print(f"Narration synchronized to {seconds:.2f}s")
            return
        speed = max(0.72, min(1.36, speed * seconds / 55.0))
    raise ValueError(f"Could not fit narration into 50–60 seconds at a natural pace ({seconds:.2f}s)")


if __name__ == "__main__":
    main()
