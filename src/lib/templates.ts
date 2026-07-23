import type { Template } from "./store.js";

/** Eight built-in message templates with {{variables}}. */
export const BUILTIN_TEMPLATES: Template[] = [
  {
    id: "tpl_appt_reminder",
    purpose: "Appointment reminder",
    content:
      "Hi {{client_name}}, this is a reminder of your appointment on {{date}} at {{time}}. " +
      "Reply if you need to reschedule.",
    variables: ["client_name", "date", "time"],
    builtin: true,
    createdAt: 0,
  },
  {
    id: "tpl_appt_confirm",
    purpose: "Appointment confirmation",
    content:
      "Hi {{client_name}}, your appointment is confirmed for {{date}} at {{time}}. " +
      "I look forward to seeing you.",
    variables: ["client_name", "date", "time"],
    builtin: true,
    createdAt: 0,
  },
  {
    id: "tpl_cancel",
    purpose: "Cancellation notice",
    content:
      "Hi {{client_name}}, I've cancelled our appointment on {{date}}. " +
      "Please reach out when you're ready to reschedule.",
    variables: ["client_name", "date"],
    builtin: true,
    createdAt: 0,
  },
  {
    id: "tpl_followup",
    purpose: "Follow-up check-in",
    content:
      "Hi {{client_name}}, I wanted to check in after our last session. " +
      "How have things been going?",
    variables: ["client_name"],
    builtin: true,
    createdAt: 0,
  },
  {
    id: "tpl_intake",
    purpose: "Intake welcome",
    content:
      "Welcome, {{client_name}}. I'm glad you've taken this step. " +
      "Our first session is scheduled for {{date}} at {{time}}.",
    variables: ["client_name", "date", "time"],
    builtin: true,
    createdAt: 0,
  },
  {
    id: "tpl_reschedule",
    purpose: "Reschedule request",
    content:
      "Hi {{client_name}}, I need to reschedule our appointment on {{date}}. " +
      "Could we look at another time that works for you?",
    variables: ["client_name", "date"],
    builtin: true,
    createdAt: 0,
  },
  {
    id: "tpl_between",
    purpose: "Between-session support",
    content:
      "Hi {{client_name}}, as we discussed, here is a brief note to support you between sessions: {{note}}",
    variables: ["client_name", "note"],
    builtin: true,
    createdAt: 0,
  },
  {
    id: "tpl_payment",
    purpose: "Payment reminder",
    content:
      "Hi {{client_name}}, a friendly reminder that an invoice of {{amount}} is due. " +
      "Thank you for taking care of this when you can.",
    variables: ["client_name", "amount"],
    builtin: true,
    createdAt: 0,
  },
];

export function getBuiltinTemplate(id: string): Template | undefined {
  return BUILTIN_TEMPLATES.find((t) => t.id === id);
}

export function fillTemplate(
  content: string,
  vars: Record<string, string>,
): string {
  return content.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    const v = vars[key];
    return v !== undefined && v !== "" ? v : `{{${key}}}`;
  });
}

export function extractVariables(content: string): string[] {
  const found = new Set<string>();
  for (const m of content.matchAll(/\{\{(\w+)\}\}/g)) {
    if (m[1]) found.add(m[1]);
  }
  return [...found];
}

export function formatVarLabel(name: string): string {
  return name.replace(/_/g, " ");
}
