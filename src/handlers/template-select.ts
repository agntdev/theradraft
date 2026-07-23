import { Composer } from "grammy";
import type { Ctx } from "../bot.js";
import {
  inlineButton,
  inlineKeyboard,
  registerMainMenuItem,
} from "../toolkit/index.js";
import {
  BUILTIN_TEMPLATES,
  fillTemplate,
  formatVarLabel,
  getBuiltinTemplate,
} from "../lib/templates.js";
import { checkSafety } from "../lib/safety.js";
import {
  addHistory,
  deleteCustomTemplate,
  getCustomTemplate,
  listCustomTemplates,
  saveCustomTemplate,
  saveDraft,
  updateCustomTemplate,
} from "../lib/store.js";
import { clearFlowFields } from "../lib/session.js";
import { extractVariables } from "../lib/templates.js";

registerMainMenuItem({ label: "Use template", data: "template:select", order: 20 });

const composer = new Composer<Ctx>();

function cancelRow() {
  return [inlineButton("Cancel", "flow:cancel")];
}

function backMenuRow() {
  return [inlineButton("Back to menu", "menu:main")];
}

async function templateListKeyboard(userId: number) {
  const custom = await listCustomTemplates(userId);
  const rows = BUILTIN_TEMPLATES.map((t) => [
    inlineButton(t.purpose, `template:open:${t.id}`),
  ]);
  for (const t of custom) {
    rows.push([inlineButton(`${t.purpose} (yours)`, `template:open:${t.id}`)]);
  }
  rows.push([inlineButton("Save as new template", "template:create")]);
  rows.push(backMenuRow());
  return inlineKeyboard(rows);
}

composer.callbackQuery("template:select", async (ctx) => {
  await ctx.answerCallbackQuery();
  clearFlowFields(ctx.session);
  const kb = await templateListKeyboard(ctx.from!.id);
  await ctx.editMessageText(
    "Choose a template. Eight built-ins are ready; your saved ones appear below them.",
    { reply_markup: kb },
  );
});

async function resolveTemplate(userId: number, id: string) {
  return getBuiltinTemplate(id) ?? (await getCustomTemplate(userId, id));
}

composer.callbackQuery(/^template:open:(.+)$/, async (ctx) => {
  await ctx.answerCallbackQuery();
  const id = ctx.match![1]!;
  const tpl = await resolveTemplate(ctx.from!.id, id);
  if (!tpl) {
    await ctx.editMessageText("That template is no longer available.", {
      reply_markup: await templateListKeyboard(ctx.from!.id),
    });
    return;
  }

  const vars = tpl.variables.length ? tpl.variables : extractVariables(tpl.content);
  ctx.session.tpl = {
    templateId: tpl.id,
    vars: {},
    remainingVars: [...vars],
  };

  if (vars.length === 0) {
    ctx.session.tpl.preview = tpl.content;
    await showPreview(ctx, tpl.content, tpl.purpose, !tpl.builtin);
    return;
  }

  const first = vars[0]!;
  ctx.session.tpl.pendingVar = first;
  ctx.session.tpl.remainingVars = vars.slice(1);
  ctx.session.step = "tpl_var";

  await ctx.editMessageText(
    `${tpl.purpose}\n\n${tpl.content}\n\n` +
      `Fill in: ${formatVarLabel(first)}`,
    { reply_markup: inlineKeyboard([cancelRow()]) },
  );
  await ctx.reply(`Value for ${formatVarLabel(first)}:`, {
    reply_markup: {
      force_reply: true,
      selective: true,
      input_field_placeholder: formatVarLabel(first),
    },
  });
});

async function showPreview(
  ctx: Ctx,
  content: string,
  purpose: string,
  isCustom: boolean,
): Promise<void> {
  const rows = [
    [inlineButton("Save as draft", "template:save_draft")],
    [inlineButton("Save as new template", "template:save_as")],
  ];
  if (isCustom) {
    rows.push([
      inlineButton("Edit template", "template:edit"),
      inlineButton("Delete template", "template:delete"),
    ]);
  }
  rows.push([inlineButton("Templates", "template:select")]);
  rows.push(backMenuRow());

  const text =
    `Preview — ${purpose}\n\n${content}\n\n` +
    "Customize further by saving as a new template, or save as a draft to send yourself.";

  if (ctx.callbackQuery) {
    await ctx.editMessageText(text, { reply_markup: inlineKeyboard(rows) });
  } else {
    await ctx.reply(text, { reply_markup: inlineKeyboard(rows) });
  }
}

