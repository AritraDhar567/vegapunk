import { useEffect, useRef } from "react";

const MAP_W = 1448;
const MAP_H = 1086;

/** Four corners in native 1448x1086 image pixels: [TopLeft, TopRight, BottomRight, BottomLeft]. */
export type Quad = [
  [number, number],
  [number, number],
  [number, number],
  [number, number],
];

export interface ScreenZone {
  id: string;
  room: string;
  /** Exact 4-corner perspective glass polygon in 1448x1086 image pixels. */
  quad: Quad;
  /** Stagger delay in seconds during initial Night Mode CRT boot wave. */
  bootDelay?: number;
  /** Phosphor hue tint. */
  tint?: "cyan" | "mint";
}

export interface LampRaySource {
  id: string;
  kind: "desk" | "floor" | "tube";
  apexX: number;
  apexY: number;
  shadeW: number;
  targetX: number;
  targetY: number;
  beamW: number;
  hue?: "warm" | "cool";
}

export interface HologramGlobe {
  id: string;
  cx: number;
  cy: number;
  r: number;
  pedestalX: number;
  pedestalY: number;
  tiltDeg: number;
}

/** All 59 monitor/terminal glass quads mapped directly to office_full_map.png (1448x1086). */
export const NIGHT_SCREENS: ScreenZone[] = [
  // Briefing (SonarQube Harbor)
  { id: "brf-main", room: "briefing", quad: [[169, 53], [297, 53], [297, 118], [169, 118]], bootDelay: 0.0, tint: "cyan" },
  { id: "brf-kiosk", room: "briefing", quad: [[338, 100], [352, 100], [352, 113], [338, 113]], bootDelay: 0.08, tint: "cyan" },
  { id: "brf-podium-1", room: "briefing", quad: [[414, 179], [422, 175], [422, 198], [414, 202]], bootDelay: 0.14, tint: "cyan" },
  { id: "brf-podium-2", room: "briefing", quad: [[427, 172], [431, 170], [431, 189], [427, 191]], bootDelay: 0.18, tint: "cyan" },

  // Meeting (Pythagoras Lab)
  { id: "mtg-main", room: "meeting", quad: [[689, 52], [786, 52], [786, 102], [689, 102]], bootDelay: 0.05, tint: "cyan" },
  { id: "mtg-box-l", room: "meeting", quad: [[531, 69], [545, 69], [545, 86], [531, 86]], bootDelay: 0.12, tint: "mint" },
  { id: "mtg-desk-l1", room: "meeting", quad: [[578, 76], [591, 76], [591, 87], [578, 87]], bootDelay: 0.16, tint: "cyan" },
  { id: "mtg-desk-l2", room: "meeting", quad: [[609, 77], [619, 77], [619, 89], [609, 89]], bootDelay: 0.2, tint: "mint" },
  { id: "mtg-wall-sq", room: "meeting", quad: [[797, 68], [810, 68], [810, 79], [797, 79]], bootDelay: 0.1, tint: "mint" },
  { id: "mtg-pc-1", room: "meeting", quad: [[872, 72], [886, 72], [886, 87], [872, 87]], bootDelay: 0.15, tint: "mint" },
  { id: "mtg-pc-2", room: "meeting", quad: [[900, 70], [921, 70], [921, 90], [900, 90]], bootDelay: 0.21, tint: "mint" },
  { id: "mtg-pc-3", room: "meeting", quad: [[933, 73], [954, 79], [954, 104], [933, 95]], bootDelay: 0.26, tint: "mint" },
  { id: "mtg-lap-1", room: "meeting", quad: [[642, 180], [656, 186], [655, 200], [641, 193]], bootDelay: 0.14, tint: "cyan" },
  { id: "mtg-lap-2", room: "meeting", quad: [[685, 183], [702, 183], [702, 195], [685, 195]], bootDelay: 0.19, tint: "cyan" },
  { id: "mtg-lap-3", room: "meeting", quad: [[776, 183], [794, 183], [794, 195], [776, 195]], bootDelay: 0.23, tint: "cyan" },
  { id: "mtg-lap-4", room: "meeting", quad: [[817, 182], [830, 177], [831, 191], [818, 196]], bootDelay: 0.28, tint: "cyan" },
  { id: "mtg-side-l1", room: "meeting", quad: [[513, 155], [520, 150], [520, 172], [513, 176]], bootDelay: 0.22, tint: "cyan" },
  { id: "mtg-side-l2", room: "meeting", quad: [[513, 181], [520, 178], [520, 197], [513, 201]], bootDelay: 0.27, tint: "cyan" },
  { id: "mtg-side-r", room: "meeting", quad: [[958, 158], [967, 152], [967, 177], [958, 182]], bootDelay: 0.3, tint: "cyan" },

  // Approval (Mainland Gate)
  { id: "app-wall", room: "approval", quad: [[1098, 63], [1142, 63], [1142, 87], [1098, 87]], bootDelay: 0.08, tint: "cyan" },
  { id: "app-back-1", room: "approval", quad: [[1066, 98], [1079, 98], [1079, 108], [1066, 108]], bootDelay: 0.14, tint: "mint" },
  { id: "app-back-2", room: "approval", quad: [[1088, 98], [1099, 98], [1099, 105], [1088, 105]], bootDelay: 0.18, tint: "mint" },
  { id: "app-back-3", room: "approval", quad: [[1105, 98], [1116, 98], [1116, 105], [1105, 105]], bootDelay: 0.22, tint: "mint" },
  { id: "app-kiosk-r", room: "approval", quad: [[1310, 91], [1323, 91], [1323, 100], [1310, 100]], bootDelay: 0.25, tint: "cyan" },
  { id: "app-desk", room: "approval", quad: [[1262, 155], [1266, 153], [1266, 175], [1262, 177]], bootDelay: 0.29, tint: "cyan" },
  { id: "app-side-l", room: "approval", quad: [[1050, 162], [1060, 166], [1060, 190], [1050, 185]], bootDelay: 0.16, tint: "cyan" },
  { id: "app-side-r", room: "approval", quad: [[1382, 192], [1394, 186], [1394, 210], [1382, 215]], bootDelay: 0.27, tint: "cyan" },

  // Workspace (Edison Workshop)
  { id: "ws-mon-1", room: "workspace", quad: [[216, 564], [238, 564], [238, 586], [216, 586]], bootDelay: 0.06, tint: "mint" },
  { id: "ws-mon-2", room: "workspace", quad: [[403, 564], [425, 564], [425, 586], [403, 586]], bootDelay: 0.14, tint: "mint" },
  { id: "ws-mon-3", room: "workspace", quad: [[436, 576], [449, 581], [449, 597], [436, 592]], bootDelay: 0.2, tint: "mint" },
  { id: "ws-back-l", room: "workspace", quad: [[333, 489], [342, 489], [342, 498], [333, 498]], bootDelay: 0.12, tint: "cyan" },
  { id: "ws-back-r1", room: "workspace", quad: [[384, 504], [395, 504], [395, 515], [384, 515]], bootDelay: 0.18, tint: "cyan" },
  { id: "ws-back-r2", room: "workspace", quad: [[406, 484], [426, 484], [426, 499], [406, 499]], bootDelay: 0.24, tint: "cyan" },
  { id: "ws-bot-l1", room: "workspace", quad: [[83, 654], [97, 657], [97, 667], [83, 664]], bootDelay: 0.26, tint: "cyan" },
  { id: "ws-bot-l2", room: "workspace", quad: [[114, 657], [126, 657], [126, 667], [114, 667]], bootDelay: 0.3, tint: "cyan" },

  // Command (Shaka Dome) — isometric wing panels + central map + curved console monitors
  { id: "cmd-map", room: "command", quad: [[1066, 486], [1247, 486], [1247, 572], [1066, 572]], bootDelay: 0.0, tint: "cyan" },
  { id: "cmd-l1", room: "command", quad: [[927, 505], [981, 491], [981, 541], [927, 560]], bootDelay: 0.1, tint: "cyan" },
  { id: "cmd-l2", room: "command", quad: [[989, 490], [1052, 485], [1052, 535], [989, 544]], bootDelay: 0.05, tint: "cyan" },
  { id: "cmd-l3", room: "command", quad: [[927, 566], [981, 546], [981, 596], [927, 616]], bootDelay: 0.16, tint: "cyan" },
  { id: "cmd-l4", room: "command", quad: [[989, 549], [1052, 540], [1052, 591], [989, 600]], bootDelay: 0.11, tint: "cyan" },
  { id: "cmd-r1", room: "command", quad: [[1255, 485], [1317, 492], [1317, 542], [1255, 535]], bootDelay: 0.05, tint: "cyan" },
  { id: "cmd-r2", room: "command", quad: [[1325, 494], [1376, 508], [1376, 562], [1325, 546]], bootDelay: 0.1, tint: "cyan" },
  { id: "cmd-r3", room: "command", quad: [[1255, 541], [1317, 549], [1317, 599], [1255, 591]], bootDelay: 0.11, tint: "cyan" },
  { id: "cmd-r4", room: "command", quad: [[1325, 552], [1376, 567], [1376, 616], [1325, 599]], bootDelay: 0.16, tint: "cyan" },
  { id: "cmd-pad-l", room: "command", quad: [[971, 604], [992, 599], [1001, 612], [979, 617]], bootDelay: 0.22, tint: "mint" },
  { id: "cmd-pad-r", room: "command", quad: [[1314, 600], [1335, 605], [1327, 618], [1306, 613]], bootDelay: 0.22, tint: "mint" },
  { id: "cmd-c1", room: "command", quad: [[1060, 628], [1087, 618], [1087, 646], [1060, 657]], bootDelay: 0.28, tint: "cyan" },
  { id: "cmd-c2", room: "command", quad: [[1098, 614], [1127, 609], [1127, 635], [1098, 640]], bootDelay: 0.24, tint: "cyan" },
  { id: "cmd-c3", room: "command", quad: [[1136, 608], [1172, 608], [1172, 630], [1136, 630]], bootDelay: 0.19, tint: "cyan" },
  { id: "cmd-c4", room: "command", quad: [[1181, 609], [1209, 614], [1209, 640], [1181, 635]], bootDelay: 0.24, tint: "cyan" },
  { id: "cmd-c5", room: "command", quad: [[1219, 618], [1247, 628], [1247, 657], [1219, 646]], bootDelay: 0.28, tint: "cyan" },
  { id: "cmd-side-r1", room: "command", quad: [[1400, 652], [1416, 646], [1416, 668], [1400, 674]], bootDelay: 0.31, tint: "cyan" },
  { id: "cmd-side-r2", room: "command", quad: [[1400, 679], [1416, 673], [1416, 694], [1400, 699]], bootDelay: 0.34, tint: "cyan" },

  // Server (Punk Records)
  { id: "srv-mon-1", room: "server", quad: [[1071, 964], [1095, 964], [1095, 980], [1071, 980]], bootDelay: 0.12, tint: "mint" },
  { id: "srv-mon-2", room: "server", quad: [[1183, 964], [1207, 964], [1207, 980], [1183, 980]], bootDelay: 0.18, tint: "mint" },
  { id: "srv-mon-3", room: "server", quad: [[1298, 964], [1322, 964], [1322, 980], [1298, 980]], bootDelay: 0.24, tint: "mint" },

  // Lounge & Pantry
  { id: "lng-screen", room: "lounge", quad: [[70, 882], [85, 882], [85, 892], [70, 892]], bootDelay: 0.25, tint: "mint" },
  { id: "pnt-vending", room: "pantry", quad: [[797, 862], [817, 862], [817, 889], [797, 889]], bootDelay: 0.28, tint: "cyan" },
  { id: "pnt-cooler", room: "pantry", quad: [[838, 887], [848, 887], [848, 897], [838, 897]], bootDelay: 0.32, tint: "cyan" },
];

