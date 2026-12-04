import { Composition, Still } from "remotion";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/dm-sans";
import "./design.css";
import { Cover, Production, placeholder } from "./Production";

export function RemotionRoot() {
  return (
    <>
      <Composition
        id="Short"
        component={Production}
        width={1080}
        height={1920}
        fps={30}
        durationInFrames={90}
        defaultProps={placeholder}
        calculateMetadata={({ props }) => ({
          fps: props.timeline.fps,
          durationInFrames: props.timeline.frames,
        })}
      />
      <Still
        id="Thumbnail"
        component={Cover}
        width={1080}
        height={1920}
        defaultProps={placeholder}
      />
    </>
  );
}
