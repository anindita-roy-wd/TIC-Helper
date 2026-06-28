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

### Generate Endpoint Doc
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
All `[ACCOUNT]` placeholders replaced with `account_id`.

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

> **If you regenerate a template** from scratch, the `paraId` values will change. Re-inspect the XML and update the relevant constants.

---

## Troubleshooting

| Error | Fix |
|---|---|
| `Server not running` (red dot in panel) | Run `npm start` in the `tic-helper` directory |
| `crypto is not defined` | Node < 19 — upgrade to Node ≥ 22.13 |
| `Default local agent storage requires node:sqlite` | Node < 22.13 — upgrade to Node ≥ 22.13 |
| `check your API key` | Open ⚙ Settings, re-enter your Cursor API key |
| Output file not updating | Make sure the filename matches — it's `{baseName}-{accountId}.docx` in the output folder |
