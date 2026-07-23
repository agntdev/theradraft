import { Composer } from "grammy";
import type { Ctx } from "../bot.js";
import {
  inlineButton,
  inlineKeyboard,
  registerMainMenuItem,
} from "../toolkit/index.js";
import { deleteDraft, getDraft, listDrafts } from "../lib/store.js";
import { clearFlowFields } from "../lib/session.js";

registerMainMenuItem({ label: "Saved drafts", data: "drafts:list", order: 40 });

const composer = new Composer<Ctx>();

function backMenuRow() {
  return [inlineButton("Back to menu", "menu:main")];
}

function previewLine(content: string, max = 48): string {
  const one = content.replace(/\s+/g, " ").trim();
  return one.length <= max ? one : one.slice(0, max - 1) + "…";
}

async function listKeyboard(userId: number) {
  const drafts = await listDrafts(userId);
  const rows = drafts.slice(0, 20).map((d) => {
    const who = d.clientName ? `${d.clientName}: ` : "";
    const label = (who + previewLine(d.content, 36)).slice(0, 40);
    return [inlineButton(label, `drafts:view:${d.id}`)];
  });
  rows.push([inlineButton("New draft", "draft:new")]);
  rows.push(backMenuRow());
  return { drafts, keyboard: inlineKeyboard(rows) };
}

composer.callbackQuery("drafts:list", async (ctx) => {
  await ctx.answerCallbackQuery();
  clearFlowFields(ctx.session);
  const { drafts, keyboard } = await listKeyboard(ctx.from!.id);
  const text =
    drafts.length === 0
      ? "No saved drafts yet — tap New draft to create one."
      : `Saved drafts (${drafts.length}). Tap one to copy, or delete.`;
  await ctx.editMessageText(text, { reply_markup: keyboard });
});

composer.callbackQuery(/^drafts:view:(.+)$/, async (ctx) => {
  await ctx.answerCallbackQuery();
  const id = ctx.match![1]!;
  const draft = await getDraft(ctx.from!.id, id);
  if (!draft) {
    const { keyboard } = await listKeyboard(ctx.from!.id);
    await ctx.editMessageText("That draft was removed.", { reply_markup: keyboard });
    return;
  }
  const meta = [
    draft.clientName ? `Client: ${draft.clientName}` : null,
    draft.purpose ? `Purpose: ${draft.purpose}` : null,
    `Tone: ${draft.tone} · Length: ${draft.length}`,
  ]
    .filter(Boolean)
    .join("\n");

  await ctx.editMessageText(
    `${meta}\n\n————\n${draft.content}\n————\n\nCopy this text and send it yourself.`,
    {
      reply_markup: inlineKeyboard([
        [inlineButton("Delete", `drafts:del:${id}`)],
        [inlineButton("Saved drafts", "drafts:list")],
        backMenuRow(),
      ]),
    },
  );
});

composer.callbackQuery(/^drafts:del:(.+)$/, async (ctx) => {
  await ctx.answerCallbackQuery();
  const id = ctx.match![1]!;
  await ctx.editMessageText("Delete this draft permanently?", {
    reply_markup: inlineKeyboard([
      [
        inlineButton("Delete", `drafts:delok:${id}`),
        inlineButton("Keep", `drafts:view:${id}`),
      ],
    ]),
  });
});

composer.callbackQuery(/^drafts:delok:(.+)$/, async (ctx) => {
  await ctx.answerCallbackQuery();
  const id = ctx.match![1]!;
  await deleteDraft(ctx.from!.id, id);
  const { drafts, keyboard } = await listKeyboard(ctx.from!.id);
  const text =
    drafts.length === 0
      ? "Draft deleted. No saved drafts left — tap New draft to create one."
      : "Draft deleted.";
  await ctx.editMessageText(text, { reply_markup: keyboard });
});

export default composer;
