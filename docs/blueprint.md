# TheraDraft - Therapist Message Assistant — Bot specification

**Archetype:** workflow

**Voice:** professional and concise — write every user-facing message, button label, error, and empty state in this voice.

A Telegram bot for therapists to draft, edit, and manage client-facing messages with AI assistance. Provides templates, tone/length presets, draft storage, and conversation history while maintaining ethical transparency and manual client communication control.

> This is the complete contract for the bot. Implement EVERY entry point, flow, feature, integration, and edge case below. The completeness review checks the bot against this document after each build pass.

## Primary audience

- Therapist
- Private practice owner

## Success criteria

- Therapist creates and manages 10+ client messages/week using AI-assisted drafting

## Entry points

Every feature must be reachable from the bot's command/button surface (button-first; only /start and /help are slash commands).

- **/start** (command, actor: user, command: /start) — Open main menu with available actions
- **New draft** (button, actor: user, callback: draft:new) — Start new message creation flow with purpose selection
  - inputs: client name, message purpose, tone preset
  - outputs: 3 draft options with edit/regenerate buttons
- **Use template** (button, actor: user, callback: template:select) — Select from 8 pre-defined message templates
  - inputs: template type, client variables
  - outputs: Template preview with customization options

## Flows

### Message creation
_Trigger:_ /start

1. Select purpose
2. Choose tone/length
3. Generate drafts
4. Edit/Regenerate
5. Save/Copy

_Data touched:_ client profile, draft message

### Template management
_Trigger:_ template:select

1. Show template list
2. Display template with variables
3. Allow customization
4. Save as new template

_Data touched:_ template

### Safety escalation
_Trigger:_ sensitive content request

1. Detect prohibited content
2. Show escalation template
3. Block generation

_Data touched:_ conversation history

## Data entities

Durable data (must survive a restart) uses the toolkit's persistent store, never in-memory maps.

- **Client profile** _(retention: persistent)_ — Client information with pseudonym option
  - fields: name, pseudonym, contact notes
- **Draft message** _(retention: persistent)_ — Generated and saved message content
  - fields: content, tone, length, tags, client_id
- **Template** _(retention: persistent)_ — Reusable message templates with variables
  - fields: purpose, content, variables
- **Conversation history** _(retention: persistent)_ — Record of generated drafts and sent messages
  - fields: timestamp, draft_id, client_id

## Integrations

- **Telegram** (required) — Bot API messaging
Call external APIs against their real contract (correct endpoints, ids, params); credentials from env. Do not fake responses.

## Owner controls

- Create/edit templates
- Manage client profiles
- Save/delete drafts
- Enable/disable AI footer
- Export data

## Notifications

- Safety alert when prohibited content detected
- Data export confirmation

## Permissions & privacy

- All data private to owner
- No client messaging automation
- Data exportability required by law

## Edge cases

- Requests for clinical diagnosis
- Emergency management queries
- Automated client messaging attempts

## Required tests

- End-to-end message creation flow
- Template customization validation
- Safety escalation scenarios
- Data export/import workflow

## Assumptions

- Single-owner usage model
- English as default language
- Manual client messaging required
