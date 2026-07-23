import { Composer } from "grammy";
import type { Ctx } from "../bot.js";
import { inlineButton, inlineKeyboard } from "../toolkit/index.js";

const composer = new Composer<Ctx>();

export const HELP =
  "TheraDraft helps you draft client-facing messages — you always send them yourself.\n\n" +
  "From /start you can:\n" +
  "• New draft — purpose, tone, and three options to edit or save\n" +
  "• Use template — eight starters plus your own\n" +
  "• Clients & drafts — profiles and saved messages\n" +
  "• Settings — AI footer and data export\n\n" +
  "Clinical diagnoses, crisis scripts, and auto-messaging clients are blocked. " +
  "Your data stays private to this chat.";

const backToMenu = inlineKeyboard([[inlineButton("Back to menu", "menu:main")]]);

composer.command("help", async (ctx) => {
  await ctx.reply(HELP);
});

composer.callbackQuery("menu:help", async (ctx) => {
  await ctx.answerCallbackQuery();
  await ctx.editMessageText(HELP, { reply_markup: backToMenu });
});

export default composer;
