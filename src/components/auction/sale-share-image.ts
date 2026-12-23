/**
 * One sale as a square picture to send (PNG), in the app's design: the
 * wash, the tournament, a white card with SOLD stamped in the buying
 * team's colour, the player, the team and the price, and the link to the
 * auction board with its QR code. What it says is `sale-share-layout.ts`.
 */
import {
  COLORS,
  FONT,
  createCanvas,
  generateQRImage,
  paintBrandMark,
  paintCard,
  paintWash,
  roundRect,
  slugify,
} from "~/lib/canvas";
import { wrapName, type SaleImageModel } from "./sale-share-layout";
import { fitText, wrapLink } from "./squads-share-layout";

const C = COLORS;
const SANS = FONT.sans;
const FIG = FONT.fig;
/** Drawn at 540 a side, sent at twice that. */
const SIDE = 540;
const SCALE = 2;
const PAD = 32;

function fit(ctx: CanvasRenderingContext2D, text: string, max: number) {
  return fitText(text, max, (t) => ctx.measureText(t).width);
}

function drawHeader(ctx: CanvasRenderingContext2D, model: SaleImageModel) {
  paintBrandMark(ctx, PAD, 30, 28);
  ctx.fillStyle = C.text;
  ctx.font = `700 19px ${SANS}`;
  ctx.fillText("OpenScorer", PAD + 38, 34);

  const label = "Auction";
  ctx.font = `500 14px ${SANS}`;
  const pill = ctx.measureText(label).width + 32;
  ctx.fillStyle = C.card;
  roundRect(ctx, SIDE - PAD - pill, 30, pill, 28, 14);
  ctx.fill();
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = C.dim;
  ctx.textAlign = "right";
  ctx.fillText(label, SIDE - PAD - 16, 37);
  ctx.textAlign = "left";

  ctx.fillStyle = C.dim;
  ctx.font = `600 18px ${SANS}`;
  ctx.fillText(fit(ctx, model.tournament, SIDE - PAD * 2), PAD, 78);
}

function drawSale(ctx: CanvasRenderingContext2D, model: SaleImageModel) {
  const x = PAD;
  const y = 112;
  const w = SIDE - PAD * 2;
  const h = 300;
  const inner = w - 48;
  paintCard(ctx, x, y, w, h, 24);

  // SOLD, stamped in the buying team's colour.
  ctx.font = `800 22px ${SANS}`;
  const word = "SOLD";
  const stampW = ctx.measureText(word).width + 36;
  ctx.fillStyle = model.colour;
  roundRect(ctx, x + 24, y + 24, stampW, 38, 10);
  ctx.fill();
  ctx.fillStyle = model.ink;
  ctx.fillText(word, x + 42, y + 32);

  // The player, in at most two lines.
  ctx.fillStyle = C.text;
  ctx.font = `700 38px ${SANS}`;
  const lines = wrapName(model.player, inner, (t) => ctx.measureText(t).width);
  let lineY = y + 80;
  for (const line of lines) {
    ctx.fillText(line, x + 24, lineY);
    lineY += 44;
  }
  if (model.detail) {
    ctx.fillStyle = C.dim;
    ctx.font = `500 16px ${SANS}`;
    ctx.fillText(fit(ctx, model.detail, inner), x + 24, lineY + 2);
  }

  // The team and the price, along the foot of the card.
  const foot = y + h - 78;
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 24, foot);
  ctx.lineTo(x + w - 24, foot);
  ctx.stroke();

  ctx.textAlign = "right";
  ctx.fillStyle = C.primary;
  ctx.font = `700 34px ${FIG}`;
  const priceW = ctx.measureText(model.price).width;
  ctx.fillText(model.price, x + w - 24, foot + 20);
  ctx.textAlign = "left";

  const r = 20;
  const cx = x + 24 + r;
  const cy = foot + 38;
  ctx.fillStyle = model.colour;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = model.ink;
  ctx.font = `700 13px ${SANS}`;
  ctx.textAlign = "center";
  ctx.fillText(model.code.slice(0, 3).toUpperCase(), cx, cy - 8);
  ctx.textAlign = "left";

  const nameMax = inner - r * 2 - 12 - priceW - 16;
  ctx.fillStyle = C.dim;
  ctx.font = `500 13px ${SANS}`;
  ctx.fillText("to", cx + r + 12, foot + 20);
  ctx.fillStyle = C.text;
  ctx.font = `600 19px ${SANS}`;
  ctx.fillText(fit(ctx, model.team, nameMax), cx + r + 12, foot + 37);
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  url: string,
  qrImage: HTMLImageElement | null,
) {
  const top = 436;
  const box = 80;
  const textMax = SIDE - PAD * 2 - (qrImage ? box + 20 : 0);
  ctx.fillStyle = C.text;
  ctx.font = `600 15px ${SANS}`;
  ctx.fillText(fit(ctx, "Follow the auction", textMax), PAD, top + 12);
  ctx.fillStyle = C.primary;
  ctx.font = `600 13px ${SANS}`;
  let y = top + 36;
  for (const line of wrapLink(url, textMax, (t) => ctx.measureText(t).width)) {
    ctx.fillText(line, PAD, y);
    y += 18;
  }
  if (qrImage) {
    const qx = SIDE - PAD - box;
    paintCard(ctx, qx, top, box, box, 12);
    ctx.drawImage(qrImage, qx + 6, top + 6, box - 12, box - 12);
  }
}

/** Draws the sale at 540 a side: the caller scales the context. */
export function drawSale540(
  ctx: CanvasRenderingContext2D,
  model: SaleImageModel,
  url: string,
  qrImage: HTMLImageElement | null,
) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, SIDE, SIDE);
  paintWash(ctx, SIDE, SIDE);
  ctx.textBaseline = "top";
  drawHeader(ctx, model);
  drawSale(ctx, model);
  drawFooter(ctx, url, qrImage);
}

/** The sale's picture as a PNG file, named after the player. */
export async function saleImageFile(
  model: SaleImageModel,
  url: string,
): Promise<File> {
  const { canvas, ctx } = createCanvas(SIDE * SCALE, SIDE * SCALE);
  await Promise.all(
    ["700 20px Urbanist", "700 20px Outfit"].map((f) =>
      document.fonts?.load(f).catch(() => undefined),
    ),
  );
  const qrImage = await generateQRImage(url, 160);
  ctx.scale(SCALE, SCALE);
  drawSale540(ctx, model, url, qrImage);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) throw new Error("Could not draw the sale's picture");
  return new File([blob], `${slugify(model.player) || "player"}-sold.png`, {
    type: "image/png",
  });
}
