import type { ReactNode } from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";
import type { Caption } from "@remotion/captions";

export const ease = (frame: number, begin: number, end: number) =>
  interpolate(frame, [begin, end], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.18, 0.75, 0.22, 1),
  });

export function Backdrop({ children }: { children: ReactNode }) {
  return (
    <AbsoluteFill className="canvas">
      <div className="grid" />
      <div className="rings" />
      {children}
    </AbsoluteFill>
  );
}

export function Masthead() {
  return (
    <div className="mast safe">
      <div className="mark">
        <i />
        <i />
        <i />
      </div>
      <span>DESIGN UNDER LOAD</span>
      <div className="mast-line" />
    </div>
  );
}

export function Captions({
  caption,
  maxFrames,
}: {
  caption: Caption;
  maxFrames: number;
}) {
  const frame = useCurrentFrame();
  const fade = ease(frame, Math.max(0, maxFrames - 4), maxFrames);
  return (
    <div className="captions safe" style={{ opacity: 1 - fade }}>
      <div className="caption-box">{caption.text}</div>
    </div>
  );
}
