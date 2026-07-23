/** Shared session helpers and step constants for TheraDraft flows. */

export type FlowStep =
  | "idle"
  | "draft_client"
  | "draft_context"
  | "draft_edit"
  | "tpl_var"
  | "tpl_save_purpose"
  | "tpl_save_content"
  | "tpl_edit_content"
  | "client_name"
  | "client_pseudonym"
  | "client_notes"
  | "import_json";

export interface DraftFlowState {
  purpose?: string;
  tone?: string;
  length?: string;
  clientName?: string;
  clientId?: string;
  context?: string;
  options?: string[];
  selected?: number;
}

export interface TemplateFlowState {
  templateId?: string;
  vars?: Record<string, string>;
  pendingVar?: string;
  remainingVars?: string[];
  preview?: string;
}

export interface ClientFlowState {
  editId?: string;
  name?: string;
  pseudonym?: string;
}

export function clearFlowFields(session: {
  step?: FlowStep;
  draft?: DraftFlowState;
  tpl?: TemplateFlowState;
  clientFlow?: ClientFlowState;
  expiresAt?: number;
}): void {
  session.step = "idle";
  session.draft = undefined;
  session.tpl = undefined;
  session.clientFlow = undefined;
  session.expiresAt = undefined;
}
