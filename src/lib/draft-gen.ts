/**
 * Deterministic draft generator — composes 3 client-facing options from
 * purpose, tone, length, and client name. Real composition, not canned samples.
 */

export const PURPOSES = [
  { id: "reminder", label: "Appointment reminder" },
  { id: "followup", label: "Follow-up" },
  { id: "reschedule", label: "Reschedule" },
  { id: "checkin", label: "Check-in" },
  { id: "boundary", label: "Boundary setting" },
  { id: "welcome", label: "Welcome / intake" },
  { id: "cancel", label: "Cancellation" },
  { id: "custom", label: "Custom note" },
] as const;

export const TONES = [
  { id: "warm", label: "Warm" },
  { id: "neutral", label: "Neutral" },
  { id: "formal", label: "Formal" },
  { id: "supportive", label: "Supportive" },
] as const;

export const LENGTHS = [
  { id: "short", label: "Short" },
  { id: "medium", label: "Medium" },
  { id: "long", label: "Long" },
] as const;

export type PurposeId = (typeof PURPOSES)[number]["id"];
export type ToneId = (typeof TONES)[number]["id"];
export type LengthId = (typeof LENGTHS)[number]["id"];

export interface DraftGenInput {
  clientName: string;
  purpose: PurposeId;
  tone: ToneId;
  length: LengthId;
  /** Optional free-text context (custom note, extra detail). */
  context?: string;
  /** When true, append AI transparency footer. */
  aiFooter?: boolean;
}

const FOOTER = "\n\n— Drafted with TheraDraft (review before sending)";

function greeting(tone: ToneId, name: string): string {
  switch (tone) {
    case "formal":
      return `Dear ${name},`;
    case "warm":
      return `Hi ${name},`;
    case "supportive":
      return `Hello ${name},`;
    default:
      return `Hi ${name},`;
  }
}

function closing(tone: ToneId): string {
  switch (tone) {
    case "formal":
      return "Kind regards";
    case "warm":
      return "Warmly";
    case "supportive":
      return "Take care";
    default:
      return "Best regards";
  }
}

type BodyVariant = { short: string; medium: string; long: string };

