import React from "react";
import { AbsoluteFill, staticFile } from "remotion";
import { Video } from "@remotion/media";
import { brand, fonts } from "./brand";
import { cameraAt, footage, FPS, type CamKey } from "./timeline";
import { TapIndicator } from "./TapIndicator";

// App viewport the footage was captured at (CSS px) plus an iOS-style status
// bar above it, as an installed PWA shows. Everything inside the screen is
// laid out in app CSS px; the whole phone scales to `width` comp px.
export const APP_W = 390;
export const APP_H = 844;
export const STATUS_H = 47;
export const BEZEL = 13;
export const PHONE_W = APP_W + BEZEL * 2;
export const PHONE_H = APP_H + STATUS_H + BEZEL * 2;
export const phoneHeight = (width: number) => (width / PHONE_W) * PHONE_H;

/** Comp-space point of an app CSS-px point, for a phone at (left, top) with `width`. */
export const appToComp = (x: number, y: number, left: number, top: number, width: number) => {
  const k = width / PHONE_W;
  return { x: left + (BEZEL + x) * k, y: top + (BEZEL + STATUS_H + y) * k };
};

export const StatusBar: React.FC<{ ink?: string; bg?: string }> = ({ ink = "#1d1d1f", bg = brand.colors.appBg }) => (
  <div
    style={{
      position: "absolute", left: 0, top: 0, width: APP_W, height: STATUS_H, background: bg,
      display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 30px 0 40px",
      fontFamily: fonts.sans, fontWeight: 600, fontSize: 16, color: ink, boxSizing: "border-box",
    }}
  >
    <span>9:41</span>
    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
      <svg width="40" height="14" viewBox="0 0 40 14">
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} x={i * 4.5} y={10 - i * 3} width="3" height={4 + i * 3} rx="1" fill={ink} />
        ))}
        <path d="M28 4.5a9 9 0 0 1 11 0l-1.6 1.7a6.6 6.6 0 0 0-7.8 0zM30.5 7.2a5.4 5.4 0 0 1 6 0l-1.6 1.7a3 3 0 0 0-2.8 0zM33.5 10.4l1-1 1 1-1 1z" fill={ink} />
      </svg>
      <svg width="27" height="13" viewBox="0 0 27 13">
        <rect x="0.5" y="0.5" width="23" height="12" rx="3.5" fill="none" stroke={ink} strokeOpacity="0.45" />
        <rect x="2.5" y="2.5" width="16" height="8" rx="2" fill={ink} />
        <rect x="24.8" y="4.3" width="1.6" height="4.4" rx="0.8" fill={ink} fillOpacity="0.45" />
      </svg>
    </div>
  </div>
);

/**
 * A brand-neutral phone shell. `camera` keys zoom into a point of the app
 * screen (app CSS px) with eased moves; `t` is the time those keys refer to.
 * `overlay` renders above the screen, in app CSS px (tap dots, highlights).
 */
export const PhoneFrame: React.FC<{
  width: number;
  camera?: CamKey[];
  t?: number;
  children?: React.ReactNode;
  overlay?: React.ReactNode;
  shadow?: boolean;
  statusBg?: string;
}> = ({ width, camera, t = 0, children, overlay, shadow = true, statusBg }) => {
  const k = width / PHONE_W;
  const cam = cameraAt(camera, t);
  const fx = (BEZEL + cam.x) * k;
  const fy = (BEZEL + STATUS_H + cam.y) * k;
  return (
    <div style={{ position: "relative", width, height: PHONE_H * k, transformOrigin: `${fx}px ${fy}px`, scale: String(cam.z) }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: PHONE_W, height: PHONE_H, transform: `scale(${k})`, transformOrigin: "0 0" }}>
        <div
          style={{
            position: "absolute", inset: 0, borderRadius: 64,
            background: "linear-gradient(145deg,#3a3d38 0%,#16171a 38%,#0a0a0b 62%,#2c2e2a 100%)",
            boxShadow: shadow
              ? "0 60px 120px rgba(0,0,0,0.55), 0 20px 40px rgba(0,0,0,0.45), inset 0 0 0 1.5px rgba(255,255,255,0.10)"
              : "inset 0 0 0 1.5px rgba(255,255,255,0.10)",
          }}
        />
        {[[170, 34], [228, 64], [304, 64]].map(([top, h]) => (
          <div key={top} style={{ position: "absolute", left: -3, top, width: 4, height: h, borderRadius: 2, background: "#2a2c28" }} />
        ))}
        <div style={{ position: "absolute", right: -3, top: 250, width: 4, height: 96, borderRadius: 2, background: "#2a2c28" }} />
        <div
          style={{
            position: "absolute", left: BEZEL, top: BEZEL, width: APP_W, height: APP_H + STATUS_H,
            borderRadius: 51, overflow: "hidden", background: brand.colors.appBg,
          }}
        >
          <StatusBar bg={statusBg} />
          <div style={{ position: "absolute", left: 0, top: STATUS_H, width: APP_W, height: APP_H, overflow: "hidden" }}>
            {children}
            {overlay ? <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>{overlay}</div> : null}
          </div>
          <div style={{ position: "absolute", left: APP_W / 2 - 58, top: 11, width: 116, height: 33, borderRadius: 20, background: "#000" }} />
          <div
            style={{
              position: "absolute", inset: 0, borderRadius: 51, pointerEvents: "none",
              background: "linear-gradient(115deg, rgba(255,255,255,0.06) 0%, rgba(255,255,255,0) 32%)",
            }}
          />
        </div>
      </div>
    </div>
  );
};

/**
 * Plays a captured clip inside the phone screen from clip second `from` at
 * `rate`. Missing clips render a labelled placeholder so drafts still render
 * before every clip is captured. `taps` draws Remotion-side tap indicators
 * (use when the capture ran with tapOverlay: false).
 */
export const ClipScreen: React.FC<{ clip?: string; from?: number; rate?: number; t?: number; taps?: boolean }> = ({
  clip,
  from = 0,
  rate = 1,
  t = 0,
  taps = false,
}) => {
  const c = clip ? footage[clip] : undefined;
  if (!c) {
    return (
      <AbsoluteFill style={{ background: "#222", color: "#f55", fontFamily: fonts.sans, fontSize: 22, alignItems: "center", justifyContent: "center", textAlign: "center" }}>
        missing clip
        <br />
        {clip ?? "(none)"}
      </AbsoluteFill>
    );
  }
  return (
    <>
      <Video
        src={staticFile(c.src)}
        trimBefore={Math.round(from * FPS)}
        playbackRate={rate}
        muted
        style={{ width: APP_W, height: APP_H, display: "block", objectFit: "cover" }}
      />
      {taps ? <TapIndicator events={c.events} t={from + t * rate} /> : null}
    </>
  );
};
