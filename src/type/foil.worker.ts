import { inflateFoil, type FoilJob } from "./foil";

self.onmessage = (e: MessageEvent<{ id: number; job: FoilJob }>) => {
  const out = inflateFoil(e.data.job);
  (self as unknown as Worker).postMessage({ id: e.data.id, out }, out.flatMap((p) => [p.pos.buffer, p.nor.buffer, p.index.buffer, p.flat.buffer]));
};
