/**
 * Durable per-owner store for TheraDraft.
 *
 * Uses the toolkit's StorageAdapter surface (Memory by default; Redis when
 * REDIS_URL is set). Never enumerates the keyspace — every collection is
 * reached through explicit index records on the owner document.
 */

import type { StorageAdapter } from "grammy";
import { MemorySessionStorage } from "../toolkit/session/memory.js";
import { defaultRedisStorage } from "../toolkit/session/redis.js";
import { now } from "./clock.js";
import { newId } from "./ids.js";

// ── Domain types ────────────────────────────────────────────────────────────

export interface ClientProfile {
  id: string;
  name: string;
  pseudonym?: string;
  contactNotes?: string;
  createdAt: number;
}

export interface DraftMessage {
  id: string;
  content: string;
  tone: string;
  length: string;
  tags: string[];
  clientId?: string;
  clientName?: string;
  purpose?: string;
  createdAt: number;
}

export interface Template {
  id: string;
  purpose: string;
  content: string;
  variables: string[];
  /** Built-in templates cannot be deleted. */
  builtin: boolean;
  createdAt: number;
}

export interface HistoryEntry {
  id: string;
  timestamp: number;
  draftId?: string;
  clientId?: string;
  kind: "draft_generated" | "draft_saved" | "template_used" | "safety_alert" | "export";
  summary: string;
}

export interface OwnerSettings {
  aiFooterEnabled: boolean;
}

export interface OwnerData {
  clientIds: string[];
  draftIds: string[];
  customTemplateIds: string[];
  historyIds: string[];
  settings: OwnerSettings;
  clients: Record<string, ClientProfile>;
  drafts: Record<string, DraftMessage>;
  customTemplates: Record<string, Template>;
  history: Record<string, HistoryEntry>;
}

const DEFAULT_SETTINGS: OwnerSettings = { aiFooterEnabled: true };

function emptyOwner(): OwnerData {
  return {
    clientIds: [],
    draftIds: [],
    customTemplateIds: [],
    historyIds: [],
    settings: { ...DEFAULT_SETTINGS },
    clients: {},
    drafts: {},
    customTemplates: {},
    history: {},
  };
}

// ── Adapter selection ───────────────────────────────────────────────────────

function resolveAdapter(): StorageAdapter<OwnerData> {
  const url =
    typeof process !== "undefined" && process.env && process.env.REDIS_URL
      ? process.env.REDIS_URL
      : undefined;
  if (url) return defaultRedisStorage<OwnerData>(url);
  return new MemorySessionStorage<OwnerData>();
}

let adapter: StorageAdapter<OwnerData> = resolveAdapter();

/** Test-only: wipe all durable data (fresh Memory adapter). */
export function _resetStore(): void {
  adapter = new MemorySessionStorage<OwnerData>();
}

function ownerKey(userId: number | string): string {
  return `owner:${userId}`;
}

async function readOwner(userId: number | string): Promise<OwnerData> {
  const data = await adapter.read(ownerKey(userId));
  return data ?? emptyOwner();
}

async function writeOwner(userId: number | string, data: OwnerData): Promise<void> {
  await adapter.write(ownerKey(userId), data);
}

// ── Settings ────────────────────────────────────────────────────────────────

export async function getSettings(userId: number | string): Promise<OwnerSettings> {
  const o = await readOwner(userId);
  return o.settings ?? { ...DEFAULT_SETTINGS };
}

export async function setAiFooter(
  userId: number | string,
  enabled: boolean,
): Promise<OwnerSettings> {
  const o = await readOwner(userId);
  o.settings = { ...o.settings, aiFooterEnabled: enabled };
  await writeOwner(userId, o);
  return o.settings;
}

// ── Clients ─────────────────────────────────────────────────────────────────

export async function listClients(userId: number | string): Promise<ClientProfile[]> {
  const o = await readOwner(userId);
  return o.clientIds.map((id) => o.clients[id]).filter((c): c is ClientProfile => !!c);
}

export async function getClient(
  userId: number | string,
  clientId: string,
): Promise<ClientProfile | undefined> {
  const o = await readOwner(userId);
  return o.clients[clientId];
}

export async function upsertClient(
  userId: number | string,
  input: { id?: string; name: string; pseudonym?: string; contactNotes?: string },
): Promise<ClientProfile> {
  const o = await readOwner(userId);
  const id = input.id ?? newId("cli");
  const existing = o.clients[id];
  const client: ClientProfile = {
    id,
    name: input.name.trim(),
    pseudonym: input.pseudonym?.trim() || existing?.pseudonym,
    contactNotes: input.contactNotes?.trim() || existing?.contactNotes,
    createdAt: existing?.createdAt ?? now(),
  };
  if (!o.clientIds.includes(id)) o.clientIds.push(id);
  o.clients[id] = client;
  await writeOwner(userId, o);
  return client;
}

