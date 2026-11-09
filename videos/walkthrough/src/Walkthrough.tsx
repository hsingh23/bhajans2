import React from "react";
import {
  AbsoluteFill,
  Easing,
  Freeze,
  Img,
  interpolate,
  Sequence,
  Series,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Audio, Video } from "@remotion/media";
import scenesData from "./scenes.json";
import timing from "./timing.json";
import { brand, fonts } from "./lib/brand";
import { APP_H, APP_W, PhoneFrame, phoneHeight } from "./lib/PhoneFrame";
import { TapIndicator } from "./lib/TapIndicator";
import { footage } from "./lib/timeline";

type SceneSpec = {
  id: string;
  clip: string;
  eyebrow: string;
  title: string;
  accent: string;
  points: string[];
  vo: string;
  sampleAudio?: boolean;
};
type SceneTiming = (typeof timing.scenes)[number];

const scenes = scenesData as SceneSpec[];
const FPS = timing.fps;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const ease = Easing.bezier(0.16, 1, 0.3, 1);

const PHONE_HEIGHT = 960;
const PHONE_W = (PHONE_HEIGHT / phoneHeight(1)) * 1;
const STATUS_BG: Record<string, string> = { email: "#ffffff" };

export const totalFrames = () => timing.scenes.reduce((a, s) => a + s.frames, 0) + Math.round(timing.endCard * FPS);

// ---------------------------------------------------------------- footage
const Screen: React.FC<{ spec: SceneSpec; t: SceneTiming }> = ({ spec, t }) => {
  const frame = useCurrentFrame();
  const clip = footage[spec.clip];
  const clipT = t.from + (frame / FPS) * t.rate; // seconds into the source clip
  const lastFrame = Math.max(0, Math.floor(((t.clipLen - 0.07) * FPS) / t.rate));
  const playing = clipT < t.from + t.clipLen - 0.05;
  const video = (
    <Video
      src={staticFile(clip.src)}
      trimBefore={Math.round(t.from * FPS)}
      playbackRate={t.rate}
      muted
      style={{ width: APP_W, height: APP_H, display: "block", objectFit: "cover" }}
    />
  );
  return (
    <>
      {playing ? video : <Freeze frame={lastFrame}>{video}</Freeze>}
      <TapIndicator events={clip.events} t={clipT} />
    </>
  );
};

// ---------------------------------------------------------------- text side
const Copy: React.FC<{ spec: SceneSpec; t: SceneTiming }> = ({ spec, t }) => {
  const frame = useCurrentFrame();
  const voStart = t.voAt * FPS;
  // Points appear spread across the narration, the first right away.
  const pointAt = (i: number) => voStart + (i / Math.max(1, spec.points.length)) * t.vo * FPS * 0.8;
  return (
    <div style={{ position: "absolute", left: 150, top: 0, bottom: 0, width: 960, display: "flex", flexDirection: "column", justifyContent: "center" }}>
      <div
        style={{
          fontFamily: fonts.sans,
          fontWeight: 900,
          fontSize: 28,
          letterSpacing: 4,
          textTransform: "uppercase",
          color: brand.colors.accent,
          opacity: interpolate(frame, [0, 12], [0, 1], { ...clamp, easing: ease }),
          translate: interpolate(frame, [0, 18], ["0px 18px", "0px 0px"], { ...clamp, easing: ease }),
        }}
      >
        {spec.eyebrow}
      </div>
      <div
        style={{
          fontFamily: fonts.serif,
          fontSize: 96,
          lineHeight: 1.08,
          color: brand.colors.ink,
          marginTop: 18,
          opacity: interpolate(frame, [4, 20], [0, 1], { ...clamp, easing: ease }),
          translate: interpolate(frame, [4, 24], ["0px 26px", "0px 0px"], { ...clamp, easing: ease }),
        }}
      >
        {spec.title} <span style={{ fontStyle: "italic", color: brand.colors.accent }}>{spec.accent}</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 20, marginTop: 52 }}>
        {spec.points.map((p, i) => (
          <div
            key={p}
            style={{
              alignSelf: "flex-start",
              display: "flex",
              alignItems: "center",
              gap: 18,
              background: brand.colors.card,
              border: "1px solid #e7ded2",
              borderRadius: 18,
              padding: "18px 28px",
              boxShadow: "0 6px 18px rgba(67,44,30,0.08)",
              fontFamily: fonts.sans,
              fontSize: 36,
              color: brand.colors.ink,
              opacity: interpolate(frame, [pointAt(i), pointAt(i) + 12], [0, 1], { ...clamp, easing: ease }),
              translate: interpolate(frame, [pointAt(i), pointAt(i) + 16], ["-24px 0px", "0px 0px"], { ...clamp, easing: ease }),
            }}
          >
            <span style={{ width: 14, height: 14, borderRadius: 7, background: brand.colors.appBg, flex: "none" }} />
            {p}
          </div>
        ))}
      </div>
    </div>
  );
};

