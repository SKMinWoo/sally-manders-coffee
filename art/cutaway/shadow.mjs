// The ground shadow, graded. Blender's shadow catcher writes the page's shadow as pure black at up to nine
// tenths opaque, under a faint tint that runs to the picture's edges. Over the shop's cream that read as holes
// in the page and a grey rectangle round the model (2026-12-24). A real shadow on cream paper is brown, and it
// lets the paper through, so:
//
//   the tint every pixel carries is taken off, and what is left fades out well inside the picture
//   the black becomes the page's own dark brown, about two thirds as strong
//   it still closes to full strength right under a thing that touches the ground, or the van would float
//
//     node art/cutaway/shadow.mjs       after cutaway.py's passes and before closed.mjs and front.mjs
//     node art/cutaway/shadow.mjs --pegs    after cutaway.py --pegs: out/pegs/* into public/cutaway
//     node art/cutaway/shadow.mjs --close   after cutaway.py --close and the first of these: out/close/* likewise
//
// Reads out/{beauty,dark,shade}-raw.webp, the passes as rendered (copy them there first: grading a graded picture
// would lighten it twice), and writes public/cutaway/hero-beauty.webp, hero-dark.webp and out/shade-graded.webp.
// The lamp-off picture is rendered on nothing, so it gets the same shadow laid under it, fainter: without one the
// shop lost its ground the moment the lamp went down. The portfolio's shop-turn.mjs grades its frames with `grade` too.
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const BROWN = [58, 34, 18], TINT = 26, STRONG = 0.64;
const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/**
 * Grades raw RGBA in place. `rect` is where the shop's own picture lies in this one (the whole of it, unless this
 * is a frame of the camera turn), and `fade` how far the fade toward that picture's edges has come, 0 to 1.
 * `tint` is the alpha, of 255, below which a shadow is taken off altogether.
 */