export async function deleteClient(userId: number | string, clientId: string): Promise<boolean> {
  const o = await readOwner(userId);
  if (!o.clients[clientId]) return false;
  delete o.clients[clientId];
  o.clientIds = o.clientIds.filter((id) => id !== clientId);
  await writeOwner(userId, o);
  return true;
}

export async function findClientByName(
  userId: number | string,
  name: string,
): Promise<ClientProfile | undefined> {
  const needle = name.trim().toLowerCase();
  const clients = await listClients(userId);
  return clients.find(
    (c) =>
      c.name.toLowerCase() === needle ||
      (c.pseudonym && c.pseudonym.toLowerCase() === needle),
  );
}

// ── Drafts ──────────────────────────────────────────────────────────────────

export async function listDrafts(userId: number | string): Promise<DraftMessage[]> {
  const o = await readOwner(userId);
  return o.draftIds
    .map((id) => o.drafts[id])
    .filter((d): d is DraftMessage => !!d)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function getDraft(
  userId: number | string,
  draftId: string,
): Promise<DraftMessage | undefined> {
  const o = await readOwner(userId);
  return o.drafts[draftId];
}

export async function saveDraft(
  userId: number | string,
  input: Omit<DraftMessage, "id" | "createdAt"> & { id?: string },
): Promise<DraftMessage> {
  const o = await readOwner(userId);
  const id = input.id ?? newId("drf");
  const draft: DraftMessage = {
    id,
    content: input.content,
    tone: input.tone,
    length: input.length,
    tags: input.tags ?? [],
    clientId: input.clientId,
    clientName: input.clientName,
    purpose: input.purpose,
    createdAt: now(),
  };
  if (!o.draftIds.includes(id)) o.draftIds.unshift(id);
  o.drafts[id] = draft;
  await writeOwner(userId, o);
  return draft;
}

export async function deleteDraft(userId: number | string, draftId: string): Promise<boolean> {
  const o = await readOwner(userId);
  if (!o.drafts[draftId]) return false;
  delete o.drafts[draftId];
  o.draftIds = o.draftIds.filter((id) => id !== draftId);
  await writeOwner(userId, o);
  return true;
}

// ── Custom templates ────────────────────────────────────────────────────────

export async function listCustomTemplates(userId: number | string): Promise<Template[]> {
  const o = await readOwner(userId);
  return o.customTemplateIds
    .map((id) => o.customTemplates[id])
    .filter((t): t is Template => !!t);
}

export async function getCustomTemplate(
  userId: number | string,
  templateId: string,
): Promise<Template | undefined> {
  const o = await readOwner(userId);
  return o.customTemplates[templateId];
}

export async function saveCustomTemplate(
  userId: number | string,
  input: { purpose: string; content: string; variables: string[] },
): Promise<Template> {
  const o = await readOwner(userId);
  const id = newId("tpl");
  const tpl: Template = {
    id,
    purpose: input.purpose.trim(),
    content: input.content,
    variables: input.variables,
    builtin: false,
    createdAt: now(),
  };
  o.customTemplateIds.push(id);
  o.customTemplates[id] = tpl;
  await writeOwner(userId, o);
  return tpl;
}

export async function updateCustomTemplate(
  userId: number | string,
  templateId: string,
  patch: { purpose?: string; content?: string; variables?: string[] },
): Promise<Template | undefined> {
  const o = await readOwner(userId);
  const existing = o.customTemplates[templateId];
  if (!existing) return undefined;
  const updated: Template = {
    ...existing,
    purpose: patch.purpose?.trim() ?? existing.purpose,
    content: patch.content ?? existing.content,
    variables: patch.variables ?? existing.variables,
  };
  o.customTemplates[templateId] = updated;
  await writeOwner(userId, o);
  return updated;
}

export async function deleteCustomTemplate(
  userId: number | string,
  templateId: string,
): Promise<boolean> {
  const o = await readOwner(userId);
  if (!o.customTemplates[templateId]) return false;
  delete o.customTemplates[templateId];
  o.customTemplateIds = o.customTemplateIds.filter((id) => id !== templateId);
  await writeOwner(userId, o);
  return true;
}

// ── History ─────────────────────────────────────────────────────────────────

const HISTORY_CAP = 50;

export async function listHistory(userId: number | string): Promise<HistoryEntry[]> {
  const o = await readOwner(userId);
  return o.historyIds
    .map((id) => o.history[id])
    .filter((h): h is HistoryEntry => !!h)
    .sort((a, b) => b.timestamp - a.timestamp);
}

export async function addHistory(
  userId: number | string,
  entry: Omit<HistoryEntry, "id" | "timestamp"> & { timestamp?: number },
): Promise<HistoryEntry> {
  const o = await readOwner(userId);
  const id = newId("hst");
  const row: HistoryEntry = {
    id,
    timestamp: entry.timestamp ?? now(),
    draftId: entry.draftId,
    clientId: entry.clientId,
    kind: entry.kind,
    summary: entry.summary,
  };
  o.historyIds.unshift(id);
  o.history[id] = row;
  // Cap index + drop oldest records
  while (o.historyIds.length > HISTORY_CAP) {
    const drop = o.historyIds.pop();
    if (drop) delete o.history[drop];
  }
  await writeOwner(userId, o);
  return row;
}

// ── Export ──────────────────────────────────────────────────────────────────

export async function exportOwnerData(userId: number | string): Promise<{
  exportedAt: number;
  settings: OwnerSettings;
  clients: ClientProfile[];
  drafts: DraftMessage[];
  customTemplates: Template[];
  history: HistoryEntry[];
}> {
  const o = await readOwner(userId);
  return {
    exportedAt: now(),
    settings: o.settings,
    clients: o.clientIds.map((id) => o.clients[id]).filter((c): c is ClientProfile => !!c),
    drafts: o.draftIds.map((id) => o.drafts[id]).filter((d): d is DraftMessage => !!d),
    customTemplates: o.customTemplateIds
      .map((id) => o.customTemplates[id])
      .filter((t): t is Template => !!t),
    history: o.historyIds.map((id) => o.history[id]).filter((h): h is HistoryEntry => !!h),
  };
}

export async function importOwnerData(
  userId: number | string,
  payload: {
    settings?: OwnerSettings;
    clients?: ClientProfile[];
    drafts?: DraftMessage[];
    customTemplates?: Template[];
    history?: HistoryEntry[];
  },
): Promise<{ clients: number; drafts: number; templates: number; history: number }> {
  const o = await readOwner(userId);
  if (payload.settings) {
    o.settings = {
      aiFooterEnabled: !!payload.settings.aiFooterEnabled,
    };
  }
  let clients = 0;
  for (const c of payload.clients ?? []) {
    if (!c?.id || !c.name) continue;
    if (!o.clientIds.includes(c.id)) o.clientIds.push(c.id);
    o.clients[c.id] = {
      id: c.id,
      name: String(c.name),
      pseudonym: c.pseudonym,
      contactNotes: c.contactNotes,
      createdAt: c.createdAt ?? now(),
    };
    clients += 1;
  }
  let drafts = 0;
  for (const d of payload.drafts ?? []) {
    if (!d?.id || !d.content) continue;
    if (!o.draftIds.includes(d.id)) o.draftIds.push(d.id);
    o.drafts[d.id] = {
      id: d.id,
      content: String(d.content),
      tone: d.tone ?? "neutral",
      length: d.length ?? "medium",
      tags: Array.isArray(d.tags) ? d.tags : [],
      clientId: d.clientId,
      clientName: d.clientName,
      purpose: d.purpose,
      createdAt: d.createdAt ?? now(),
    };
    drafts += 1;
  }
  let templates = 0;
  for (const t of payload.customTemplates ?? []) {
    if (!t?.id || !t.content) continue;
    if (!o.customTemplateIds.includes(t.id)) o.customTemplateIds.push(t.id);
    o.customTemplates[t.id] = {
      id: t.id,
      purpose: t.purpose ?? "Custom",
      content: String(t.content),
      variables: Array.isArray(t.variables) ? t.variables : [],
      builtin: false,
      createdAt: t.createdAt ?? now(),
    };
    templates += 1;
  }
  let history = 0;
  for (const h of payload.history ?? []) {
    if (!h?.id || !h.summary) continue;
    if (!o.historyIds.includes(h.id)) o.historyIds.push(h.id);
    o.history[h.id] = {
      id: h.id,
      timestamp: h.timestamp ?? now(),
      draftId: h.draftId,
      clientId: h.clientId,
      kind: h.kind ?? "draft_saved",
      summary: String(h.summary),
    };
    history += 1;
  }
  await writeOwner(userId, o);
  return { clients, drafts, templates, history };
}
