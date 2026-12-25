// The things in the street that the lifting roof passes behind: the lamp, the sandwich board, the truck
// and the tree, as their own layers over it (Alex, 2026-11-27: "there are holes cut out over where there
// are objects 'on top' of what is being lifted").
//
//     node art/cutaway/front.mjs        after cutaway.py's beauty, shell, held and shade passes, and closed.mjs
//
// cutaway.py renders the shell twice: whole (hero-shell.webp, with those things absent, so it lifts without
// holes) and with them held out (out/hero-held.webp). What the whole one covers and the held one doesn't is
// exactly what stands in front. It is taken from the frame itself, twice:
//
//   hero-front.webp        as the beauty pass shows them (the page in its light)
//   hero-front-shade.webp  as the shade pass shows them (roof on, its shadow cast)
//
// The page shows the front shade while the shade is up and crosses to the front as the shade lets go.
// Each has alpha 1 - (held alpha / shell alpha), so beauty + shade + shell + front shade is the closed
// frame closed.mjs composes, but for the soft edge pixels' rounding.
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUB = path.resolve(HERE, "../../public/cutaway");

const raw = async (f, w, h) => {
  let img = sharp(f).ensureAlpha();
  if (w) img = img.resize(w, h);
  return img.raw().toBuffer({ resolveWithObject: true });
};
const { data: shell, info } = await raw(path.join(PUB, "hero-shell.webp"));
const W = info.width, H = info.height;
const { data: held, info: hi } = await raw(path.join(HERE, "out/hero-held.webp"));
if (hi.width !== W || hi.height !== H) throw new Error(`held is ${hi.width}x${hi.height}, the shell ${W}x${H}: render both together`);
const { data: beauty } = await raw(path.join(PUB, "hero-beauty.webp"), W, H);
const { data: shade } = await raw(path.join(PUB, "hero-shade.webp"), W, H);

const front = Buffer.alloc(W * H * 4), frontShade = Buffer.alloc(W * H * 4);
let n = 0;
for (let i = 0; i < W * H * 4; i += 4) {
  const a0 = held[i + 3], a1 = shell[i + 3];
  if (a1 - a0 < 4) continue; // under two percent is the two renders' own noise
  const f = Math.round(255 * (1 - a0 / a1));
  n++;
  const k = shade[i + 3] / 255; // the shade as it lies over the beauty
  for (let c = 0; c < 3; c++) { front[i + c] = beauty[i + c]; frontShade[i + c] = Math.round(beauty[i + c] * (1 - k) + shade[i + c] * k); }
  front[i + 3] = frontShade[i + 3] = f;
}
if (!n) throw new Error("nothing stands in front of the shell: is hero-shell.webp the whole one?");

// the objects are small and sit on top of every pixel they cover, so they go lossless
const out = (buf, f) => sharp(buf, { raw: { width: W, height: H, channels: 4 } }).webp({ lossless: true }).toFile(path.join(PUB, f));
await out(front, "hero-front.webp");
await out(frontShade, "hero-front-shade.webp");
console.log(`${n} pixels stand in front; wrote hero-front.webp, hero-front-shade.webp`);