/** All physical desk, standing floor, and wall/ceiling fixture lamps casting directional light rays in Night Mode. */
export const NIGHT_LAMP_RAYS: LampRaySource[] = [
  // Approval desk lamp (angled onto desk blotter & open book)
  {
    id: "app-desk-lamp",
    kind: "desk",
    apexX: 1193,
    apexY: 141,
    shadeW: 16,
    targetX: 1222,
    targetY: 178,
    beamW: 52,
    hue: "warm",
  },
  // Workspace left & right desk lamps (angled onto desk pads to left of CRT monitors)
  {
    id: "ws-desk-lamp-1",
    kind: "desk",
    apexX: 193,
    apexY: 567,
    shadeW: 14,
    targetX: 207,
    targetY: 604,
    beamW: 42,
    hue: "warm",
  },
  {
    id: "ws-desk-lamp-2",
    kind: "desk",
    apexX: 379,
    apexY: 567,
    shadeW: 14,
    targetX: 393,
    targetY: 604,
    beamW: 42,
    hue: "warm",
  },
  // Lounge 3 warm standing floor lamps (terminating cleanly at floor pedestal height)
  {
    id: "lng-floor-lamp-1",
    kind: "floor",
    apexX: 55,
    apexY: 879,
    shadeW: 24,
    targetX: 55,
    targetY: 924,
    beamW: 58,
    hue: "warm",
  },
  {
    id: "lng-floor-lamp-2",
    kind: "floor",
    apexX: 157,
    apexY: 879,
    shadeW: 24,
    targetX: 157,
    targetY: 924,
    beamW: 58,
    hue: "warm",
  },
  {
    id: "lng-floor-lamp-3",
    kind: "floor",
    apexX: 341,
    apexY: 879,
    shadeW: 24,
    targetX: 341,
    targetY: 924,
    beamW: 58,
    hue: "warm",
  },
  // Ceiling fluorescent fixture bars (exact pixel centers & widths from office_full_map.png)
  {
    id: "mtg-tube-l",
    kind: "tube",
    apexX: 578,
    apexY: 52.5,
    shadeW: 49,
    targetX: 578,
    targetY: 94,
    beamW: 66,
    hue: "cool",
  },
  {
    id: "mtg-tube-r",
    kind: "tube",
    apexX: 905,
    apexY: 52.5,
    shadeW: 51,
    targetX: 905,
    targetY: 94,
    beamW: 68,
    hue: "cool",
  },
  {
    id: "app-transom",
    kind: "tube",
    apexX: 1216,
    apexY: 48,
    shadeW: 83,
    targetX: 1216,
    targetY: 95,
    beamW: 98,
    hue: "cool",
  },
  {
    id: "ws-tube-l",
    kind: "tube",
    apexX: 240.5,
    apexY: 461,
    shadeW: 62,
    targetX: 240.5,
    targetY: 502,
    beamW: 78,
    hue: "cool",
  },
  {
    id: "ws-tube-r",
    kind: "tube",
    apexX: 403.5,
    apexY: 461,
    shadeW: 58,
    targetX: 403.5,
    targetY: 502,
    beamW: 74,
    hue: "cool",
  },
];