export function grade(px, W, H, { rect = [0, 0, W, H], fade = 1, tint = TINT } = {}) {
  const [rx, ry, rw, rh] = rect;
  for (let y = 0, i = 0; y < H; y++) {
    const v = (y - ry) / rh, fy = smooth(0.02, 0.2, v) * smooth(0.02, 0.16, 1 - v);
    for (let x = 0; x < W; x++, i += 4) {
      const a = px[i + 3];
      if (!a || a === 255) continue;
      // how much of this pixel is shadow, not the soft edge of a thing: the shadow has no colour of its own
      const k = 1 - smooth(14, 60, Math.max(px[i], px[i + 1], px[i + 2]));
      if (!k) continue;
      const u = (x - rx) / rw, f = 1 - fade * (1 - smooth(0.02, 0.17, u) * smooth(0.02, 0.17, 1 - u) * fy);
      const left = (clamp((a - tint) / (255 - tint)) * 255) * f, to = left * (STRONG + (1 - STRONG) * smooth(225, 254, a));
      px[i + 3] = Math.round(a + (to - a) * k);
      for (let c = 0; c < 3; c++) px[i + c] = Math.round(px[i + c] + (BROWN[c] - px[i + c]) * k);
    }
  }
  return px;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { default: sharp } = await import("sharp");
  const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = path.join(HERE, "out"), PUB = path.resolve(HERE, "../../public/cutaway");
  const load = async (f) => { const { data, info } = await sharp(path.join(OUT, f)).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, W: info.width, H: info.height }; };
  // a lamp-off picture over the lit one's ground, at most of its strength
  const under = (px, shadowAt) => {
    for (let p = 0, i = 0; i < px.length; p++, i += 4) {
      const a = px[i + 3] / 255, g = (shadowAt(p) / 255) * 0.72, out = a + g * (1 - a);
      if (!out || a === 1) continue;
      for (let c = 0; c < 3; c++) px[i + c] = Math.round((px[i + c] * a + BROWN[c] * g * (1 - a)) / out);
      px[i + 3] = Math.round(out * 255);
    }
  };
  const save = (data, W, H, to, quality = 92) => sharp(data, { raw: { width: W, height: H, channels: 4 } }).webp({ quality, alphaQuality: 100 }).toFile(to);
  if (process.argv.includes("--pegs")) {
    // Guests and their cups. A second, fainter shadow fell behind each from the lamp at the door, and stopped dead
    // at the edge of the floor they were shot on: in the set nothing else has two, so theirs goes.
    const { readdir } = await import("node:fs/promises");
    const files = (await readdir(path.join(OUT, "pegs"))).filter((f) => f.endsWith(".webp"));
    await Promise.all(files.map(async (f) => {
      const p = await load(path.join("pegs", f));
      grade(p.data, p.W, p.H, { tint: 80 });
      await save(p.data, p.W, p.H, path.join(PUB, f));
    }));
    console.log(`graded ${files.length} sprites`);
    process.exit(0);
  }
  if (process.argv.includes("--close")) {
    // The close-ups are the hero's own picture nearer to, so they fade where it fades. The lamp-off ones are
    // rendered on nothing and take the hero's ground, or it would vanish as the page glides in: its shadow is
    // carried on under the things that stand on it, whose edges are softer there than here.
    const { readdir, readFile } = await import("node:fs/promises");
    const meta = JSON.parse(await readFile(path.join(HERE, "../../components/front/cutaway.json"), "utf8")), [HW, HH] = meta.size;
    const hero = await load("../../../public/cutaway/hero-beauty.webp"), n = hero.W * hero.H;
    const ground = Buffer.alloc(n * 3);
    for (let p = 0, i = 0; p < n; p++, i += 4) if (hero.data[i + 3] < 200 && Math.max(hero.data[i], hero.data[i + 1], hero.data[i + 2]) < 70) { ground[p * 3] = hero.data[i + 3]; ground[p * 3 + 1] = 255; }
    const soft = await sharp(ground, { raw: { width: hero.W, height: hero.H, channels: 3 } }).blur(6).raw().toBuffer();
    for (let p = 0; p < n; p++) if (!ground[p * 3 + 1] && soft[p * 3 + 1] > 8) ground[p * 3] = Math.min(255, (soft[p * 3] * 255) / soft[p * 3 + 1]);
    const files = (await readdir(path.join(OUT, "close"))).filter((f) => f.endsWith(".webp"));
    for (const f of files) {
      const [key, light] = f.replace(".webp", "").split("-"), [x0, y0, x1, y1] = meta.close[key], c = await load(path.join("close", f));
      const sx = c.W / (x1 - x0), sy = c.H / (y1 - y0), k = hero.W / HW;
      if (light === "beauty") grade(c.data, c.W, c.H, { rect: [-x0 * sx, -y0 * sy, HW * sx, HH * sy] });
      else {
        const g = await sharp(ground, { raw: { width: hero.W, height: hero.H, channels: 3 } })
          .extract({ left: Math.round(x0 * k), top: Math.round(y0 * k), width: Math.min(hero.W - Math.round(x0 * k), Math.round((x1 - x0) * k)), height: Math.min(hero.H - Math.round(y0 * k), Math.round((y1 - y0) * k)) })
          .resize(c.W, c.H, { fit: "fill" }).raw().toBuffer();
        under(c.data, (p) => g[p * 3]);
      }
      await save(c.data, c.W, c.H, path.join(PUB, "close", f), 82);
    }
    console.log(`graded ${files.length} close-ups`);
    process.exit(0);
  }
  const [beauty, dark, shade] = await Promise.all(["beauty-raw.webp", "dark-raw.webp", "shade-raw.webp"].map(load));
  for (const p of [beauty, shade]) grade(p.data, p.W, p.H);
  // the dark picture over the beauty's ground, at most of its strength; where the beauty shows a thing, nothing
  if (dark.W !== beauty.W || dark.H !== beauty.H) throw new Error("render the beauty and dark passes at one size");
  under(dark.data, (p) => (beauty.data[p * 4 + 3] === 255 ? 0 : beauty.data[p * 4 + 3]));
  await Promise.all([save(beauty.data, beauty.W, beauty.H, path.join(PUB, "hero-beauty.webp")), save(dark.data, dark.W, dark.H, path.join(PUB, "hero-dark.webp")), save(shade.data, shade.W, shade.H, path.join(OUT, "shade-graded.webp"))]);
  console.log("graded hero-beauty.webp, hero-dark.webp and out/shade-graded.webp");
}
