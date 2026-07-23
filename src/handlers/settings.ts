import { Composer } from "grammy";
import type { Ctx } from "../bot.js";
import {
  inlineButton,
  inlineKeyboard,
  registerMainMenuItem,
} from "../toolkit/index.js";
import {
  addHistory,
  exportOwnerData,
  getSettings,
  importOwnerData,
  setAiFooter,
} from "../lib/store.js";
import { clearFlowFields } from "../lib/session.js";
import { checkSafety } from "../lib/safety.js";

registerMainMenuItem({ label: "Settings", data: "settings:show", order: 60 });

const composer = new Composer<Ctx>();

function backMenuRow() {
  return [inlineButton("Back to menu", "menu:main")];
}

function cancelRow() {
  return [inlineButton("Cancel", "flow:cancel")];
}

async function settingsText(userId: number): Promise<string> {
  const s = await getSettings(userId);
  const footer = s.aiFooterEnabled ? "On" : "Off";
  return (
    "Settings\n\n" +
    `AI footer on drafts: ${footer}\n` +
    "When on, drafts end with a short note that you used TheraDraft.\n\n" +
    "Export downloads your clients, drafts, templates, and history as JSON. " +
    "Import merges a previous export into this chat."
  );
}

function settingsKeyboard(aiOn: boolean) {
  return inlineKeyboard([
    [
      inlineButton(
        aiOn ? "Disable AI footer" : "Enable AI footer",
        "settings:footer",
      ),
    ],
    [inlineButton("Export data", "settings:export")],
    [inlineButton("Import data", "settings:import")],
    backMenuRow(),
  ]);
}

composer.callbackQuery("settings:show", async (ctx) => {
  await ctx.answerCallbackQuery();
  clearFlowFields(ctx.session);
  const s = await getSettings(ctx.from!.id);
  await ctx.editMessageText(await settingsText(ctx.from!.id), {
    reply_markup: settingsKeyboard(s.aiFooterEnabled),
  });
});

composer.callbackQuery("settings:footer", async (ctx) => {
  await ctx.answerCallbackQuery();
  const s = await getSettings(ctx.from!.id);
  const next = await setAiFooter(ctx.from!.id, !s.aiFooterEnabled);
  const msg = next.aiFooterEnabled
    ? "AI footer enabled. New drafts will include a short transparency note."
    : "AI footer disabled. New drafts will not include the TheraDraft note.";
  await ctx.editMessageText(`${msg}\n\n${await settingsText(ctx.from!.id)}`, {
    reply_markup: settingsKeyboard(next.aiFooterEnabled),
  });
});

composer.callbackQuery("settings:export", async (ctx) => {
  await ctx.answerCallbackQuery();
  const data = await exportOwnerData(ctx.from!.id);
  await addHistory(ctx.from!.id, {
    kind: "export",
    summary: "Data export confirmed",
  });
  const json = JSON.stringify(data, null, 2);
  // Telegram message limit ~4096; chunk if needed
  const chunkSize = 3500;
  await ctx.editMessageText(
    "Export ready. Your data is private to this chat. " +
      "Save the JSON below — import it later from Settings if you need to restore.",
    { reply_markup: settingsKeyboard((await getSettings(ctx.from!.id)).aiFooterEnabled) },
  );
  if (json.length <= chunkSize) {
    await ctx.reply(json);
  } else {
    for (let i = 0; i < json.length; i += chunkSize) {
      await ctx.reply(json.slice(i, i + chunkSize));
    }
  }
  await ctx.reply("Data export complete. Store this file somewhere safe.", {
    reply_markup: inlineKeyboard([
      [inlineButton("Settings", "settings:show")],
      backMenuRow(),
    ]),
  });
});

composer.callbackQuery("settings:import", async (ctx) => {
  await ctx.answerCallbackQuery();
  ctx.session.step = "import_json";
  await ctx.editMessageText(
    "Paste a previous TheraDraft export (JSON). It will merge into your current data.",
    { reply_markup: inlineKeyboard([cancelRow()]) },
  );
  await ctx.reply("Export JSON:", {
    reply_markup: {
      force_reply: true,
      selective: true,
      input_field_placeholder: "Paste export JSON",
    },
  });
});

composer.on("message:text", async (ctx, next) => {
  if (ctx.session.step !== "import_json") return next();

  const text = ctx.message.text.trim();
  if (!text) {
    await ctx.reply("Paste the export JSON, or tap Cancel.");
    return;
  }

  // Safety on free text (unlikely but consistent)
  const safety = checkSafety(text);
  if (safety.blocked && !text.startsWith("{")) {
    await addHistory(ctx.from!.id, { kind: "safety_alert", summary: safety.label });
    clearFlowFields(ctx.session);
    await ctx.reply(safety.message, {
      reply_markup: inlineKeyboard([backMenuRow()]),
    });
    return;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    await ctx.reply(
      "That wasn't valid JSON. Paste a full export from Settings → Export data.",
      { reply_markup: inlineKeyboard([cancelRow()]) },
    );
    return;
  }

  if (!parsed || typeof parsed !== "object") {
    await ctx.reply("Export must be a JSON object. Try again.", {
      reply_markup: inlineKeyboard([cancelRow()]),
    });
    return;
  }

  const obj = parsed as {
    settings?: { aiFooterEnabled?: boolean };
    clients?: unknown[];
    drafts?: unknown[];
    customTemplates?: unknown[];
    history?: unknown[];
  };

  const result = await importOwnerData(ctx.from!.id, {
    settings: obj.settings
      ? { aiFooterEnabled: !!obj.settings.aiFooterEnabled }
      : undefined,
    clients: obj.clients as never,
    drafts: obj.drafts as never,
    customTemplates: obj.customTemplates as never,
    history: obj.history as never,
  });

  clearFlowFields(ctx.session);
  await ctx.reply(
    `Import complete. Merged ${result.clients} clients, ${result.drafts} drafts, ` +
      `${result.templates} templates, ${result.history} history rows.`,
    {
      reply_markup: inlineKeyboard([
        [inlineButton("Settings", "settings:show")],
        backMenuRow(),
      ]),
    },
  );
});

export default composer;
