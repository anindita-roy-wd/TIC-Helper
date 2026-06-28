import { homedir } from "os";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

// ── Server ────────────────────────────────────────────────────────────────
export const PORT = 3131;

// ── Paths ─────────────────────────────────────────────────────────────────
export const RESOURCES_DIR    = join(__dirname, "resources");
export const SKILLS_DIR       = join(__dirname, "skills");
export const DEFAULT_OUTPUT_DIR = join(homedir(), "Desktop", "TICDocs");
export const AGENT_STORE_DIR  = join(homedir(), ".tic-helper", "agent-store");
export const PUBLIC_DIR       = join(__dirname, "public");

// ── Cursor SDK ────────────────────────────────────────────────────────────
export const AGENT_MODEL = "composer-2.5";

// ── Workday Integration template — paraIds of the empty URL cells ─────────
// These match the specific .docx template in resources/.
// If the template is ever regenerated, update these values.
export const WORKDAY_SANDBOX_PARA_ID    = "0C016F5A";
export const WORKDAY_PRODUCTION_PARA_ID = "625B4417";

// Unique fragment used to detect the Workday template by its XML content
export const WORKDAY_TEMPLATE_SIGNATURE = `w14:paraId="${WORKDAY_SANDBOX_PARA_ID}"`;

// ── Template placeholder patterns ─────────────────────────────────────────
export const PLACEHOLDER_ACCOUNT = "[ACCOUNT]";

// ── Filename helpers ──────────────────────────────────────────────────────
// Prefixes stripped from template filenames when building output names
export const FILENAME_STRIP_PREFIXES = /^(Client__|[0-9]+\s)/i;

// ── SSO & Whitelisting Questionnaire template ─────────────────────────────
// Detection: by filename (contains "sso" or "whitelisting") — paraId signatures
// are NOT reliable across templates (sequential IDs collide between docs).
export const SSO_TEMPLATE_SIGNATURE = 'w14:paraId="00000057"';

// Maps field name → paraId for each environment.
// Fields with a url value: inject extracted URL verbatim.
// Fields with account_id: replace [Client_URL] with account_id.
export const SSO_STAGING_PARA_MAP = {
  entity_id: { paraId: "00000057", fill: "extracted_url" },
  sp_link:   { paraId: "0000005C", fill: "account_id"    }, // not on portal — constructed
  sign_on:   { paraId: "0000005F", fill: "extracted_url" }, // same as entity_id
  acs:       { paraId: "00000062", fill: "extracted_url" },
  logout:    { paraId: "00000065", fill: "extracted_url" },
};
export const SSO_PRODUCTION_PARA_MAP = {
  entity_id: { paraId: "00000058", fill: "extracted_url" },
  sp_link:   { paraId: "0000005D", fill: "account_id"    },
  sign_on:   { paraId: "00000060", fill: "extracted_url" },
  acs:       { paraId: "00000063", fill: "extracted_url" },
  logout:    { paraId: "00000066", fill: "extracted_url" },
};

// ── MS Teams Configuration Guide template ────────────────────────────────
export const TEAMS_TEMPLATE_SIGNATURE  = 'w14:paraId="00000078"';
export const TEAMS_STAGING_PARA_ID     = "00000078";
export const TEAMS_PRODUCTION_PARA_ID  = "00000079";

// ── Template → Skill mapping ──────────────────────────────────────────────
// Maps each template's detection signature to its human/AI-readable skill file.
// Used to load extraction instructions at runtime and tie docs to their prompts.
export const TEMPLATE_SKILLS = [
  {
    name:      "Workday Integration Configuration Guide",
    signature: WORKDAY_TEMPLATE_SIGNATURE,
    skill:     join(SKILLS_DIR, "workday-integration.md"),
    template:  "Client__HiredScore Workday Integration - Configuration Guide.docx",
  },
  {
    name:      "SSO & Whitelisting Technical Questionnaire",
    signature: SSO_TEMPLATE_SIGNATURE,
    skill:     join(SKILLS_DIR, "sso-questionnaire.md"),
    template:  "Client HiredScore SSO & Whitelisting Technical Questionnaire - June 8th 2026.docx",
  },
  {
    name:      "MS Teams Solutions Configuration Guide",
    signature: TEAMS_TEMPLATE_SIGNATURE,
    skill:     join(SKILLS_DIR, "ms-teams-guide.md"),
    template:  "07 HiredScore MS Teams Solutions Configuration Guide  - HM__TA - July 2025 .docx",
  },
];
