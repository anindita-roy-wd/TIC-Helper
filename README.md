# TIC Helper

A local tool for Technical Integration Consultants. It injects a floating panel into any portal page via a bookmarklet and uses the Cursor AI SDK to extract data and populate pre-built Word document templates.

---

## Prerequisites

| Requirement | Version | Notes |
|---|---|---|
| **Node.js** | ≥ 22.13 | Required for `@cursor/sdk`. Check: `node -v` |
| **npm** | ≥ 9 | Bundled with Node |
| **Cursor API key** | — | Get from [Cursor Settings → API Keys](https://cursor.sh) |
| **Word templates** | — | Place `.docx` files in `resources/` (see below) |

> **Node version manager:** If you use `asdf`, run `asdf install nodejs 22.13.0 && asdf global nodejs 22.13.0 && exec $SHELL` to upgrade.

---

## Project structure

```
tic-helper/
├── server.js          # Express server — the brain of the tool
├── constants.js       # All hardcoded values (ports, paraIds, paths)
├── package.json
├── public/
│   └── inject.js      # Bookmarklet UI script (served by the server)
├── skills/            # Per-template extraction instructions
│   ├── workday-integration.md
│   ├── sso-questionnaire.md
│   └── ms-teams-guide.md
└── resources/         # Word template files (not committed — add your own)
    ├── Client__HiredScore Workday Integration - Configuration Guide.docx
    ├── Client HiredScore SSO & Whitelisting Technical Questionnaire - ....docx
    └── 07 HiredScore MS Teams Solutions Configuration Guide - ....docx
```

---

## First-time setup

```bash
# 1. Install dependencies
cd tic-helper
npm install

# 2. Add your Word templates
#    Copy your .docx files into resources/
cp /path/to/your/templates/*.docx resources/

# 3. Start the server
npm start
```

The server starts on **http://localhost:3131**.

---

## Installing the bookmarklet

1. With the server running, open **http://localhost:3131** in Chrome.
2. You will see a page with a **"TIC Helper"** bookmark link.
3. Drag that link to your **bookmarks bar** (or right-click → Add to bookmarks).

That's it — you only need to do this once.

---

## Daily usage

1. **Start the server** (if not already running):
   ```bash
   cd tic-helper && npm start
   ```
2. Navigate to the portal page you want to work with (e.g. the Account Endpoint URLs page).
3. Click the **TIC Helper** bookmark in your bookmarks bar. A floating panel appears in the bottom-right corner.
4. Open **⚙ Settings** and enter:
   - Your **Cursor API key**
   - The companion **port** (default: `3131`)
   - The **output folder** where generated files should be saved (default: `~/Desktop/TICDocs`)
   - Click **Save settings**
5. Use the built-in commands:

### Generate Technical Pre-requisite Docs
Extracts endpoint URLs from the current portal page and populates all Word templates in `resources/`. One click, no config needed.

- The **account ID** and **environment** are read automatically from the URL (`?account_id=...&environment=...`).
- Files are saved to the configured output folder as `{TemplateName}-{accountId}.docx`.
- **Run on preprod first, then prod** — both runs update the *same* output file, so sandbox and production URLs accumulate in one document.

### Summarise page
Generates a Markdown summary of the current page, saves it to the output folder, and opens a rendered preview in a new browser tab.

### Custom commands
Type any instruction in the text box and click **Run**, or save it as a named command for reuse.

---

## Output files

| Template | Output filename |
|---|---|
| `Client__HiredScore Workday Integration - Configuration Guide.docx` | `HiredScore-Workday-Integration-Configuration-Guide-{accountId}.docx` |
| `Client HiredScore SSO & Whitelisting Technical Questionnaire - ....docx` | `HiredScore-SSO---Whitelisting-Technical-Questionnaire-...-{accountId}.docx` |
| `07 HiredScore MS Teams Solutions Configuration Guide - ....docx` | `HiredScore-MS-Teams-Solutions-Configuration-Guide-...-{accountId}.docx` |

Files are written to `~/Desktop/TICDocs/` by default. You can change this in ⚙ Settings.

---

## What gets filled per template

### Workday Integration Guide
| Environment | What gets filled |
|---|---|
| preprod | Sandbox/Implementation endpoint URL |
| production | Production endpoint URL |

### SSO & Whitelisting Questionnaire
| Field | Source |
|---|---|
| Application entity ID | Extracted from portal "SSO Endpoints" section |
| Sign-On URL | Same as entity ID |
| ACS URL | Extracted from portal "SSO Endpoints" section |
| Logout URL | Extracted from portal "SSO Endpoints" section |
| End-user SP initiated link | Constructed from `account_id` |

Run **preprod** page first → staging rows filled. Run **prod** page next → production rows filled in the same file.

### MS Teams Configuration Guide
| Environment | What gets filled |
|---|---|
| preprod | Staging ms-auth URL (extracted from "HM<>TA Endpoints" section) |
| production | Production ms-auth URL (extracted from "HM<>TA Endpoints" section) |

---

## Configuration (`constants.js`)

All hardcoded values live in `constants.js`. Key settings:

| Constant | Default | Purpose |
|---|---|---|
| `PORT` | `3131` | Server port |
| `DEFAULT_OUTPUT_DIR` | `~/Desktop/TICDocs` | Where docs are saved |
| `AGENT_MODEL` | `composer-2.5` | Cursor SDK model |
| `WORKDAY_SANDBOX_PARA_ID` | `0C016F5A` | paraId of sandbox cell in Workday doc |
| `WORKDAY_PRODUCTION_PARA_ID` | `625B4417` | paraId of production cell in Workday doc |
| `SSO_STAGING_PARA_MAP` | — | paraId → field mapping for SSO staging rows |
| `SSO_PRODUCTION_PARA_MAP` | — | paraId → field mapping for SSO production rows |
| `TEAMS_STAGING_PARA_ID` | `00000078` | paraId of staging ms-auth cell in Teams doc |
| `TEAMS_PRODUCTION_PARA_ID` | `00000079` | paraId of production ms-auth cell in Teams doc |
| `TEMPLATE_SKILLS` | — | Maps each template's detection signature to its skill file |

> **If you regenerate a template** from scratch, the `paraId` values will change. Re-inspect the XML and update the relevant constants.

---

## Adding a new document template

Follow these steps every time you want TIC Helper to populate a new `.docx` file.

### Step 1 — Add the template file

Drop the `.docx` into `resources/`. The server picks up all `.docx` files in that folder automatically on the next run — no code change needed for discovery.

### Step 2 — Inspect the Word XML to find target paraIds

Run this in the project root to extract the XML and find the paragraphs you want to fill:

```bash
node --input-type=module <<'EOF'
import PizZip from "pizzip";
import { readFileSync, writeFileSync } from "fs";
const buf = readFileSync("resources/YOUR_TEMPLATE.docx");
const zip = new PizZip(buf);
writeFileSync("/tmp/doc.xml", zip.files["word/document.xml"].asText());
console.log("Written to /tmp/doc.xml");
EOF
```

Open `/tmp/doc.xml` and search for the placeholder text (e.g. `[ACCOUNT]`, `[Client_URL]`, or an empty cell near a known label). Note the `w14:paraId` attribute on the enclosing `<w:p>` element — that's your target ID.

### Step 3 — Add constants

Open `constants.js` and add a block for the new template:

```js
// ── Your New Template ─────────────────────────────────────────────────────
export const NEW_TEMPLATE_SIGNATURE    = 'w14:paraId="XXXXXXXX"'; // any unique paraId from this doc
export const NEW_TEMPLATE_STAGING_ID   = "XXXXXXXX";              // paraId to fill on preprod
export const NEW_TEMPLATE_PRODUCTION_ID = "YYYYYYYY";             // paraId to fill on prod
```

Then add an entry to the `TEMPLATE_SKILLS` array at the bottom of `constants.js`:

```js
{
  name:      "Your New Template Name",
  signature: NEW_TEMPLATE_SIGNATURE,
  skill:     join(SKILLS_DIR, "your-new-template.md"),
  template:  "YOUR_TEMPLATE.docx",
},
```

### Step 4 — Add filling logic to `server.js`

Inside the per-template `for` loop in the `/extract-docx` endpoint, add a detection block after the existing ones:

```js
// ── Your New Template ─────────────────────────────────────────────────────
const isNewTemplate = docXml.includes(NEW_TEMPLATE_SIGNATURE);
if (isNewTemplate) {
  const paraId = isProd ? NEW_TEMPLATE_PRODUCTION_ID : NEW_TEMPLATE_STAGING_ID;
  const prefix = isProd ? "Production: " : "Staging: ";
  const url    = extracted.your_field || "";           // from AI extraction below
  if (url) docXml = injectUrlInParagraph(docXml, paraId, prefix, url);
}
```

If the new template needs data extracted by AI, also add a line to the extraction prompt in the same file:

```
4. Your new section (look for "Section Name" on the page):
   - your_field: description of what to extract
```

And add `"your_field": ""` to the JSON response template in the prompt.

### Step 5 — Write the skill file

Create `skills/your-new-template.md` using the same structure as the existing skills:

```
# Skill: Your New Template Name
## Template file
## Purpose
## Trigger
## What to extract
## What gets filled in the document  ← include location, paraIds, env rule
## Strict scope — what is NOT changed
## Output file
## Refinement notes
```

Use one of the existing skill files in `skills/` as a reference.

---

## Troubleshooting

| Error | Fix |
|---|---|
| `Server not running` (red dot in panel) | Run `npm start` in the `tic-helper` directory |
| `crypto is not defined` | Node < 19 — upgrade to Node ≥ 22.13 |
| `Default local agent storage requires node:sqlite` | Node < 22.13 — upgrade to Node ≥ 22.13 |
| `check your API key` | Open ⚙ Settings, re-enter your Cursor API key |
| Output file not updating | Make sure the filename matches — it's `{baseName}-{accountId}.docx` in the output folder |
