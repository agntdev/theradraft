import { Composer } from "grammy";
import type { Ctx } from "../bot.js";
import {
  inlineButton,
  inlineKeyboard,
  registerMainMenuItem,
} from "../toolkit/index.js";
import {
  generateDraftOptions,
  LENGTHS,
  lengthLabel,
  purposeLabel,
  PURPOSES,
  TONES,
  toneLabel,
  type LengthId,
  type PurposeId,
  type ToneId,
} from "../lib/draft-gen.js";
import { checkSafety } from "../lib/safety.js";
import {
  addHistory,
  findClientByName,
  getSettings,
  saveDraft,
  upsertClient,
} from "../lib/store.js";
import { clearFlowFields } from "../lib/session.js";

registerMainMenuItem({ label: "New draft", data: "draft:new", order: 10 });

const composer = new Composer<Ctx>();

function cancelRow() {
  return [inlineButton("Cancel", "flow:cancel")];
}

function backMenuRow() {
  return [inlineButton("Back to menu", "menu:main")];
}

function purposeKeyboard() {
  const rows = PURPOSES.map((p) => [
    inlineButton(p.label, `draft:purpose:${p.id}`),
  ]);
  rows.push(cancelRow());
  return inlineKeyboard(rows);
}

function toneKeyboard() {
  const rows: ReturnType<typeof inlineButton>[][] = [];
  for (let i = 0; i < TONES.length; i += 2) {
    const row = [inlineButton(TONES[i]!.label, `draft:tone:${TONES[i]!.id}`)];
    if (TONES[i + 1]) {
      row.push(inlineButton(TONES[i + 1]!.label, `draft:tone:${TONES[i + 1]!.id}`));
    }
    rows.push(row);
  }
  rows.push(cancelRow());
  return inlineKeyboard(rows);
}

function lengthKeyboard() {
  const row = LENGTHS.map((l) => inlineButton(l.label, `draft:len:${l.id}`));
  return inlineKeyboard([row, cancelRow()]);
}

function optionsKeyboard() {
  return inlineKeyboard([
    [
      inlineButton("Option 1", "draft:pick:0"),
      inlineButton("Option 2", "draft:pick:1"),
      inlineButton("Option 3", "draft:pick:2"),
    ],
    [
      inlineButton("Regenerate", "draft:regen"),
      inlineButton("Cancel", "flow:cancel"),
    ],
  ]);
}

function selectedKeyboard() {
  return inlineKeyboard([
    [
      inlineButton("Edit text", "draft:edit"),
      inlineButton("Regenerate", "draft:regen"),
    ],
    [
      inlineButton("Save draft", "draft:save"),
      inlineButton("Copy view", "draft:copy"),
    ],
    backMenuRow(),
  ]);
}

async function showOptions(ctx: Ctx, edit: boolean): Promise<void> {
  const d = ctx.session.draft;
  if (!d?.options?.length || !d.clientName || !d.purpose || !d.tone || !d.length) {
    const text = "Draft session expired. Start again from New draft.";
    if (edit) await ctx.editMessageText(text, { reply_markup: inlineKeyboard([backMenuRow()]) });
    else await ctx.reply(text, { reply_markup: inlineKeyboard([backMenuRow()]) });
    return;
  }
  const header =
    `Three drafts for ${d.clientName}\n` +
    `${purposeLabel(d.purpose)} · ${toneLabel(d.tone)} · ${lengthLabel(d.length)}\n\n`;
  const body = d.options
    .map((opt, i) => `— Option ${i + 1} —\n${opt}`)
    .join("\n\n");
  const text = header + body + "\n\nPick one to edit, save, or copy.";
  if (edit) await ctx.editMessageText(text, { reply_markup: optionsKeyboard() });
  else await ctx.reply(text, { reply_markup: optionsKeyboard() });
}

async function runGenerate(ctx: Ctx): Promise<string[]> {
  const d = ctx.session.draft!;
  const settings = await getSettings(ctx.from!.id);
  return generateDraftOptions({
    clientName: d.clientName!,
    purpose: d.purpose as PurposeId,
    tone: d.tone as ToneId,
    length: d.length as LengthId,
    context: d.context,
    aiFooter: settings.aiFooterEnabled,
  });
}

// ── Entry: New draft ────────────────────────────────────────────────────────

composer.callbackQuery("draft:new", async (ctx) => {
  await ctx.answerCallbackQuery();
  clearFlowFields(ctx.session);
  ctx.session.draft = {};
  await ctx.editMessageText(
    "New draft — choose the purpose of this message.",
    { reply_markup: purposeKeyboard() },
  );
});

// ── Purpose → tone ──────────────────────────────────────────────────────────