// A small "now playing" tag while the sample excerpt plays.
const SampleTag: React.FC<{ at: number }> = ({ at }) => {
  const frame = useCurrentFrame();
  const start = at * FPS;
  const end = start + timing.sample * FPS;
  const bars = [0, 1, 2, 3, 4];
  return (
    <div
      style={{
        position: "absolute",
        left: 150,
        bottom: 150,
        display: "flex",
        alignItems: "center",
        gap: 16,
        padding: "14px 24px",
        borderRadius: 40,
        background: brand.colors.ink,
        color: "#fff",
        fontFamily: fonts.sans,
        fontSize: 28,
        fontWeight: 700,
        opacity: interpolate(frame, [start - 6, start + 6, end - 10, end], [0, 1, 1, 0], clamp),
      }}
    >
      <div style={{ display: "flex", gap: 5, alignItems: "flex-end", height: 26 }}>
        {bars.map((b) => (
          <div
            key={b}
            style={{ width: 6, borderRadius: 3, background: brand.colors.appBg, height: 8 + 18 * Math.abs(Math.sin((frame + b * 7) / 5)) }}
          />
        ))}
      </div>
      Sample: the ending of Gopala Govinda Krishna
    </div>
  );
};

const Scene: React.FC<{ spec: SceneSpec; t: SceneTiming; index: number }> = ({ spec, t, index }) => {
  const frame = useCurrentFrame();
  const sceneFrames = t.frames;
  const enter = interpolate(frame, [0, 16], [0, 1], { ...clamp, easing: ease });
  const exit = interpolate(frame, [sceneFrames - 10, sceneFrames], [1, 0], clamp);
  return (
    <AbsoluteFill style={{ opacity: Math.min(enter, exit) }}>
      <Copy spec={spec} t={t} />
      <div
        style={{
          position: "absolute",
          right: 210,
          top: (1080 - PHONE_HEIGHT) / 2,
          translate: index === 0 ? interpolate(frame, [0, 26], ["0px 140px", "0px 0px"], { ...clamp, easing: ease }) : undefined,
        }}
      >
        <PhoneFrame width={PHONE_W} statusBg={STATUS_BG[spec.clip]}>
          <Screen spec={spec} t={t} />
        </PhoneFrame>
      </div>
      <Sequence from={Math.round(t.voAt * FPS)} layout="none" name={`VO ${spec.id}`}>
        <Audio src={staticFile(`audio/vo-norm/${spec.id}.mp3`)} />
      </Sequence>
      {t.sampleAt !== null ? (
        <>
          <Sequence from={Math.round(t.sampleAt * FPS)} layout="none" name="Sample excerpt">
            <Audio src={staticFile("audio/sample-ending-n.mp3")} volume={0.9} />
          </Sequence>
          <SampleTag at={t.sampleAt} />
        </>
      ) : null}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- chrome
const ChapterBar: React.FC = () => {
  const frame = useCurrentFrame();
  let acc = 0;
  let current = scenes.length;
  for (let i = 0; i < timing.scenes.length; i++) {
    if (frame < acc + timing.scenes[i].frames) {
      current = i;
      break;
    }
    acc += timing.scenes[i].frames;
  }
  if (current >= scenes.length) return null;
  const spec = scenes[current];
  const done = timing.scenes.slice(0, current).reduce((a, s) => a + s.frames, 0);
  const within = (frame - done) / timing.scenes[current].frames;
  return (
    <div style={{ position: "absolute", left: 150, right: 720, bottom: 56, display: "flex", alignItems: "center", gap: 28 }}>
      <div style={{ fontFamily: fonts.sans, fontSize: 22, fontWeight: 700, color: brand.colors.muted, width: 360, whiteSpace: "nowrap" }}>
        {current + 1} / {scenes.length} · {spec.eyebrow.replace(/ · step \d/, "")}
      </div>
      <div style={{ flex: 1, display: "flex", gap: 6 }}>
        {timing.scenes.map((s, i) => (
          <div key={s.id} style={{ flex: s.frames, height: 6, borderRadius: 3, background: "#e2d6c6", overflow: "hidden" }}>
            <div
              style={{
                height: "100%",
                width: `${(i < current ? 1 : i === current ? within : 0) * 100}%`,
                background: brand.colors.accent,
              }}
            />
          </div>
        ))}
      </div>
    </div>
  );
};

const Background: React.FC = () => (
  <AbsoluteFill
    style={{
      background: `radial-gradient(900px 700px at 1420px 540px, ${brand.colors.glow}, rgba(250,169,0,0) 70%), linear-gradient(160deg, ${brand.colors.bg} 0%, ${brand.colors.bgDeep} 100%)`,
    }}
  />
);

const EndCard: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 28 }}>
      <Img
        src={staticFile(brand.logo)}
        style={{
          width: 200,
          height: 200,
          borderRadius: 100,
          boxShadow: "0 20px 50px rgba(67,44,30,0.18)",
          scale: interpolate(frame, [0, 24], [0.8, 1], { ...clamp, easing: ease }),
          opacity: interpolate(frame, [0, 14], [0, 1], clamp),
        }}
      />
      <div style={{ fontFamily: fonts.serif, fontSize: 96, color: brand.colors.ink, opacity: interpolate(frame, [8, 24], [0, 1], clamp) }}>
        Happy <span style={{ fontStyle: "italic", color: brand.colors.accent }}>singing</span>
      </div>
      <div style={{ fontFamily: fonts.sans, fontWeight: 700, fontSize: 40, letterSpacing: 2, color: brand.colors.muted, opacity: interpolate(frame, [16, 32], [0, 1], clamp) }}>
        sing.withamma.com
      </div>
    </AbsoluteFill>
  );
};

