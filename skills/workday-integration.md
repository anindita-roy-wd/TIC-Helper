# Skill: Workday Integration Configuration Guide

## Template file
`resources/Client__HiredScore Workday Integration - Configuration Guide.docx`

## Purpose
Populates exactly one URL cell in the **"Prerequisite to be provided by HiredScore"** table on page 1 with the appropriate HiredScore endpoint URL. **No other part of the document is modified.**

---

## Trigger
Click **Generate Endpoint Doc** while on the **Account Endpoint URLs** page in the portal.

Expected URL pattern:
```
https://internal-tools-0002.preprod.omcomcom.com/?account_id=<account>&environment=<preprod|production>
```

---

## What to extract

Look for the **"Generated Endpoints"** section on the portal page, then open the **"Integration Endpoints"** subsection. Extract the **"Integration events endpoint"** URL — that is the only URL that goes into the Workday doc.

| Field to find | Label on page | Maps to |
|---|---|---|
| **First URL in the Integration Endpoints list** | First `https://` URL under "Integration Endpoints" | `sandbox_url` (preprod) or `production_url` (prod) |

Return as JSON:
```json
{
  "sandbox_url": "<Integration events endpoint URL when on preprod page, or empty string>",
  "production_url": "<Integration events endpoint URL when on prod page, or empty string>"
}
```

The environment is determined by the `environment` URL param (`preprod` → `sandbox_url`, `production` → `production_url`). Only the **first URL** in the list is extracted — the other URLs (export dispatcher, status history, etc.) are ignored.

---

## What gets filled in the document

**Location:** Page 1 — table under **"Prerequisite to be provided by HiredScore:"**, column "HiredScore Endpoint URL".

One cell is injected per run, based on environment:

| Environment | paraId | Row label | Value |
|---|---|---|---|
| preprod | `0C016F5A` | Sandbox / Implementation | `sandbox_url` from portal |
| production | `625B4417` | Production | `production_url` from portal |

**Environment rule:**
- `environment=preprod` → fill the **sandbox** cell (paraId `0C016F5A`) only.
- `environment=production` → fill the **production** cell (paraId `625B4417`) only.

Running on preprod first then prod fills both cells into the **same output file**.

---

## Strict scope — what is NOT changed

- No changes outside the page 1 prerequisite table.
- The document title is not modified.
- Column 1 ("Limited to Environment" labels) is never touched.
- No global placeholder replacement anywhere in this document.
- No changes to any other page, section, heading, or metadata.

---

## Output file
`{outputDir}/{accountId}/{baseName}-{accountId}.docx`

Example: `~/Desktop/TICDocs/ptc/HiredScore-Workday-Integration-Configuration-Guide-ptc.docx`

---

## Refinement notes
- If the portal page does not label sandbox vs production clearly, infer from the URL hostname: `preprod`/`staging` = sandbox, `app`/`production` = production.
- If the template is regenerated, the paraIds will change. Re-inspect the Word XML and update `WORKDAY_SANDBOX_PARA_ID` / `WORKDAY_PRODUCTION_PARA_ID` in `constants.js`.

---

## Validation (automatic, up to 3 attempts)

After filling, the processor verifies the output before saving:

**Check:** The extracted URL (`sandbox_url` or `production_url`) must be present as a literal string in the output document XML.

| Pass condition | Fail condition |
|---|---|
| URL found verbatim in XML | AI returned empty string, or paraId regex didn't match |

On failure the processor retries the full extract → fill cycle up to **3 times total**. If all 3 attempts fail, the best-effort result is saved with a `validationWarning` in the response. Check the server logs for the specific failure reason.
