// Draws the first, indigo app icons. The yellow ones in assets/ were not made with
// this, and running it overwrites them. Needs ImageMagick 7.
// Run from apps/mobile: node scripts/make-icons.mjs
import { execFileSync } from "node:child_process";

const INDIGO = ["#4A55E0", "#1E2A8A"]; // the icon's gradient
const BAND = "#FFB224";
const FONT = "/System/Library/Fonts/Supplemental/Arial Bold.ttf";
const SIZE = 1024;

// The mark's shapes, and the centre of their bounding box (x 27-163, y 8-90).
const CIRCLES = [[55, 62, 28], [95, 44, 36], [135, 60, 26]];
const RECT = [27, 58, 136, 32, 16];
const MARK = { cx: 95, cy: 49, width: 136 };

/** ImageMagick -draw arguments for the cloud, `width` px wide, centred on (cx, cy). */
function cloud(fill, width, cx, cy) {
  const s = width / MARK.width;
  const x = (v) => (cx + (v - MARK.cx) * s).toFixed(1);
  const y = (v) => (cy + (v - MARK.cy) * s).toFixed(1);
  const [rx, ry, rw, rh, rr] = RECT;
  return [
    "-fill", fill,
    ...CIRCLES.flatMap(([ccx, ccy, r]) => ["-draw", `circle ${x(ccx)},${y(ccy)} ${x(ccx + r)},${y(ccy)}`]),
    "-draw", `roundrectangle ${x(rx)},${y(ry)} ${x(rx + rw)},${y(ry + rh)} ${(rr * s).toFixed(1)},${(rr * s).toFixed(1)}`,
  ];
}

/** A "DEV" label on a band from y0 to y1, x0 to x1. */
function devBand(x0, y0, x1, y1, radius, pointsize) {
  return [
    "-fill", BAND, "-draw", radius ? `roundrectangle ${x0},${y0} ${x1},${y1} ${radius},${radius}` : `rectangle ${x0},${y0} ${x1},${y1}`,
    "-font", FONT, "-pointsize", String(pointsize), "-fill", INDIGO[1],
    "-gravity", "Center", "-annotate", `+0+${Math.round((y0 + y1) / 2 - SIZE / 2)}`, "DEV",
  ];
}

const gradient = ["-size", `${SIZE}x${SIZE}`, "-define", "gradient:angle=160", `gradient:${INDIGO[0]}-${INDIGO[1]}`];
const clear = ["-size", `${SIZE}x${SIZE}`, "xc:none"];
const magick = (name, args) => execFileSync("magick", [...args, `assets/${name}`], { stdio: "inherit" });

// iOS and the fallback icon: flat, opaque, square (iOS rounds the corners).
magick("icon.png", [...gradient, ...cloud("white", 620, 512, 500), "-alpha", "off"]);
magick("icon-dev.png", [...gradient, ...cloud("white", 620, 512, 440), ...devBand(0, 760, SIZE, 900, 0, 110), "-alpha", "off"]);

// Android adaptive icon: everything inside the 66% safe circle, background as its own layer.
magick("adaptive-background.png", [...gradient, "-alpha", "off"]);
magick("adaptive-foreground.png", [...clear, ...cloud("white", 440, 512, 512)]);
magick("adaptive-foreground-dev.png", [...clear, ...cloud("white", 440, 512, 470), ...devBand(392, 625, 632, 705, 40, 64)]);
magick("adaptive-monochrome.png", [...clear, ...cloud("white", 440, 512, 512)]);

// Splash: the cloud on the system background (white or black, from app.config.ts).
magick("splash-icon.png", [...clear, ...cloud(INDIGO[0], 1000, 512, 512)]);