// Quiet music bed under the whole tour, dipped under every line.
const MusicBed: React.FC = () => {
  const { durationInFrames } = useVideoConfig();
  const windows: [number, number][] = [];
  let acc = 0;
  for (const s of timing.scenes) {
    const a = acc + s.voAt * FPS;
    windows.push([a, a + s.vo * FPS]);
    if (s.sampleAt !== null) windows.push([acc + s.sampleAt * FPS, acc + (s.sampleAt + timing.sample) * FPS]);
    acc += s.frames;
  }
  const volume = (f: number) => {
    let duck = 0;
    for (const [a, b] of windows) duck = Math.max(duck, interpolate(f, [a - 10, a, b, b + 15], [0, 1, 1, 0], clamp));
    const fade = interpolate(f, [0, 30, durationInFrames - 75, durationInFrames - 1], [0, 1, 1, 0], clamp);
    return interpolate(duck, [0, 1], [0.22, 0.07]) * fade;
  };
  return <Audio name="Music bed" src={staticFile("audio/music.mp3")} loop loopVolumeCurveBehavior="extend" volume={volume} />;
};

export const Walkthrough: React.FC = () => (
  <AbsoluteFill style={{ background: brand.colors.bg }}>
    <Background />
    <Series>
      {scenes.map((spec, i) => (
        <Series.Sequence key={spec.id} name={spec.id} durationInFrames={timing.scenes[i].frames}>
          <Scene spec={spec} t={timing.scenes[i]} index={i} />
        </Series.Sequence>
      ))}
      <Series.Sequence name="End card" durationInFrames={Math.round(timing.endCard * FPS)}>
        <EndCard />
      </Series.Sequence>
    </Series>
    <ChapterBar />
    <MusicBed />
  </AbsoluteFill>
);