/** Both holographic projection globes in Shaka Dome. */
export const HOLOGRAM_GLOBES: HologramGlobe[] = [
  { id: "cmd-globe-left", cx: 1009, cy: 667, r: 22, pedestalX: 1009, pedestalY: 704, tiltDeg: -6 },
  { id: "cmd-globe-right", cx: 1308, cy: 666, r: 23, pedestalX: 1308, pedestalY: 703, tiltDeg: 5 },
];

// CRT power-on timeline (FlagTrace style)
const POWER = { delay: 0.06, lineEnd: 0.36, expandEnd: 0.86, flashEnd: 0.98, settleEnd: 1.65 };

const hash = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
};

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function screenBrightness(t: number, soft: boolean) {
  const p = POWER;
  let v: number;
  if (t < p.delay) v = 0;
  else if (t < p.lineEnd) v = 0.28 * easeOut((t - p.delay) / (p.lineEnd - p.delay));
  else if (t < p.expandEnd) v = 0.28 + 0.54 * easeInOut((t - p.lineEnd) / (p.expandEnd - p.lineEnd));
  else if (t < p.flashEnd) v = 1;
  else if (t < p.settleEnd) v = 1 - 0.9 * easeOut((t - p.flashEnd) / (p.settleEnd - p.flashEnd));
  else v = 0.1;
  return soft ? Math.min(v, 0.45) : v;
}

