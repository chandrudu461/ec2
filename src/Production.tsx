import { Html5Audio, Sequence, staticFile, useCurrentFrame } from "remotion";
import type { Caption } from "@remotion/captions";
import { Backdrop, Captions, Masthead, ease } from "./visuals";

type Item = {
  label: string;
  detail: string;
  tone: "neutral" | "positive" | "negative";
};
type Scene = {
  layout: "compare" | "flow" | "stack";
  eyebrow: string;
  headline: string;
  accent: string;
  items: Item[];
};
type Cue = {
  from: number;
  frames: number;
  speechMs: number;
  file: string;
  caption: string;
};
export type ProductionProps = {
  episode: {
    title: string;
    thumbnail: { headline: string; accent: string };
    scenes: Scene[];
  };
  timeline: {
    fps: number;
    frames: number;
    cues: Cue[];
    scenes: { from: number; frames: number; beats: number[] }[];
  };
};

export const placeholder: ProductionProps = {
  episode: {
    title: "Design Under Load",
    thumbnail: { headline: "What breaks", accent: "under load?" },
    scenes: [
      {
        layout: "compare",
        eyebrow: "SYSTEM DESIGN",
        headline: "When requests",
        accent: "arrive together.",
        items: [
          { label: "TEAM A", detail: "Still free", tone: "positive" },
          { label: "TEAM B", detail: "Still free", tone: "positive" },
        ],
      },
    ],
  },
  timeline: {
    fps: 30,
    frames: 90,
    cues: [],
    scenes: [{ from: 0, frames: 90, beats: [0] }],
  },
};

const titleSize = (a: string, b: string, max: number) =>
  Math.min(max, 1390 / Math.max(a.length, b.length, 10));

const marks = { neutral: "•", positive: "✓", negative: "×" };

function DiagramCard({
  item,
  showMark = false,
}: {
  item: Item;
  showMark?: boolean;
}) {
  return (
    <div className={`diagram-card tone-${item.tone}`}>
      <div className="diagram-label">
        <span />
        {item.label}
      </div>
      {showMark && (
        <div className="status-mark" aria-hidden>
          {marks[item.tone]}
        </div>
      )}
      <strong>{item.detail}</strong>
    </div>
  );
}

function Diagram({ scene, beats }: { scene: Scene; beats: number[] }) {
  const frame = useCurrentFrame();
  return (
    <>
      <div className="heading safe authored-heading">
        <div className="kicker">{scene.eyebrow}</div>
        <h1 style={{ fontSize: titleSize(scene.headline, scene.accent, 115) }}>
          {scene.headline}
          <br />
          <em>{scene.accent}</em>
        </h1>
      </div>
      <div className={`episode-diagram safe layout-${scene.layout}`}>
        {scene.items.map((item, index) => {
          const beat =
            scene.layout === "compare"
              ? 0
              : (beats[Math.min(index, beats.length - 1)] ?? 0);
          const progress = ease(frame, beat, beat + 13);
          return (
            <div
              className="diagram-unit"
              key={index}
              style={{
                opacity:
                  scene.layout === "compare" ? 1 : 0.22 + 0.78 * progress,
                translate: `0px ${(1 - progress) * 18}px`,
              }}
            >
              {scene.layout === "flow" && index > 0 && (
                <div className="diagram-arrow" aria-hidden>
                  ↓
                </div>
              )}
              <DiagramCard item={item} showMark={scene.layout === "compare"} />
            </div>
          );
        })}
      </div>
    </>
  );
}

export function Production({ episode, timeline }: ProductionProps) {
  return (
    <Backdrop>
      <Masthead />
      {episode.scenes.map((scene, index) => {
        const cut = timeline.scenes[index];
        return (
          <Sequence
            key={index}
            name={scene.headline}
            from={cut.from}
            durationInFrames={cut.frames}
          >
            <Diagram scene={scene} beats={cut.beats} />
          </Sequence>
        );
      })}
      {timeline.cues.map((cue) => {
        const caption: Caption = {
          text: cue.caption,
          startMs: 0,
          endMs: cue.speechMs,
          timestampMs: null,
          confidence: null,
        };
        return (
          <Sequence
            key={cue.file}
            name={cue.caption}
            from={cue.from}
            durationInFrames={cue.frames}
          >
            <Html5Audio src={staticFile(cue.file)} />
            <Captions
              caption={caption}
              maxFrames={Math.min(
                cue.frames,
                Math.ceil(((cue.speechMs + 120) * timeline.fps) / 1000),
              )}
            />
          </Sequence>
        );
      })}
    </Backdrop>
  );
}

export function Cover({ episode }: ProductionProps) {
  const { headline, accent } = episode.thumbnail;
  const scene = episode.scenes[0];
  return (
    <Backdrop>
      <Masthead />
      <div className="authored-thumb safe">
        <div className="kicker">{scene.eyebrow}</div>
        <h1 style={{ fontSize: titleSize(headline, accent, 165) }}>
          {headline}
          <br />
          <em>{accent}</em>
        </h1>
      </div>
      <div className="cover-scene safe" aria-label={scene.headline}>
        <div className="cover-orbit" aria-hidden />
        <div className="cover-cards">
          {scene.items.slice(0, 2).map((item, index) => (
            <DiagramCard key={index} item={item} showMark />
          ))}
        </div>
      </div>
    </Backdrop>
  );
}
