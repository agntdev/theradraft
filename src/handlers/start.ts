import { Composer } from "grammy";
import type { Ctx } from "../bot.js";
import { mainMenuKeyboard } from "../toolkit/index.js";
import { clearFlowFields } from "../lib/session.js";

const composer = new Composer<Ctx>();

export const WELCOME =
  "TheraDraft — draft client messages you'll send yourself.\n\n" +
  "Pick an action below. Nothing is sent to clients from this bot.";

composer.command("start", async (ctx) => {
  clearFlowFields(ctx.session);
  await ctx.reply(WELCOME, { reply_markup: mainMenuKeyboard() });
});

composer.callbackQuery("menu:main", async (ctx) => {
  await ctx.answerCallbackQuery();
  clearFlowFields(ctx.session);
  await ctx.editMessageText(WELCOME, { reply_markup: mainMenuKeyboard() });
});

composer.callbackQuery("flow:cancel", async (ctx) => {
  await ctx.answerCallbackQuery();
  clearFlowFields(ctx.session);
  await ctx.editMessageText("Cancelled. Choose an action when you're ready.", {
    reply_markup: mainMenuKeyboard(),
  });
});

export default composer;
