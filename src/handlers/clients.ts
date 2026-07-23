import { Composer } from "grammy";
import type { Ctx } from "../bot.js";
import {
  inlineButton,
  inlineKeyboard,
  registerMainMenuItem,
} from "../toolkit/index.js";
import {
  deleteClient,
  getClient,
  listClients,
  upsertClient,
} from "../lib/store.js";
import { clearFlowFields } from "../lib/session.js";
import { checkSafety } from "../lib/safety.js";
import { addHistory } from "../lib/store.js";

registerMainMenuItem({ label: "Clients", data: "clients:list", order: 30 });

const composer = new Composer<Ctx>();

function backMenuRow() {
  return [inlineButton("Back to menu", "menu:main")];
}

function cancelRow() {
  return [inlineButton("Cancel", "flow:cancel")];
}

async function listKeyboard(userId: number) {
  const clients = await listClients(userId);
  const rows = clients.map((c) => {
    const label = c.pseudonym ? `${c.pseudonym} (${c.name})` : c.name;
    return [inlineButton(label.slice(0, 40), `clients:view:${c.id}`)];
  });
  rows.push([inlineButton("Add client", "clients:add")]);
  rows.push(backMenuRow());
  return { clients, keyboard: inlineKeyboard(rows) };
}

composer.callbackQuery("clients:list", async (ctx) => {
  await ctx.answerCallbackQuery();
  clearFlowFields(ctx.session);
  const { clients, keyboard } = await listKeyboard(ctx.from!.id);
  const text =
    clients.length === 0
      ? "No clients yet — tap Add client to create one.\nNames can be pseudonyms for privacy."
      : `Your clients (${clients.length}). Tap one to view or edit.`;
  await ctx.editMessageText(text, { reply_markup: keyboard });
});

composer.callbackQuery("clients:add", async (ctx) => {
  await ctx.answerCallbackQuery();
  clearFlowFields(ctx.session);
  ctx.session.step = "client_name";
  ctx.session.clientFlow = {};
  await ctx.editMessageText(
    "Add a client — type the name you'll use in messages (real name or pseudonym).",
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

composer.callbackQuery(/^clients:view:(.+)$/, async (ctx) => {
  await ctx.answerCallbackQuery();
  const id = ctx.match![1]!;
  const client = await getClient(ctx.from!.id, id);
  if (!client) {
    const { keyboard } = await listKeyboard(ctx.from!.id);
    await ctx.editMessageText("That client was removed.", { reply_markup: keyboard });
    return;
  }
  const lines = [
    client.name,
    client.pseudonym ? `Pseudonym: ${client.pseudonym}` : null,
    client.contactNotes ? `Notes: ${client.contactNotes}` : "No contact notes yet.",
  ].filter(Boolean);
  await ctx.editMessageText(lines.join("\n"), {
    reply_markup: inlineKeyboard([
      [
        inlineButton("Edit notes", `clients:notes:${id}`),
        inlineButton("Delete", `clients:del:${id}`),
      ],
      [inlineButton("Clients", "clients:list")],
      backMenuRow(),
    ]),
  });
});

composer.callbackQuery(/^clients:notes:(.+)$/, async (ctx) => {
  await ctx.answerCallbackQuery();
  const id = ctx.match![1]!;
  const client = await getClient(ctx.from!.id, id);
  if (!client) {
    const { keyboard } = await listKeyboard(ctx.from!.id);
    await ctx.editMessageText("That client was removed.", { reply_markup: keyboard });
    return;
  }
  ctx.session.step = "client_notes";
  ctx.session.clientFlow = { editId: id, name: client.name };
  await ctx.editMessageText(
    `Contact notes for ${client.name}. Send the updated notes (scheduling prefs, preferred channel — not clinical content).`,
    { reply_markup: inlineKeyboard([cancelRow()]) },
  );
  await ctx.reply("Contact notes:", {
    reply_markup: {
      force_reply: true,
      selective: true,
      input_field_placeholder: "Brief contact notes",
    },
  });
});

composer.callbackQuery(/^clients:del:(.+)$/, async (ctx) => {
  await ctx.answerCallbackQuery();
  const id = ctx.match![1]!;
  await ctx.editMessageText("Delete this client profile? Drafts are kept.", {
    reply_markup: inlineKeyboard([
      [
        inlineButton("Delete", `clients:delok:${id}`),
        inlineButton("Keep", `clients:view:${id}`),
      ],
    ]),
  });
});

composer.callbackQuery(/^clients:delok:(.+)$/, async (ctx) => {
  await ctx.answerCallbackQuery();
  const id = ctx.match![1]!;
  await deleteClient(ctx.from!.id, id);
  const { clients, keyboard } = await listKeyboard(ctx.from!.id);
  const text =
    clients.length === 0
      ? "Client removed. No clients left — tap Add client to create one."
      : "Client removed.";
  await ctx.editMessageText(text, { reply_markup: keyboard });
});

composer.on("message:text", async (ctx, next) => {
  const step = ctx.session.step;
  if (step !== "client_name" && step !== "client_pseudonym" && step !== "client_notes") {
    return next();
  }

  const text = ctx.message.text.trim();
  if (!text) {
    await ctx.reply("Send a short line of text, or tap Cancel.");
    return;
  }

  const safety = checkSafety(text);
  if (safety.blocked) {
    await addHistory(ctx.from!.id, { kind: "safety_alert", summary: safety.label });
    clearFlowFields(ctx.session);
    await ctx.reply(safety.message, {
      reply_markup: inlineKeyboard([backMenuRow()]),
    });
    return;
  }

  if (step === "client_name") {
    ctx.session.clientFlow = { ...(ctx.session.clientFlow ?? {}), name: text };
    ctx.session.step = "client_pseudonym";
    await ctx.reply(
      "Optional pseudonym for drafts (or send - to skip).",
      {
        reply_markup: {
          force_reply: true,
          selective: true,
          input_field_placeholder: "Pseudonym or -",
        },
      },
    );
    return;
  }

  if (step === "client_pseudonym") {
    const name = ctx.session.clientFlow?.name;
    if (!name) {
      clearFlowFields(ctx.session);
      await ctx.reply("Client flow expired. Open Clients again.", {
        reply_markup: inlineKeyboard([backMenuRow()]),
      });
      return;
    }
    const pseudonym = text === "-" ? undefined : text;
    const client = await upsertClient(ctx.from!.id, { name, pseudonym });
    clearFlowFields(ctx.session);
    await ctx.reply(
      `Saved ${client.name}${client.pseudonym ? ` (as ${client.pseudonym})` : ""}.`,
      {
        reply_markup: inlineKeyboard([
          [inlineButton("Clients", "clients:list")],
          backMenuRow(),
        ]),
      },
    );
    return;
  }

  if (step === "client_notes") {
    const id = ctx.session.clientFlow?.editId;
    const name = ctx.session.clientFlow?.name;
    if (!id || !name) {
      clearFlowFields(ctx.session);
      await ctx.reply("Client flow expired. Open Clients again.", {
        reply_markup: inlineKeyboard([backMenuRow()]),
      });
      return;
    }
    await upsertClient(ctx.from!.id, { id, name, contactNotes: text });
    clearFlowFields(ctx.session);
    await ctx.reply(`Notes updated for ${name}.`, {
      reply_markup: inlineKeyboard([
        [inlineButton("View client", `clients:view:${id}`)],
        [inlineButton("Clients", "clients:list")],
        backMenuRow(),
      ]),
    });
  }
});

export default composer;
