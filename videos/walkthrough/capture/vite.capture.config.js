// Dev server for the walkthrough recordings: the real app, with Firebase and
// push notifications swapped for local demo stand-ins (./demo). Run from the
// repo root:  bunx vite --config videos/walkthrough/capture/vite.capture.config.js
import { defineConfig, mergeConfig } from "vite";
import { fileURLToPath } from "node:url";
import base from "../../../vite.config.js";

const demo = (file) => fileURLToPath(new URL(`./demo/${file}`, import.meta.url));
const SWAPS = {
  "./firebase": demo("firebase.js"),
  "./notifications": demo("notifications.js"),
  "firebase/auth": demo("firebase-auth.js"),
  "@tanstack/react-query-devtools": demo("devtools.js"),
};

const demoFirebase = () => ({
  name: "walkthrough-demo-firebase",
  enforce: "pre",
  resolveId(source, importer) {
    if (!importer || importer.includes("/videos/walkthrough/")) return null;
    if (!importer.includes("/src/")) return null;
    return SWAPS[source.replace(/\.js$/, "")] ?? null;
  },
});

export default mergeConfig(
  base,
  defineConfig({
    root: fileURLToPath(new URL("../../../", import.meta.url)),
    plugins: [demoFirebase()],
    server: { port: 5181, strictPort: true },
  }),
);
