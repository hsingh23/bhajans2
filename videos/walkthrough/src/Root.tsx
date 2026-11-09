import React from "react";
import { Composition } from "remotion";
import { totalFrames, Walkthrough } from "./Walkthrough";

export const RemotionRoot: React.FC = () => (
  <Composition id="Walkthrough" component={Walkthrough} width={1920} height={1080} fps={30} durationInFrames={totalFrames()} />
);