function purposeBodies(purpose: PurposeId, context?: string): BodyVariant[] {
  const note = context?.trim();
  switch (purpose) {
    case "reminder":
      return [
        {
          short: "a quick reminder about your upcoming appointment. Please let me know if you need to change it.",
          medium:
            "a reminder of your upcoming appointment. If the time no longer works, reply and we can find another slot.",
          long:
            "a friendly reminder of your upcoming appointment. Please arrive a few minutes early if you can. " +
            "If you need to reschedule or cancel, reply to this message and we'll sort out a new time.",
        },
        {
          short: "your appointment is coming up soon. Reply if anything has changed.",
          medium:
            "your appointment is approaching. I look forward to seeing you — reply if you need to adjust the time.",
          long:
            "I wanted to confirm your appointment is still in the diary. Looking forward to our session. " +
            "If travel, childcare, or another conflict comes up, just reply and we will reschedule.",
        },
        {
          short: "checking that our scheduled session still works for you.",
          medium:
            "checking in to confirm our scheduled session. A short reply is enough if plans have changed.",
          long:
            "just confirming our scheduled session. Your time is reserved. " +
            "If you cannot make it, please let me know as soon as you can so the slot can be offered to someone else if needed.",
        },
      ];
    case "followup":
      return [
        {
          short: "checking in after our last session. How have things been?",
          medium:
            "I wanted to check in after our last session. How have things been going for you since we met?",
          long:
            "I wanted to follow up after our last session. You've had some time to sit with what we discussed. " +
            "How have things been landing for you? Share only what feels useful.",
        },
        {
          short: "following up on our recent conversation. No pressure to reply in depth.",
          medium:
            "following up on our recent conversation. There's no need for a long reply — a brief update is welcome.",
          long:
            "following up on themes from our recent conversation. Take this at your own pace. " +
            "If something has shifted, or if you'd like to note a focus for next time, feel free to reply.",
        },
        {
          short: "hoping the time since our session has been steady for you.",
          medium:
            "hoping the time since our session has been manageable. Reach out if anything urgent comes up before we meet again.",
          long:
            "hoping the stretch since our session has been manageable. " +
            "If something difficult has come up and you want to flag it before our next meeting, a short note is fine.",
        },
      ];
    case "reschedule":
      return [
        {
          short: "I need to reschedule our appointment. Could we find another time?",
          medium:
            "I need to reschedule our upcoming appointment. Could you share a few times that work better for you?",
          long:
            "I need to reschedule our upcoming appointment due to a change in my schedule. " +
            "Could you share a few alternative times that work for you? I'll confirm as soon as I can.",
        },
        {
          short: "can we move our session to another day?",
          medium:
            "would it be possible to move our session to another day? Happy to work around your availability.",
          long:
            "would it be possible to move our session? I want to keep continuity and will offer the next available slots. " +
            "Please reply with what suits you best.",
        },
        {
          short: "our current appointment time needs to change. What else works for you?",
          medium:
            "our current appointment time needs to change. Let me know what else works over the next week.",
          long:
            "our current appointment time needs to change on my end. " +
            "Please let me know what else works for you over the next week, including mornings or later slots if those are easier.",
        },
      ];
    case "checkin":
      return [
        {
          short: "a brief check-in — how are you doing this week?",
          medium:
            "a brief check-in between sessions. How are you doing this week? Reply only if you want to.",
          long:
            "a brief check-in between sessions. How are you doing this week? " +
            "There's no obligation to reply in detail — even a word or two is enough if you find it helpful.",
        },
        {
          short: "thinking of you and hoping things feel steady.",
          medium:
            "thinking of you between sessions and hoping things feel reasonably steady. Reach out if you need to.",
          long:
            "thinking of you between sessions. Hoping things feel reasonably steady. " +
            "If something has been hard and you want it on our radar for next time, a short note works well.",
        },
        {
          short: "just touching base before we meet again.",
          medium:
            "just touching base before we meet again. Anything you'd like us to prioritise next time?",
          long:
            "just touching base before we meet again. " +
            "If there's a topic you'd like us to prioritise, send a line and I'll hold space for it in our next session.",
        },
      ];
    case "boundary":
      return [
        {
          short: "I need to clarify our communication outside sessions. We'll keep contact to scheduled times unless we agree otherwise.",
          medium:
            "I need to clarify how we handle contact outside sessions. Please use our agreed channels for non-urgent matters, and emergency services if you are in danger.",
          long:
            "I need to clarify how we handle contact outside sessions so the work stays safe and clear. " +
            "Please use our agreed channels for non-urgent matters between sessions. " +
            "If you are in immediate danger, contact emergency services or a crisis line.",
        },
        {
          short: "a quick note on availability: I respond to messages during business hours on session days.",
          medium:
            "a quick note on availability. I typically respond to messages during business hours on session days, not in real time.",
          long:
            "a quick note on availability so expectations stay clear. " +
            "I typically respond to messages during business hours on session days, and I do not provide real-time crisis support by message. " +
            "We'll review anything important at our next session.",
        },
        {
          short: "to keep our work focused, please bring non-urgent items to the next session rather than by message.",
          medium:
            "to keep our work focused, please bring non-urgent items to the next session when you can, rather than by extended messaging.",
          long:
            "to keep our work focused and sustainable, please bring non-urgent items to the next session when you can. " +
            "Short practical messages (scheduling, running late) are welcome; longer process work belongs in session.",
        },
      ];
    case "welcome":
      return [
        {
          short: "welcome. I'm glad you're here — I look forward to our first session.",
          medium:
            "welcome. I'm glad you've taken this step. I look forward to meeting you at our first session.",
          long:
            "welcome. I'm glad you've taken this step. " +
            "Our first session is a chance to get to know each other, clarify goals, and answer practical questions. " +
            "Please arrive a few minutes early if you can.",
        },
        {
          short: "thank you for reaching out. Your intake is received and I'll see you at our first appointment.",
          medium:
            "thank you for reaching out. Your intake information is received. I look forward to our first appointment.",
          long:
            "thank you for reaching out. Your intake information is received. " +
            "Please bring any questions about confidentiality, fees, or the process — we'll cover them together at the start.",
        },
        {
          short: "you're booked for an initial session. Feel free to note anything you want us to cover first.",
          medium:
            "you're booked for an initial session. If there's anything you want us to cover first, a short note is welcome.",
          long:
            "you're booked for an initial session. " +
            "If there's anything you want us to cover first, or any access needs I should know about, a short note before we meet is welcome.",
        },
      ];
    case "cancel":
      return [
        {
          short: "I need to cancel our upcoming appointment. Please reply when you're ready to rebook.",
          medium:
            "I need to cancel our upcoming appointment. I'm sorry for the inconvenience — reply when you're ready to rebook.",
          long:
            "I need to cancel our upcoming appointment. I'm sorry for the inconvenience. " +
            "Please reply when you're ready to rebook and I'll offer the next available times.",
        },
        {
          short: "our scheduled session will not go ahead as planned. Let's find a new time when you're free.",
          medium:
            "our scheduled session will not go ahead as planned. Let's find a new time when it suits you.",
          long:
            "our scheduled session will not go ahead as planned. " +
            "I want to keep continuity, so please share a few times that work and I'll confirm as soon as possible.",
        },
        {
          short: "I'm cancelling our appointment. Reach out when you'd like to reschedule.",
          medium:
            "I'm cancelling our appointment. Reach out whenever you'd like to reschedule — no pressure on timing.",
          long:
            "I'm cancelling our appointment. Reach out whenever you'd like to reschedule. " +
            "There's no pressure on timing; your place in the diary can be arranged when you're ready.",
        },
      ];
    case "custom":
    default: {
      const core = note || "I wanted to share a brief note with you.";
      return [
        {
          short: core,
          medium: `${core} Please reply if you'd like to discuss this further.`,
          long: `${core} Please reply if you'd like to discuss this further in our next session or sooner if needed.`,
        },
        {
          short: `a short note: ${core}`,
          medium: `a short note for you: ${core} Happy to talk this through next time we meet.`,
          long: `a short note for you: ${core} Happy to talk this through next time we meet, or by reply if a quick clarification helps.`,
        },
        {
          short: core,
          medium: `${core} Looking forward to continuing our work together.`,
          long: `${core} Looking forward to continuing our work together. Bring any questions that come up to our next session.`,
        },
      ];
    }
  }
}

function pickLength(v: BodyVariant, length: LengthId): string {
  return v[length];
}

function composeOne(
  input: DraftGenInput,
  body: string,
): string {
  const g = greeting(input.tone, input.clientName);
  const c = closing(input.tone);
  // Capitalize first letter of body fragment when it continues after greeting
  const bodyText = body.charAt(0).toUpperCase() + body.slice(1);
  let text = `${g}\n\n${bodyText}\n\n${c}`;
  if (input.aiFooter) text += FOOTER;
  return text;
}

/** Generate exactly 3 draft options. */
export function generateDraftOptions(input: DraftGenInput): string[] {
  const variants = purposeBodies(input.purpose, input.context);
  return variants.slice(0, 3).map((v) => composeOne(input, pickLength(v, input.length)));
}

export function purposeLabel(id: string): string {
  return PURPOSES.find((p) => p.id === id)?.label ?? id;
}

export function toneLabel(id: string): string {
  return TONES.find((t) => t.id === id)?.label ?? id;
}

export function lengthLabel(id: string): string {
  return LENGTHS.find((l) => l.id === id)?.label ?? id;
}

export const AI_FOOTER_TEXT = FOOTER.trim();