composer.callbackQuery(/^draft:purpose:(.+)$/, async (ctx) => {
  await ctx.answerCallbackQuery();
  const purpose = ctx.match![1]!;
  if (!PURPOSES.some((p) => p.id === purpose)) {
    await ctx.editMessageText("That purpose isn't available. Pick another.", {
      reply_markup: purposeKeyboard(),
    });
    return;
  }
  ctx.session.draft = { ...(ctx.session.draft ?? {}), purpose };
  await ctx.editMessageText(
    `Purpose: ${purposeLabel(purpose)}.\n\nChoose a tone.`,
    { reply_markup: toneKeyboard() },
  );
});

// ── Tone → length ───────────────────────────────────────────────────────────

composer.callbackQuery(/^draft:tone:(.+)$/, async (ctx) => {
  await ctx.answerCallbackQuery();
  const tone = ctx.match![1]!;
  if (!TONES.some((t) => t.id === tone)) {
    await ctx.editMessageText("That tone isn't available. Pick another.", {
      reply_markup: toneKeyboard(),
    });
    return;
  }
  ctx.session.draft = { ...(ctx.session.draft ?? {}), tone };
  await ctx.editMessageText(
    `Tone: ${toneLabel(tone)}.\n\nChoose a length.`,
    { reply_markup: lengthKeyboard() },
  );
});

// ── Length → ask client name ────────────────────────────────────────────────

composer.callbackQuery(/^draft:len:(.+)$/, async (ctx) => {
  await ctx.answerCallbackQuery();
  const length = ctx.match![1]!;
  if (!LENGTHS.some((l) => l.id === length)) {
    await ctx.editMessageText("That length isn't available. Pick another.", {
      reply_markup: lengthKeyboard(),
    });
    return;
  }
  ctx.session.draft = { ...(ctx.session.draft ?? {}), length };
  ctx.session.step = "draft_client";
  await ctx.editMessageText(
    "Who is this message for?\nType the client name or pseudonym.",
    { reply_markup: inlineKeyboard([cancelRow()]) },
  );
  await ctx.reply("Client name:", {
    reply_markup: {
      force_reply: true,
      selective: true,
      input_field_placeholder: "Name or pseudonym",
    },
  });
});

// ── Text inputs for draft flow ───────────────────────────────────────────────

composer.on("message:text", async (ctx, next) => {
  const step = ctx.session.step;
  if (step !== "draft_client" && step !== "draft_context" && step !== "draft_edit") {
    return next();
  }

  const text = ctx.message.text.trim();
  if (!text) {
    await ctx.reply("Send a short line of text, or tap Cancel on the previous message.");
    return;
  }

  // Safety check on free-form input
  const safety = checkSafety(text);
  if (safety.blocked) {
    await addHistory(ctx.from!.id, {
      kind: "safety_alert",
      summary: safety.label,
    });
    clearFlowFields(ctx.session);
    await ctx.reply(safety.message, {
      reply_markup: inlineKeyboard([backMenuRow()]),
    });
    return;
  }

  if (step === "draft_client") {
    const userId = ctx.from!.id;
    let client = await findClientByName(userId, text);
    if (!client) {
      client = await upsertClient(userId, { name: text });
    }
    ctx.session.draft = {
      ...(ctx.session.draft ?? {}),
      clientName: client.pseudonym || client.name,
      clientId: client.id,
    };

    if (ctx.session.draft.purpose === "custom") {
      ctx.session.step = "draft_context";
      await ctx.reply(
        "What should this custom note cover? Type a short brief (one or two sentences).",
        {
          reply_markup: {
            force_reply: true,
            selective: true,
            input_field_placeholder: "Brief for the note",
          },
        },
      );
      return;
    }

    ctx.session.step = "idle";
    const options = await runGenerate(ctx);
    ctx.session.draft.options = options;
    await addHistory(userId, {
      kind: "draft_generated",
      clientId: client.id,
      summary: `Generated drafts: ${purposeLabel(ctx.session.draft.purpose!)} for ${ctx.session.draft.clientName}`,
    });
    await showOptions(ctx, false);
    return;
  }

  if (step === "draft_context") {
    ctx.session.draft = { ...(ctx.session.draft ?? {}), context: text };
    ctx.session.step = "idle";
    const options = await runGenerate(ctx);
    ctx.session.draft!.options = options;
    await addHistory(ctx.from!.id, {
      kind: "draft_generated",
      clientId: ctx.session.draft!.clientId,
      summary: `Generated custom drafts for ${ctx.session.draft!.clientName}`,
    });
    await showOptions(ctx, false);
    return;
  }

  // draft_edit
  if (step === "draft_edit") {
    const d = ctx.session.draft;
    if (!d?.options || d.selected === undefined) {
      clearFlowFields(ctx.session);
      await ctx.reply("Nothing to edit. Start a new draft from the menu.", {
        reply_markup: inlineKeyboard([backMenuRow()]),
      });
      return;
    }
    const settings = await getSettings(ctx.from!.id);
    let content = text;
    if (settings.aiFooterEnabled && !content.includes("TheraDraft")) {
      content = content + "\n\n— Drafted with TheraDraft (review before sending)";
    }
    d.options[d.selected] = content;
    ctx.session.step = "idle";
    await ctx.reply(
      `Updated option ${d.selected + 1}:\n\n${content}\n\nSave it, copy it, or regenerate.`,
      { reply_markup: selectedKeyboard() },
    );
  }
});