composer.on("message:text", async (ctx, next) => {
  const step = ctx.session.step;
  if (
    step !== "tpl_var" &&
    step !== "tpl_save_purpose" &&
    step !== "tpl_save_content" &&
    step !== "tpl_edit_content"
  ) {
    return next();
  }

  const text = ctx.message.text.trim();
  if (!text) {
    await ctx.reply("Send a value, or tap Cancel on the previous message.");
    return;
  }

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

  if (step === "tpl_var") {
    const tplState = ctx.session.tpl;
    if (!tplState?.templateId || !tplState.pendingVar) {
      clearFlowFields(ctx.session);
      await ctx.reply("Template session expired. Open Use template again.", {
        reply_markup: inlineKeyboard([backMenuRow()]),
      });
      return;
    }
    tplState.vars = { ...(tplState.vars ?? {}), [tplState.pendingVar]: text };
    const remaining = tplState.remainingVars ?? [];
    if (remaining.length > 0) {
      const nextVar = remaining[0]!;
      tplState.pendingVar = nextVar;
      tplState.remainingVars = remaining.slice(1);
      await ctx.reply(`Value for ${formatVarLabel(nextVar)}:`, {
        reply_markup: {
          force_reply: true,
          selective: true,
          input_field_placeholder: formatVarLabel(nextVar),
        },
      });
      return;
    }

    const tpl = await resolveTemplate(ctx.from!.id, tplState.templateId);
    if (!tpl) {
      clearFlowFields(ctx.session);
      await ctx.reply("That template is no longer available.", {
        reply_markup: inlineKeyboard([backMenuRow()]),
      });
      return;
    }
    const preview = fillTemplate(tpl.content, tplState.vars ?? {});
    tplState.preview = preview;
    tplState.pendingVar = undefined;
    ctx.session.step = "idle";
    await addHistory(ctx.from!.id, {
      kind: "template_used",
      summary: `Filled template: ${tpl.purpose}`,
    });
    await showPreview(ctx, preview, tpl.purpose, !tpl.builtin);
    return;
  }

  if (step === "tpl_save_purpose") {
    ctx.session.tpl = { ...(ctx.session.tpl ?? {}), vars: { purpose: text } };
    ctx.session.step = "tpl_save_content";
    await ctx.reply("Send the template body. Use {{client_name}} style placeholders for variables.", {
      reply_markup: {
        force_reply: true,
        selective: true,
        input_field_placeholder: "Template text with {{variables}}",
      },
    });
    return;
  }

  if (step === "tpl_save_content") {
    const purpose = ctx.session.tpl?.vars?.purpose ?? "Custom template";
    const variables = extractVariables(text);
    const saved = await saveCustomTemplate(ctx.from!.id, {
      purpose,
      content: text,
      variables,
    });
    clearFlowFields(ctx.session);
    await ctx.reply(
      `Template saved: ${saved.purpose}.\nIt appears under Use template when you need it.`,
      {
        reply_markup: inlineKeyboard([
          [inlineButton("Use template", "template:select")],
          backMenuRow(),
        ]),
      },
    );
    return;
  }

  if (step === "tpl_edit_content") {
    const id = ctx.session.tpl?.templateId;
    if (!id) {
      clearFlowFields(ctx.session);
      await ctx.reply("Nothing to edit.", {
        reply_markup: inlineKeyboard([backMenuRow()]),
      });
      return;
    }
    const variables = extractVariables(text);
    const updated = await updateCustomTemplate(ctx.from!.id, id, {
      content: text,
      variables,
    });
    clearFlowFields(ctx.session);
    if (!updated) {
      await ctx.reply("Couldn't update that template — it may have been removed.", {
        reply_markup: inlineKeyboard([backMenuRow()]),
      });
      return;
    }
    await ctx.reply(`Updated: ${updated.purpose}.`, {
      reply_markup: inlineKeyboard([
        [inlineButton("Use template", "template:select")],
        backMenuRow(),
      ]),
    });
  }
});

