# Skill: MS Teams Solutions Configuration Guide

## Template file
`resources/07 HiredScore MS Teams Solutions Configuration Guide  - HM__TA - July 2025 .docx`

## Purpose
Populates exactly two redirect URLs in the Azure App Registration section of the MS Teams configuration guide. **No other changes are made to this document.**

---

## Trigger
Click **Generate Endpoint Doc** while on the **Account Endpoint URLs** page in the portal.

Expected URL pattern:
```
https://internal-tools-0002.preprod.omcomcom.com/?account_id=<account>&environment=<preprod|production>
```

---

## Data source

Look for the **HM<>TA Endpoints** section on the portal page. It contains a single line labelled `Hm<>ta:` with one URL. The AI extracts this URL and the environment flag determines which cell it fills:

```
Hm<>ta: https://{account_id}.ms-auth.preprod.hiredscore.com/ms-auth
```

Return as JSON:
```json
{
  "teams_url": "<the URL after the Hm<>ta: label, or empty string>"
}
```

If the URL is not found, the corresponding cell is left unchanged.

---

## What gets filled in the document

**Location:** Page 7 — **Azure App Registration — Backend Access** section.

Two URL cells are injected, one per environment run:

| Row | paraId | Injected value |
|---|---|---|
| Staging | `00000078` | `Staging: https://{account_id}.ms-auth.preprod.hiredscore.com/ms-auth` |
| Production | `00000079` | `Production: https://{account_id}.ms-auth.service.hiredscore.com/ms-auth` |

**Environment rule:**
- `environment=preprod` → fill **staging** cell (paraId `00000078`) only.
- `environment=production` → fill **production** cell (paraId `00000079`) only.

Running on preprod first then prod fills both cells into the **same output file**.

---

## Strict scope — what is NOT changed

- No global `[ACCOUNT]` replacement anywhere in this document.
- No changes to any other paragraphs, tables, headings, or metadata.
- Only the two paraIds above are ever written.

---

## Output file
`{outputDir}/{accountId}/{baseName}-{accountId}.docx`

Example: `~/Desktop/TICDocs/ptc/HiredScore-MS-Teams-Solutions-Configuration-Guide-HM-TA-July-2025-ptc.docx`

---

## Refinement notes
- If the ms-auth URL pattern changes, update the `fillTeams` function in `server.js`.
- If the template is regenerated from scratch, the paraIds `00000078` / `00000079` will change. Re-inspect the Word XML and update `TEAMS_STAGING_PARA_ID` / `TEAMS_PRODUCTION_PARA_ID` in `constants.js`.

---

## Validation (automatic, up to 3 attempts)

After filling, the processor verifies the output before saving:

**Check:** The extracted `teams_url` must be present as a literal string in the output document XML.

| Pass condition | Fail condition |
|---|---|
| URL found verbatim in XML | AI returned empty string, or paraId regex didn't match |

On failure the processor retries the full extract → fill cycle up to **3 times total**. If all 3 attempts fail, the best-effort result is saved with a `validationWarning` in the response. Check the server logs for the specific failure reason.
