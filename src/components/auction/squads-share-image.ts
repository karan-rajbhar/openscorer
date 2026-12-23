/**
 * The auction's squads as one picture to send (PNG), in the app's design:
 * the wash, the tournament, a white card per team with each player and
 * what they cost and the team's total, and the link to the auction board
 * with its QR code. Where each piece goes is worked out in
 * `squads-share-layout.ts`; this file only draws.
 */
import { formatAmount } from "~/lib/auction/format";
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
import {
  CARD_FOOT,
  CARD_HEAD,
  FOOTER_H,
  PAD,
  fitText,
  planSquadsImage,
  wrapLink,
  type SquadCard,
  type SquadsImageModel,
  type SquadsLayout,
} from "./squads-share-layout";

const C = COLORS;
const SANS = FONT.sans;
const FIG = FONT.fig;
/** The wash stays behind the top of the picture, however tall it is. */
const WASH_H = 1100;

/** Shorten text to fit a width, with an ellipsis, in the current font. */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number) {
  return fitText(text, max, (t) => ctx.measureText(t).width);
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

function rule(ctx: CanvasRenderingContext2D, x: number, y: number, w: number) {
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.stroke();
}

/** A round soft green crest with the team's short code. */
function crest(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  code: string,
) {
  ctx.fillStyle = C.soft;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.primary;
  ctx.font = `600 ${Math.round(r * 0.62)}px ${SANS}`;
  ctx.textAlign = "center";
  ctx.fillText(code.slice(0, 3).toUpperCase(), cx, cy - r * 0.36);
  ctx.textAlign = "left";
}

function drawHeader(
  ctx: CanvasRenderingContext2D,
  model: SquadsImageModel,
  W: number,
) {
  paintBrandMark(ctx, PAD, 32, 30);
  ctx.fillStyle = C.text;
  ctx.font = `700 20px ${SANS}`;
  ctx.fillText("OpenScorer", PAD + 40, 36);

  // What the picture is, on a pill at the right.
  const label = "Auction squads";
  ctx.font = `500 14px ${SANS}`;
  const pill = ctx.measureText(label).width + 32;
  ctx.fillStyle = C.card;
  roundRect(ctx, W - PAD - pill, 33, pill, 28, 14);
  ctx.fill();
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = C.dim;
  ctx.textAlign = "right";
  ctx.fillText(label, W - PAD - 16, 40);
  ctx.textAlign = "left";

  ctx.fillStyle = C.text;
  ctx.font = `600 26px ${SANS}`;
  ctx.fillText(fit(ctx, model.name, W - PAD * 2), PAD, 74);

  const players = model.teams.reduce((n, t) => n + t.players.length, 0);
  ctx.fillStyle = C.dim;
  ctx.font = `500 15px ${SANS}`;
  ctx.fillText(
    `${plural(model.teams.length, "team", "teams")} · ${plural(players, "player", "players")}`,
    PAD,
    112,
  );
}

/** One team: its name, each player with their price, and what it spent. */
function drawCard(
  ctx: CanvasRenderingContext2D,
  model: SquadsImageModel,
  layout: SquadsLayout,
  card: SquadCard,
) {
  const team = model.teams[card.team];
  if (!team) return;
  const { x, y, w, h } = card;
  const inner = w - 40;
  paintCard(ctx, x, y, w, h, 20);

  crest(ctx, x + 36, y + 30, 16, team.short);
  ctx.textAlign = "right";
  ctx.fillStyle = C.dim;
  ctx.font = `500 13px ${SANS}`;
  const count = plural(team.players.length, "player", "players");
  const countW = ctx.measureText(count).width;
  ctx.fillText(count, x + w - 20, y + 24);
  ctx.textAlign = "left";
  ctx.fillStyle = C.text;
  ctx.font = `600 18px ${SANS}`;
  ctx.fillText(fit(ctx, team.name, inner - 42 - countW - 12), x + 62, y + 20);
  rule(ctx, x + 20, y + CARD_HEAD - 8, inner);

  const { rowH, font } = layout;
  const textY = (row: number) =>
    y + CARD_HEAD + row * rowH + Math.round((rowH - font) / 2) - 1;
  team.players.slice(0, card.shown).forEach((player, i) => {
    const price = formatAmount(player.price, model.style);
    ctx.textAlign = "right";
    ctx.fillStyle = C.text;
    ctx.font = `600 ${font}px ${FIG}`;
    const priceW = ctx.measureText(price).width;
    ctx.fillText(price, x + w - 20, textY(i));
    ctx.textAlign = "left";
    ctx.font = `500 ${font}px ${SANS}`;
    ctx.fillText(fit(ctx, player.name, inner - priceW - 14), x + 20, textY(i));
  });
  if (card.more > 0 || team.players.length === 0) {
    ctx.fillStyle = C.dim;
    ctx.font = `500 ${font}px ${SANS}`;
    ctx.fillText(
      card.more > 0 ? `+${card.more} more` : "No players yet",
      x + 20,
      textY(card.shown),
    );
  }

  const foot = y + h - CARD_FOOT;
  rule(ctx, x + 20, foot + 8, inner);
  ctx.fillStyle = C.dim;
  ctx.font = `500 14px ${SANS}`;
  ctx.fillText("Total spent", x + 20, foot + 23);
  ctx.textAlign = "right";
  ctx.fillStyle = C.primary;
  ctx.font = `600 17px ${FIG}`;
  ctx.fillText(formatAmount(team.spent, model.style), x + w - 20, foot + 21);
  ctx.textAlign = "left";
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  layout: SquadsLayout,
  url: string,
  qrImage: HTMLImageElement | null,
) {
  const { W, H } = layout;
  const top = H - FOOTER_H;
  const box = 92;
  // The lines on the left stop short of the QR code.
  const textMax = W - PAD * 2 - (qrImage ? box + 20 : 0);
  // A narrow picture (one card wide) shows the link on two lines.
  ctx.font = `600 14px ${SANS}`;
  const link = wrapLink(url, textMax, (t) => ctx.measureText(t).width);
  let y = top + (link.length > 1 ? 22 : 32);
  ctx.fillStyle = C.text;
  ctx.font = `600 15px ${SANS}`;
  ctx.fillText(fit(ctx, "Scan for the auction board", textMax), PAD, y);
  y += 26;
  ctx.fillStyle = C.primary;
  ctx.font = `600 14px ${SANS}`;
  for (const line of link) {
    ctx.fillText(line, PAD, y);
    y += 20;
  }
  ctx.fillStyle = C.dim;
  ctx.font = `400 13px ${SANS}`;
  ctx.fillText(
    fit(ctx, "Every squad, purse and unsold player", textMax),
    PAD,
    y + 4,
  );
  if (qrImage) {
    const qx = W - PAD - box;
    const qy = top + 20;
    paintCard(ctx, qx, qy, box, box, 14);
    ctx.drawImage(qrImage, qx + 6, qy + 6, box - 12, box - 12);
  }
}

/**
 * Draws the squads in the layout's own units: the caller scales the
 * context to the canvas (`layout.scale`).
 */
export function drawSquads(
  ctx: CanvasRenderingContext2D,
  model: SquadsImageModel,
  layout: SquadsLayout,
  url: string,
  qrImage: HTMLImageElement | null,
) {
  const { W, H } = layout;
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  paintWash(ctx, W, Math.min(H, WASH_H));
  ctx.textBaseline = "top";
  drawHeader(ctx, model, W);
  for (const card of layout.cards) drawCard(ctx, model, layout, card);
  drawFooter(ctx, layout, url, qrImage);
}

/**
 * The squads image of `model` as a PNG file, named after the tournament.
 * `url` is the auction board's link, written out and in the QR code.
 */
export async function auctionSquadsImageFile(
  model: SquadsImageModel,
  url: string,
): Promise<File> {
  const layout = planSquadsImage(model.teams.map((t) => t.players.length));
  const { canvas, ctx } = createCanvas(layout.width, layout.height);
  // The canvas draws in Urbanist / Outfit: make sure both are loaded.
  await Promise.all(
    ["600 20px Urbanist", "600 20px Outfit"].map((f) =>
      document.fonts?.load(f).catch(() => undefined),
    ),
  );
  const qrImage = await generateQRImage(url, 184);
  ctx.scale(layout.scale, layout.scale);
  drawSquads(ctx, model, layout, url, qrImage);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) throw new Error("Could not draw the squads image");
  return new File([blob], `${slugify(model.name) || "auction"}-squads.png`, {
    type: "image/png",
  });
}