composer.callbackQuery("template:save_draft", async (ctx) => {
  await ctx.answerCallbackQuery();
  const preview = ctx.session.tpl?.preview;
  if (!preview) {
    await ctx.editMessageText("No preview to save. Open a template first.", {
      reply_markup: await templateListKeyboard(ctx.from!.id),
    });
    return;
  }
  const tpl = ctx.session.tpl?.templateId
    ? await resolveTemplate(ctx.from!.id, ctx.session.tpl.templateId)
    : undefined;
  const clientName = ctx.session.tpl?.vars?.client_name;
  const saved = await saveDraft(ctx.from!.id, {
    content: preview,
    tone: "neutral",
    length: "medium",
    tags: tpl ? [tpl.purpose] : ["template"],
    clientName,
    purpose: tpl?.purpose,
  });
  await addHistory(ctx.from!.id, {
    kind: "draft_saved",
    draftId: saved.id,
    summary: `Saved template draft: ${tpl?.purpose ?? "template"}`,
  });
  await ctx.editMessageText(
    "Draft saved from template. Copy it from Saved drafts when you message the client yourself.",
    {
      reply_markup: inlineKeyboard([
        [inlineButton("Saved drafts", "drafts:list")],
        backMenuRow(),
      ]),
    },
  );
});

composer.callbackQuery("template:save_as", async (ctx) => {
  await ctx.answerCallbackQuery();
  const preview = ctx.session.tpl?.preview;
  // Saving current filled text as a new reusable template — ask purpose then content
  // If we have a preview, offer to store the filled text; user can also create blank.
  ctx.session.step = "tpl_save_purpose";
  ctx.session.tpl = {
    ...(ctx.session.tpl ?? {}),
    preview,
  };
  await ctx.editMessageText(
    "Name this template (short purpose label, e.g. Sliding-scale fee note).",
    { reply_markup: inlineKeyboard([cancelRow()]) },
  );
  await ctx.reply("Template name:", {
    reply_markup: {
      force_reply: true,
      selective: true,
      input_field_placeholder: "Purpose label",
    },
  });
});

composer.callbackQuery("template:create", async (ctx) => {
  await ctx.answerCallbackQuery();
  clearFlowFields(ctx.session);
  ctx.session.step = "tpl_save_purpose";
  ctx.session.tpl = {};
  await ctx.editMessageText(
    "Create a template — send a short purpose label first.",
    { reply_markup: inlineKeyboard([cancelRow()]) },
  );
  await ctx.reply("Template name:", {
    reply_markup: {
      force_reply: true,
      selective: true,
      input_field_placeholder: "Purpose label",
    },
  });
});

composer.callbackQuery("template:edit", async (ctx) => {
  await ctx.answerCallbackQuery();
  const id = ctx.session.tpl?.templateId;
  if (!id) {
    await ctx.editMessageText("Open one of your templates first.", {
      reply_markup: await templateListKeyboard(ctx.from!.id),
    });
    return;
  }
  const tpl = await getCustomTemplate(ctx.from!.id, id);
  if (!tpl) {
    await ctx.editMessageText("Built-in templates can't be edited. Save as new instead.", {
      reply_markup: await templateListKeyboard(ctx.from!.id),
    });
    return;
  }
  ctx.session.step = "tpl_edit_content";
  ctx.session.tpl = { templateId: id };
  await ctx.editMessageText(
    `Current body:\n\n${tpl.content}\n\nSend the full new template body.`,
    { reply_markup: inlineKeyboard([cancelRow()]) },
  );
  await ctx.reply("New template body:", {
    reply_markup: {
      force_reply: true,
      selective: true,
      input_field_placeholder: "Template with {{variables}}",
    },
  });
});

composer.callbackQuery("template:delete", async (ctx) => {
  await ctx.answerCallbackQuery();
  const id = ctx.session.tpl?.templateId;
  if (!id) {
    await ctx.editMessageText("Open one of your templates first.", {
      reply_markup: await templateListKeyboard(ctx.from!.id),
    });
    return;
  }
  const ok = await deleteCustomTemplate(ctx.from!.id, id);
  clearFlowFields(ctx.session);
  if (!ok) {
    await ctx.editMessageText("Built-in templates can't be deleted.", {
      reply_markup: await templateListKeyboard(ctx.from!.id),
    });
    return;
  }
  await ctx.editMessageText("Template deleted.", {
    reply_markup: await templateListKeyboard(ctx.from!.id),
  });
});

export default composer;
