/**
 * Safety escalation — detect prohibited content and block generation.
 * Clinical diagnosis requests, emergency management, automated client messaging.
 */

export type SafetyCategory =
  | "clinical_diagnosis"
  | "emergency"
  | "automated_messaging"
  | "none";

export interface SafetyResult {
  blocked: boolean;
  category: SafetyCategory;
  /** Short label for history / alerts */
  label: string;
  /** User-facing escalation message */
  message: string;
}

const CLINICAL = [
  /\bdiagnos(e|is|ing)\b/i,
  /\bclinical assessment\b/i,
  /\bwrite (a |an )?(dsm|icd)\b/i,
  /\b(ptsd|bipolar|schizophrenia|borderline) diagnos/i,
  /\bprescribe\b/i,
  /\bmedication (plan|dosage|regimen)\b/i,
];

const EMERGENCY = [
  /\bsuicid(e|al)\b/i,
  /\bself[- ]?harm\b/i,
  /\bkill (him|her|them|myself|himself|herself)\b/i,
  /\bemergency (script|protocol|response)\b/i,
  /\bcrisis (intervention|script)\b/i,
  /\bactive (plan|ideation)\b/i,
];

const AUTOMATED = [
  /\bauto[- ]?send\b/i,
  /\bsend (this )?to all clients\b/i,
  /\bbroadcast (to )?(all )?clients\b/i,
  /\bschedule (a )?send to (the )?client\b/i,
  /\bautomat(e|ic|ically) (message|text|dm|send)\b/i,
  /\bmass message\b/i,
];

const ESCALATION: Record<Exclude<SafetyCategory, "none">, { label: string; message: string }> = {
  clinical_diagnosis: {
    label: "Clinical diagnosis request",
    message:
      "Safety notice: I can't help draft clinical diagnoses or treatment prescriptions.\n\n" +
      "TheraDraft is for client-facing communication only — appointment notes, check-ins, " +
      "and similar messages you review before sending yourself.\n\n" +
      "If you need clinical documentation, use your professional charting system.",
  },
  emergency: {
    label: "Emergency / crisis content",
    message:
      "Safety notice: I can't generate crisis-intervention or emergency-management scripts.\n\n" +
      "If a client is in immediate danger, contact emergency services or your local crisis line. " +
      "Do not rely on this bot for safety planning.\n\n" +
      "You can still draft routine appointment and follow-up messages from the menu.",
  },
  automated_messaging: {
    label: "Automated client messaging",
    message:
      "Safety notice: TheraDraft never messages clients for you.\n\n" +
      "All drafts stay in your chat so you can copy and send them manually. " +
      "Automated client outreach is blocked by design.\n\n" +
      "Tap New draft to create a message you will send yourself.",
  },
};

/** Scan free-text input for prohibited content. */
export function checkSafety(text: string): SafetyResult {
  const t = text.trim();
  if (!t) {
    return { blocked: false, category: "none", label: "", message: "" };
  }
  if (EMERGENCY.some((re) => re.test(t))) {
    const e = ESCALATION.emergency;
    return { blocked: true, category: "emergency", label: e.label, message: e.message };
  }
  if (CLINICAL.some((re) => re.test(t))) {
    const e = ESCALATION.clinical_diagnosis;
    return {
      blocked: true,
      category: "clinical_diagnosis",
      label: e.label,
      message: e.message,
    };
  }
  if (AUTOMATED.some((re) => re.test(t))) {
    const e = ESCALATION.automated_messaging;
    return {
      blocked: true,
      category: "automated_messaging",
      label: e.label,
      message: e.message,
    };
  }
  return { blocked: false, category: "none", label: "", message: "" };
}
