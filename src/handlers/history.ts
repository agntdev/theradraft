import { Composer } from "grammy";
import type { Ctx } from "../bot.js";
import {
  inlineButton,
  inlineKeyboard,
  registerMainMenuItem,
} from "../toolkit/index.js";
import { listHistory } from "../lib/store.js";
import { clearFlowFields } from "../lib/session.js";
import { now } from "../lib/clock.js";

registerMainMenuItem({ label: "History", data: "history:list", order: 50 });

const composer = new Composer<Ctx>();

function backMenuRow() {
  return [inlineButton("Back to menu", "menu:main")];
}

function kindLabel(kind: string): string {
  switch (kind) {
    case "draft_generated":
      return "Generated";
    case "draft_saved":
      return "Saved";
    case "template_used":
      return "Template";
    case "safety_alert":
      return "Safety";
    case "export":
      return "Export";
    default:
      return kind;
  }
}

function relativeTime(ts: number, current: number): string {
  const sec = Math.max(0, Math.floor((current - ts) / 1000));
  if (sec < 60) return "just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 48) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  return `${days}d ago`;
}

composer.callbackQuery("history:list", async (ctx) => {
  await ctx.answerCallbackQuery();
  clearFlowFields(ctx.session);
  const rows = await listHistory(ctx.from!.id);
  if (rows.length === 0) {
    await ctx.editMessageText(
      "No history yet — generate or save a draft to see activity here.",
      {
        reply_markup: inlineKeyboard([
          [inlineButton("New draft", "draft:new")],
          backMenuRow(),
        ]),
      },
    );
    return;
  }
  const current = now();
  const lines = rows.slice(0, 15).map((h) => {
    const when = relativeTime(h.timestamp, current);
    return `• ${kindLabel(h.kind)} · ${when}\n  ${h.summary}`;
  });
  await ctx.editMessageText(
    `Recent activity\n\n${lines.join("\n\n")}`,
    {
      reply_markup: inlineKeyboard([
        [inlineButton("New draft", "draft:new")],
        backMenuRow(),
      ]),
    },
  );
});

export default composer;