// ── Pick / regenerate / edit / save / copy ───────────────────────────────────

composer.callbackQuery(/^draft:pick:([0-2])$/, async (ctx) => {
  await ctx.answerCallbackQuery();
  const idx = Number(ctx.match![1]);
  const d = ctx.session.draft;
  if (!d?.options?.[idx]) {
    await ctx.editMessageText("Those options expired. Start a new draft.", {
      reply_markup: inlineKeyboard([backMenuRow()]),
    });
    return;
  }
  d.selected = idx;
  await ctx.editMessageText(
    `Option ${idx + 1}:\n\n${d.options[idx]}\n\nEdit, regenerate, save, or open copy view.`,
    { reply_markup: selectedKeyboard() },
  );
});

composer.callbackQuery("draft:regen", async (ctx) => {
  await ctx.answerCallbackQuery();
  const d = ctx.session.draft;
  if (!d?.clientName || !d.purpose || !d.tone || !d.length) {
    await ctx.editMessageText("Nothing to regenerate. Start a new draft.", {
      reply_markup: inlineKeyboard([backMenuRow()]),
    });
    return;
  }
  d.options = await runGenerate(ctx);
  d.selected = undefined;
  await addHistory(ctx.from!.id, {
    kind: "draft_generated",
    clientId: d.clientId,
    summary: `Regenerated drafts for ${d.clientName}`,
  });
  await showOptions(ctx, true);
});

composer.callbackQuery("draft:edit", async (ctx) => {
  await ctx.answerCallbackQuery();
  const d = ctx.session.draft;
  if (!d?.options || d.selected === undefined) {
    await ctx.editMessageText("Pick an option first.", {
      reply_markup: optionsKeyboard(),
    });
    return;
  }
  ctx.session.step = "draft_edit";
  await ctx.editMessageText(
    "Send the full revised message text. Your next message replaces this option.",
    { reply_markup: inlineKeyboard([cancelRow()]) },
  );
  await ctx.reply("Revised message:", {
    reply_markup: {
      force_reply: true,
      selective: true,
      input_field_placeholder: "Paste or type the full message",
    },
  });
});

composer.callbackQuery("draft:save", async (ctx) => {
  await ctx.answerCallbackQuery();
  const d = ctx.session.draft;
  if (!d?.options || d.selected === undefined) {
    await ctx.editMessageText("Pick an option first.", {
      reply_markup: d?.options ? optionsKeyboard() : inlineKeyboard([backMenuRow()]),
    });
    return;
  }
  const content = d.options[d.selected]!;
  const saved = await saveDraft(ctx.from!.id, {
    content,
    tone: d.tone ?? "neutral",
    length: d.length ?? "medium",
    tags: d.purpose ? [d.purpose] : [],
    clientId: d.clientId,
    clientName: d.clientName,
    purpose: d.purpose,
  });
  await addHistory(ctx.from!.id, {
    kind: "draft_saved",
    draftId: saved.id,
    clientId: d.clientId,
    summary: `Saved draft for ${d.clientName ?? "client"}`,
  });
  await ctx.editMessageText(
    `Draft saved for ${d.clientName ?? "your client"}.\n\n` +
      "Copy it from Saved drafts when you're ready to message the client yourself.",
    { reply_markup: inlineKeyboard([
      [inlineButton("Saved drafts", "drafts:list")],
      backMenuRow(),
    ]) },
  );
});

composer.callbackQuery("draft:copy", async (ctx) => {
  await ctx.answerCallbackQuery();
  const d = ctx.session.draft;
  if (!d?.options || d.selected === undefined) {
    await ctx.editMessageText("Pick an option first.", {
      reply_markup: d?.options ? optionsKeyboard() : inlineKeyboard([backMenuRow()]),
    });
    return;
  }
  const content = d.options[d.selected]!;
  await ctx.editMessageText(
    "Copy the message below and send it yourself — TheraDraft never messages clients.\n\n" +
      "————\n" +
      content +
      "\n————",
    {
      reply_markup: inlineKeyboard([
        [inlineButton("Save draft", "draft:save")],
        backMenuRow(),
      ]),
    },
  );
});

export default composer;
