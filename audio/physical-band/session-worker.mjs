import { renderParts } from "./session-synthesis.mjs?v=2";
import { learn } from "./session-tone.mjs?v=2";
import { perform, timing } from "./session-score.mjs?v=2";

self.onmessage = ({ data }) => {
  try {
    const result = data.score
      ? perform(data.score, timing(data.groove, data.chart), data.kit, learn(data.reference))
      : { channels: renderParts(data.layers, data.trims), rate: 44100 };
    const transfer = Object.values(result.channels)
      .flat()
      .map((x) => x.buffer);
    self.postMessage({ id: data.id, ...result }, transfer);
  } catch {
    self.postMessage({ id: data.id, error: true });
  }
};