/** Bilinear interpolation inside a 4-corner perspective quad [TL, TR, BR, BL]. */
function quadPt(q: Quad, u: number, v: number): [number, number] {
  const topX = q[0][0] + (q[1][0] - q[0][0]) * u;
  const topY = q[0][1] + (q[1][1] - q[0][1]) * u;
  const botX = q[3][0] + (q[2][0] - q[3][0]) * u;
  const botY = q[3][1] + (q[2][1] - q[3][1]) * u;
  return [topX + (botX - topX) * v, topY + (botY - topY) * v];
}

function traceQuadSubRect(ctx: CanvasRenderingContext2D, q: Quad, u0: number, v0: number, u1: number, v1: number) {
  const p0 = quadPt(q, u0, v0);
  const p1 = quadPt(q, u1, v0);
  const p2 = quadPt(q, u1, v1);
  const p3 = quadPt(q, u0, v1);
  ctx.beginPath();
  ctx.moveTo(p0[0], p0[1]);
  ctx.lineTo(p1[0], p1[1]);
  ctx.lineTo(p2[0], p2[1]);
  ctx.lineTo(p3[0], p3[1]);
  ctx.closePath();
}

function drawVolumetricLampRay(
  ctx: CanvasRenderingContext2D,
  lamp: LampRaySource,
  idx: number,
  time: number,
  soft: boolean
) {
  const { apexX: ax, apexY: ay, shadeW: sw, targetX: tx, targetY: ty, beamW: bw } = lamp;
  const isWarm = lamp.hue !== "cool";
  const flicker = soft ? 1 : 0.95 + 0.05 * Math.sin(time * 2.1 + idx * 1.7);

  ctx.save();
  ctx.globalCompositeOperation = "lighter";

  if (lamp.kind === "tube") {
    // Gentle cool downward tube curtain + horizontal capsule bar highlight (no circular ceiling spot)
    const barGrad = ctx.createLinearGradient(ax, ay, tx, ty);
    barGrad.addColorStop(0, `rgba(186, 230, 253, ${(0.16 * flicker).toFixed(3)})`);
    barGrad.addColorStop(0.4, `rgba(103, 232, 249, ${(0.05 * flicker).toFixed(3)})`);
    barGrad.addColorStop(1, "rgba(103, 232, 249, 0)");
    ctx.fillStyle = barGrad;
    ctx.beginPath();
    ctx.moveTo(ax - sw / 2, ay);
    ctx.lineTo(ax + sw / 2, ay);
    ctx.lineTo(tx + bw / 2, ty);
    ctx.lineTo(tx - bw / 2, ty);
    ctx.closePath();
    ctx.fill();

    ctx.save();
    ctx.translate(ax, ay);
    ctx.scale(1, 0.22);
    const tubeGlow = ctx.createRadialGradient(0, 0, 2, 0, 0, sw * 0.62);
    tubeGlow.addColorStop(0, `rgba(224, 247, 255, ${(0.28 * flicker).toFixed(3)})`);
    tubeGlow.addColorStop(0.65, `rgba(125, 211, 252, ${(0.08 * flicker).toFixed(3)})`);
    tubeGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = tubeGlow;
    ctx.beginPath();
    ctx.arc(0, 0, sw * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.restore();
    return;
  }

  // 1. Tight warm lampshade & bulb glow
  const shadeCy = lamp.kind === "floor" ? ay - 10 : ay;
  const bulbRx = lamp.kind === "floor" ? 16 : 14;
  const bulbRy = lamp.kind === "floor" ? 14 : 11;
  ctx.save();
  ctx.translate(ax, shadeCy);
  ctx.scale(1, bulbRy / bulbRx);
  const bulbGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, bulbRx);
  bulbGrad.addColorStop(0, `rgba(255, 248, 212, ${(0.48 * flicker).toFixed(3)})`);
  bulbGrad.addColorStop(0.55, `rgba(251, 191, 36, ${(0.16 * flicker).toFixed(3)})`);
  bulbGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = bulbGrad;
  ctx.beginPath();
  ctx.arc(0, 0, bulbRx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Feathered layered light ray cone (outer wide -> mid -> bright inner core)
  const layers = [
    { topScale: 1.35, botScale: 1.3, alphaTop: 0.12, alphaMid: 0.04 },
    { topScale: 0.98, botScale: 0.9, alphaTop: 0.21, alphaMid: 0.08 },
    { topScale: 0.6, botScale: 0.46, alphaTop: 0.24, alphaMid: 0.09 },
  ];

  for (const layer of layers) {
    const hwTop = (sw * layer.topScale) / 2;
    const hwBot = (bw * layer.botScale) / 2;
    const rayGrad = ctx.createLinearGradient(ax, ay, tx, ty);
    rayGrad.addColorStop(
      0,
      isWarm
        ? `rgba(254, 240, 138, ${(layer.alphaTop * flicker).toFixed(3)})`
        : `rgba(186, 230, 253, ${(layer.alphaTop * flicker).toFixed(3)})`
    );
    rayGrad.addColorStop(
      0.55,
      isWarm
        ? `rgba(251, 191, 36, ${(layer.alphaMid * flicker).toFixed(3)})`
        : `rgba(56, 189, 248, ${(layer.alphaMid * flicker).toFixed(3)})`
    );
    rayGrad.addColorStop(1, "rgba(245, 158, 11, 0)");

    ctx.fillStyle = rayGrad;
    ctx.beginPath();
    ctx.moveTo(ax - hwTop, ay);
    ctx.lineTo(ax + hwTop, ay);
    ctx.lineTo(tx + hwBot, ty);
    ctx.lineTo(tx - hwBot, ty);
    ctx.closePath();
    ctx.fill();
  }

  // 3. Soft elliptical desk/floor pool where the cone lands
  const poolRx = bw * 0.48;
  const poolRy = bw * 0.2;
  ctx.translate(tx, ty - poolRy * 0.35);
  ctx.scale(1, poolRy / Math.max(1, poolRx));
  const poolGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, poolRx);
  poolGrad.addColorStop(0, `rgba(253, 224, 130, ${(0.22 * flicker).toFixed(3)})`);
  poolGrad.addColorStop(0.6, `rgba(245, 158, 11, ${(0.08 * flicker).toFixed(3)})`);
  poolGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = poolGrad;
  ctx.beginPath();
  ctx.arc(0, 0, poolRx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPerspectiveCrtScreen(
  ctx: CanvasRenderingContext2D,
  scr: ScreenZone,
  idx: number,
  isRoomActive: boolean,
  t: number,
  time: number,
  soft: boolean
) {
  const q = scr.quad;
  const center = quadPt(q, 0.5, 0.5);
  const topLeft = q[0];
  const botRight = q[2];
  const approxW = Math.max(4, Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]));
  const approxH = Math.max(4, Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]));
  const isMint = scr.tint === "mint";

  // Subtle status LED on framed CRT monitors & primary displays (exclude small desk/wall panels)
  if (approxW >= 22 && approxH >= 15) {
    const ledPt = quadPt(q, 0.92, 1.07);
    const ledOn = t > POWER.delay;
    ctx.fillStyle = !ledOn ? "#1e293b" : isRoomActive ? "#37ff7c" : "#38bdf8";
    ctx.fillRect(Math.round(ledPt[0]) - 1, Math.round(ledPt[1]), 2, 2);
  }

  const b = screenBrightness(t, soft);

  // CRT Opening / Boot beam animation (warped natively inside the 4-corner perspective quad, ZERO borders!)
  if (t < POWER.settleEnd) {
    // Tight ambient phosphor light spill around screen glass during boot flash
    if (b > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const spillR = Math.max(approxW, approxH) * 0.65;
      const rg = ctx.createRadialGradient(center[0], center[1], Math.min(approxW, approxH) * 0.15, center[0], center[1], spillR);
      rg.addColorStop(
        0,
        isMint ? `rgba(120, 255, 222, ${(0.2 * b).toFixed(3)})` : `rgba(88, 228, 255, ${(0.2 * b).toFixed(3)})`
      );
      rg.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = rg;
      ctx.fillRect(center[0] - spillR, center[1] - spillR, spillR * 2, spillR * 2);
      ctx.restore();
    }

    ctx.save();
    traceQuadSubRect(ctx, q, 0, 0, 1, 1);
    ctx.clip();

    if (t < POWER.delay) {
      ctx.fillStyle = "rgba(3, 10, 16, 0.55)";
      ctx.fillRect(
        Math.min(topLeft[0], q[3][0]) - 2,
        Math.min(topLeft[1], q[1][1]) - 2,
        Math.abs(botRight[0] - topLeft[0]) + approxW,
        Math.abs(botRight[1] - topLeft[1]) + approxH
      );
    } else if (t < POWER.lineEnd) {
      // 1) Horizontal beam grows outward from perspective center
      const k = easeOut((t - POWER.delay) / (POWER.lineEnd - POWER.delay));
      const u0 = 0.5 - 0.5 * k;
      const u1 = 0.5 + 0.5 * k;
      const vHalf = Math.max(0.06, 1.5 / approxH);
      ctx.fillStyle = "rgba(3, 10, 16, 0.45)";
      traceQuadSubRect(ctx, q, 0, 0, 1, 1);
      ctx.fill();

      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = soft ? "rgba(180, 240, 232, 0.85)" : "rgba(235, 255, 252, 0.96)";
      traceQuadSubRect(ctx, q, u0, 0.5 - vHalf, u1, 0.5 + vHalf);
      ctx.fill();
    } else if (t < POWER.flashEnd) {
      // 2) Line expands vertically along the perspective axes of the quad
      const k = t < POWER.expandEnd ? easeInOut((t - POWER.lineEnd) / (POWER.expandEnd - POWER.lineEnd)) : 1;
      const vHalf = Math.max(0.08, 0.5 * k);
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = soft
        ? isMint
          ? "rgba(130, 245, 215, 0.48)"
          : "rgba(110, 228, 255, 0.48)"
        : isMint
          ? "rgba(175, 255, 235, 0.72)"
          : "rgba(155, 242, 255, 0.72)";
      traceQuadSubRect(ctx, q, 0, 0.5 - vHalf, 1, 0.5 + vHalf);
      ctx.fill();
    } else {
      // 3) Phosphor decays smoothly into glowing screen glass + subtle static grains
      const k = easeOut((t - POWER.flashEnd) / (POWER.settleEnd - POWER.flashEnd));
      const a = 1 - k;
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = isMint
        ? `rgba(140, 255, 224, ${(a * (soft ? 0.25 : 0.55)).toFixed(3)})`
        : `rgba(110, 232, 255, ${(a * (soft ? 0.25 : 0.55)).toFixed(3)})`;
      traceQuadSubRect(ctx, q, 0, 0, 1, 1);
      ctx.fill();

      if (!soft && approxW >= 12) {
        const count = Math.min(36, Math.floor((approxW * approxH * a) / 80));
        for (let i = 0; i < count; i++) {
          const su = hash(i + idx * 13, Math.floor(time * 50));
          const sv = hash(Math.floor(time * 50), i + idx * 7);
          const pt = quadPt(q, su, sv);
          ctx.fillStyle = `rgba(12, 48, 44, ${(0.42 * a).toFixed(2)})`;
          ctx.fillRect(Math.round(pt[0]), Math.round(pt[1]), 2, 2);
        }
      }
    }

    // Gentle perspective scanlines inside the clip
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = `rgba(0, 18, 22, ${(0.16 * Math.max(0.4, b)).toFixed(3)})`;
    const scanSteps = Math.max(2, Math.floor(approxH / 3));
    for (let s = 0; s < scanSteps; s++) {
      const sv = s / scanSteps;
      traceQuadSubRect(ctx, q, 0, sv, 1, Math.min(1, sv + 0.35 / scanSteps));
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  // Steady glowing screen state — 100% BORDERLESS aspect-matched elliptical screen emission + scanlines
  ctx.save();
  ctx.globalCompositeOperation = "lighter";

  // 1. Aspect-matched elliptical screen light spill onto nearby bezel/desk (zero clipped edges)
  const spillRx = Math.max(8, approxW * 0.72);
  const spillRy = Math.max(8, approxH * 0.78);
  const activeBoost = isRoomActive ? 1.2 : 0.88;
  const pulse = soft ? 1 : 0.92 + 0.08 * Math.sin(time * 2.6 + idx * 1.1);
  const spillAlpha = 0.13 * activeBoost * pulse;

  ctx.save();
  ctx.translate(center[0], center[1]);
  ctx.scale(1, spillRy / spillRx);
  const rg = ctx.createRadialGradient(0, 0, 1, 0, 0, spillRx);
  rg.addColorStop(
    0,
    isMint ? `rgba(85, 248, 208, ${spillAlpha.toFixed(3)})` : `rgba(64, 218, 255, ${spillAlpha.toFixed(3)})`
  );
  rg.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = rg;
  ctx.beginPath();
  ctx.arc(0, 0, spillRx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Soft aspect-matched interior emission clipped to exact glass quad (fades evenly to every corner)
  traceQuadSubRect(ctx, q, 0, 0, 1, 1);
  ctx.clip();

  const innerRx = Math.max(4, approxW * 0.65);
  const innerRy = Math.max(4, approxH * 0.65);
  const innerA = (isRoomActive ? 0.19 : 0.13) * (soft ? 1 : 0.93 + 0.07 * Math.sin(time * 6.5 + idx * 1.4));
  ctx.save();
  ctx.translate(center[0], center[1]);
  ctx.scale(1, innerRy / innerRx);
  const ig = ctx.createRadialGradient(0, 0, 0, 0, 0, innerRx);
  ig.addColorStop(
    0,
    isMint ? `rgba(145, 255, 226, ${innerA.toFixed(3)})` : `rgba(115, 236, 255, ${innerA.toFixed(3)})`
  );
  ig.addColorStop(
    0.72,
    isMint ? `rgba(95, 245, 210, ${(innerA * 0.52).toFixed(3)})` : `rgba(75, 215, 255, ${(innerA * 0.52).toFixed(3)})`
  );
  ig.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = ig;
  ctx.beginPath();
  ctx.arc(0, 0, innerRx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 3. Animated subtle telemetry scan-sweep on large/active screens
  if (!soft && approxH >= 16) {
    const scanPos = ((time * (isRoomActive ? 0.45 : 0.25) + idx * 0.21) % 1.4) - 0.2;
    if (scanPos >= 0 && scanPos <= 1) {
      ctx.fillStyle = isMint ? "rgba(180, 255, 238, 0.09)" : "rgba(160, 245, 255, 0.09)";
      traceQuadSubRect(ctx, q, 0, Math.max(0, scanPos - 0.06), 1, Math.min(1, scanPos + 0.06));
      ctx.fill();
    }
  }

  // 4. Delicate perspective scanlines (no stroke / no borders)
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "rgba(0, 8, 14, 0.11)";
  const scanSteps = Math.max(2, Math.floor(approxH / 3));
  for (let s = 0; s < scanSteps; s++) {
    const sv = s / scanSteps;
    traceQuadSubRect(ctx, q, 0, sv, 1, Math.min(1, sv + 0.3 / scanSteps));
    ctx.fill();
  }

  ctx.restore();
}

function drawHologramGlobe(
  ctx: CanvasRenderingContext2D,
  globe: HologramGlobe,
  idx: number,
  time: number,
  soft: boolean
) {
  const { cx, cy, r, pedestalX: px, pedestalY: py, tiltDeg } = globe;
  const pulse = soft ? 1 : 0.88 + 0.12 * Math.sin(time * 2.5 + idx * 1.4);

  ctx.save();
  ctx.globalCompositeOperation = "lighter";

  // 1. Pedestal holographic projector core glow (elliptical emitter disc)
  ctx.save();
  ctx.translate(px, py);
  ctx.scale(1, 0.42);
  const baseGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 1.35);
  baseGrad.addColorStop(0, `rgba(185, 252, 255, ${(0.48 * pulse).toFixed(3)})`);
  baseGrad.addColorStop(0.5, `rgba(56, 220, 255, ${(0.22 * pulse).toFixed(3)})`);
  baseGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = baseGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Upward volumetric holographic projection cone from pedestal into floating globe
  const beamGrad = ctx.createLinearGradient(px, py, cx, cy - r * 0.4);
  beamGrad.addColorStop(0, `rgba(103, 232, 249, ${(0.26 * pulse).toFixed(3)})`);
  beamGrad.addColorStop(0.65, `rgba(56, 189, 248, ${(0.1 * pulse).toFixed(3)})`);
  beamGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = beamGrad;
  ctx.beginPath();
  ctx.moveTo(px - 14, py);
  ctx.lineTo(px + 14, py);
  ctx.lineTo(cx + r * 0.98, cy - 2);
  ctx.lineTo(cx - r * 0.98, cy - 2);
  ctx.closePath();
  ctx.fill();

  // 3. Spherical hologram bloom
  const sphereGrad = ctx.createRadialGradient(cx, cy, r * 0.15, cx, cy, r * 1.55);
  sphereGrad.addColorStop(0, `rgba(165, 248, 255, ${(0.26 * pulse).toFixed(3)})`);
  sphereGrad.addColorStop(0.55, `rgba(34, 211, 238, ${(0.16 * pulse).toFixed(3)})`);
  sphereGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = sphereGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.55, 0, Math.PI * 2);
  ctx.fill();

  // 4. Inside globe sphere: animated hologram scan wave & orbital latitude pulse
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  if (!soft) {
    // Sweeping horizontal holographic scan band
    const sweepY = cy + Math.sin(time * 1.6 + idx * 1.8) * (r * 0.82);
    const waveGrad = ctx.createLinearGradient(0, sweepY - 6, 0, sweepY + 6);
    waveGrad.addColorStop(0, "rgba(103, 232, 249, 0)");
    waveGrad.addColorStop(0.5, "rgba(210, 254, 255, 0.34)");
    waveGrad.addColorStop(1, "rgba(103, 232, 249, 0)");
    ctx.fillStyle = waveGrad;
    ctx.fillRect(cx - r, sweepY - 6, r * 2, 12);

    // Rotating meridian energy pulse arc
    const meridAngle = time * 1.3 + idx * 1.5;
    const rx = Math.max(2, Math.abs(Math.cos(meridAngle)) * r);
    ctx.strokeStyle = `rgba(186, 250, 255, ${(0.28 * pulse).toFixed(3)})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, r, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Subtle holographic scanlines across the sphere
  ctx.fillStyle = "rgba(0, 24, 36, 0.14)";
  for (let sy = cy - r; sy < cy + r; sy += 3) {
    ctx.fillRect(cx - r, sy, r * 2, 1);
  }
  ctx.restore();

  // 5. Animated orbiting ring shimmer & traveling energy dot around the globe
  if (!soft) {
    const rad = (tiltDeg * Math.PI) / 180;
    const orbitRx = r * 1.38;
    const orbitRy = r * 0.34;
    const theta = time * 1.9 + idx * 2.2;
    const lx = Math.cos(theta) * orbitRx;
    const ly = Math.sin(theta) * orbitRy;
    const sx = cx + lx * Math.cos(rad) - ly * Math.sin(rad);
    const sy = cy + lx * Math.sin(rad) + ly * Math.cos(rad);
    const dotGrad = ctx.createRadialGradient(sx, sy, 0.5, sx, sy, 7);
    dotGrad.addColorStop(0, "rgba(230, 255, 255, 0.85)");
    dotGrad.addColorStop(1, "rgba(56, 220, 255, 0)");
    ctx.fillStyle = dotGrad;
    ctx.beginPath();
    ctx.arc(sx, sy, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function NightModeEffectsLayer(props: {
  activeRooms: Record<string, boolean>;
  reducedMotion: boolean;
  dataTestId?: string;
}) {
  const { activeRooms, reducedMotion, dataTestId = "night-desk-lamps" } = props;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bootStartSecRef = useRef<Record<string, number>>({});
  const prevActiveRoomsRef = useRef<Record<string, boolean>>({});
  const mountSecRef = useRef<number>(performance.now() / 1000);
  const reducedRef = useRef(reducedMotion);
  const activeRoomsRef = useRef(activeRooms);
  reducedRef.current = reducedMotion;
  activeRoomsRef.current = activeRooms;

  // Boot ALL screens in a synchronized wave on Night Mode entry, and re-trigger CRT boot when a room activates
  useEffect(() => {
    const nowSec = performance.now() / 1000;
    const bootMap = bootStartSecRef.current;
    const prevRooms = prevActiveRoomsRef.current;
    const isInitial = Object.keys(bootMap).length === 0;

    for (const scr of NIGHT_SCREENS) {
      if (isInitial) {
        bootMap[scr.id] = nowSec + (scr.bootDelay ?? 0);
      } else if (activeRooms[scr.room] && !prevRooms[scr.room]) {
        bootMap[scr.id] = nowSec + (scr.bootDelay ?? 0) * 0.35;
      }
    }
    prevActiveRoomsRef.current = { ...activeRooms };
  }, [activeRooms]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let lastDraw = 0;

    const renderFrame = (nowMs: number) => {
      raf = requestAnimationFrame(renderFrame);
      if (nowMs - lastDraw < 33) return; // ~30 fps
      lastDraw = nowMs;

      const nowSec = nowMs / 1000;
      const time = nowSec - mountSecRef.current;
      const soft = reducedRef.current;
      const rooms = activeRoomsRef.current;
      const bootMap = bootStartSecRef.current;

      ctx.clearRect(0, 0, MAP_W, MAP_H);
      ctx.imageSmoothingEnabled = false;

      // 1. Directional volumetric rays from every physical lamp & fixture present
      for (let i = 0; i < NIGHT_LAMP_RAYS.length; i += 1) {
        drawVolumetricLampRay(ctx, NIGHT_LAMP_RAYS[i]!, i, time, soft);
      }

      // 2. Hologram globes in Shaka Dome
      for (let i = 0; i < HOLOGRAM_GLOBES.length; i += 1) {
        drawHologramGlobe(ctx, HOLOGRAM_GLOBES[i]!, i, time, soft);
      }

      // 3. All 59 CRT/HUD screens (borderless perspective quad boot & steady glow)
      for (let i = 0; i < NIGHT_SCREENS.length; i += 1) {
        const scr = NIGHT_SCREENS[i]!;
        const startSec = bootMap[scr.id] ?? mountSecRef.current;
        const t = nowSec - startSec;
        drawPerspectiveCrtScreen(ctx, scr, i, Boolean(rooms[scr.room]), t, time, soft);
      }
    };

    raf = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      width={MAP_W}
      height={MAP_H}
      data-testid={dataTestId}
      aria-hidden="true"
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        imageRendering: "pixelated",
      }}
    />
  );
}
