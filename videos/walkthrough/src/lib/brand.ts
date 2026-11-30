import { loadFont as loadLora } from "@remotion/google-fonts/Lora";
import { loadFont as loadLato } from "@remotion/google-fonts/Lato";

// Sing with Amma's own look: the app's orange header, and the cream and
// terracotta of its branded emails (functions/src/mail.js).
const lora = loadLora("normal", { weights: ["400", "600"], subsets: ["latin"] });
loadLora("italic", { weights: ["400", "600"], subsets: ["latin"] });
const lato = loadLato("normal", { weights: ["400", "700", "900"], subsets: ["latin"] });

export const fonts = { serif: lora.fontFamily, sans: lato.fontFamily };

export const brand = {
  colors: {
    bg: "#f4efe7",
    bgDeep: "#ece2d4",
    card: "#fffdf9",
    ink: "#432c1e",
    muted: "#74685c",
    accent: "#a9441d",
    appBg: "#faa900",
    glow: "rgba(250,169,0,0.28)",
  },
  logo: "brand/logo.png",
};
