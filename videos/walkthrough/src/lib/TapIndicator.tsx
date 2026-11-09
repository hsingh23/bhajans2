import React from "react";
import { Easing, interpolate } from "remotion";
import { brand } from "./brand";
import { clamp, type ClipEvent } from "./timeline";

// Fingertips, tap ripples, drags and pinches drawn from the capture's event
// log, in app CSS px. `t` is CLIP time (seconds into the source clip), so the
// dots land exactly where and when the recorded gesture happened.
// Use this OR the capture's in-page tap overlay (capture.tapOverlay), not both.
const R = 21;

const Finger: React.FC<{ x: number; y: number; opacity: number; scale: number }> = ({ x, y, opacity, scale }) => (
  <div
    style={{
      position: "absolute", left: x - R, top: y - R, width: R * 2, height: R * 2, borderRadius: R,
      background: "rgba(255,255,255,0.42)", border: "2px solid rgba(255,255,255,0.9)",
      boxShadow: "0 4px 18px rgba(0,0,0,0.35)", opacity, scale: String(scale),
    }}
  />
);

const Ripple: React.FC<{ x: number; y: number; p: number }> = ({ x, y, p }) => {
  const r = interpolate(p, [0, 1], [R, R * 2.8], { ...clamp, easing: Easing.out(Easing.cubic) });
  return (
    <div
      style={{
        position: "absolute", left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: r,
        border: `3px solid ${brand.colors.accent}`, opacity: interpolate(p, [0, 0.15, 1], [0, 0.9, 0], clamp),
      }}
    />
  );
};

const along = (path: { x: number; y: number; t: number }[], t: number) => {
  if (t <= path[0].t) return path[0];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    if (t <= b.t) {
      const k = b.t === a.t ? 1 : (t - a.t) / (b.t - a.t);
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
    }
  }
  return path[path.length - 1];
};

export const TapIndicator: React.FC<{ events: ClipEvent[]; t: number }> = ({ events, t }) => (
  <>
    {events.map((e, i) => {
      if (e.type === "tap" && e.x !== undefined && e.y !== undefined) {
        const d = t - e.t;
        if (d < -0.3 || d > 0.7) return null;
        return (
          <React.Fragment key={i}>
            {d >= 0 && <Ripple x={e.x} y={e.y} p={d / 0.6} />}
            <Finger
              x={e.x}
              y={e.y}
              opacity={interpolate(d, [-0.3, -0.12, 0.22, 0.42], [0, 1, 1, 0], clamp)}
              scale={interpolate(d, [-0.3, -0.05, 0.02, 0.16], [1.35, 1, 0.82, 1], clamp)}
            />
          </React.Fragment>
        );
      }
      if (e.tEnd === undefined || t < e.t - 0.3 || t > e.tEnd + 0.35) return null;
      const opacity = interpolate(t, [e.t - 0.3, e.t - 0.1, e.tEnd + 0.05, e.tEnd + 0.35], [0, 1, 1, 0], clamp);
      if (e.path?.length) {
        const p = along(e.path, t);
        return <Finger key={i} x={p.x} y={p.y} opacity={opacity} scale={interpolate(t, [e.t - 0.3, e.t], [1.3, 0.9], clamp)} />;
      }
      if (e.frames?.length) {
        let pts = e.frames[0].pts;
        for (const f of e.frames) if (f.t <= t) pts = f.pts;
        return (
          <React.Fragment key={i}>
            {pts.map((p, j) => (
              <Finger key={j} x={p.x} y={p.y} opacity={opacity} scale={0.92} />
            ))}
          </React.Fragment>
        );
      }
      return null;
    })}
  </>
);
