# Skill: SSO & Whitelisting Technical Questionnaire

## Template file
`resources/Client HiredScore SSO & Whitelisting Technical Questionnaire - June 8th 2026.docx`

## Purpose
Populates column 2 of the **Business Requirements** table under **"I. HiredScore Application Information"** (page 4) with the HiredScore SSO application endpoints for a given account. **No other part of the document is touched.**

---

## Trigger
Click **Generate Technical Pre-requisite Docs** while on the **Account Endpoint URLs** page in the portal.

Expected URL pattern:
```
https://internal-tools-0002.preprod.omcomcom.com/?account_id=<account>&environment=<preprod|production>
```

---

## What to extract

Look for a section titled **"SSO Endpoints"** on the portal page. It should list:

| Field to find | Label on page |
|---|---|
| **Entity ID URL** | "Entity id" or "Entity ID" |
| **ACS URL** | "ACS", "Assertion Consumer Service", or "Reply URL" |
| **Logout URL** | "Logout", "SLS", or "Single Logout Service" |

Only extract URLs for the **current environment** (preprod → staging URLs, production → production URLs).

Return as JSON:
```json
{
  "entity_id_url": "<full entity ID URL for current env, or empty string>",
  "acs_url": "<full ACS URL for current env, or empty string>",
  "logout_url": "<full logout URL for current env, or empty string>"
}
```

---

## How the document is filled

### Step 1 — Construct from account_id

All SSO URLs in the Business Requirements table follow a predictable pattern using `[Client_URL]` as a placeholder for `account_id`. The processor:

1. **Normalises split runs** — Word's grammar checker inserts `<w:proofErr>` elements that break `[Client_URL]` across multiple `<w:r>` runs. These are stitched back into a single contiguous `[Client_URL]` text node.

2. **Replaces at paragraph level** — after normalisation, `[Client_URL]` and the surrounding domain (`.preprod.hiredscore.com`) are still in *sibling* runs, never a single string. The processor iterates every `<w:p>` paragraph: if the paragraph contains `[Client_URL]` AND an env-specific domain marker, it replaces `[Client_URL]` within that paragraph only.

   | Environment | Domain markers checked in paragraph |
   |---|---|
   | preprod | `.preprod.hiredscore.com`, `cloud-preprod.hiredscore.com` |
   | production | `.app.hiredscore.com`, `cloud.hiredscore.com` |

This fills only the env-matching rows and leaves the other environment's `[Client_URL]` placeholders untouched. Running preprod first then production fills all rows into the **same output file**.

### Step 2 — Verify against portal

After construction, the processor compares each constructed URL against what the portal actually shows:
- Constructed entity_id (preprod): `https://{accountId}.preprod.hiredscore.com/{accountId}/saml_sp/metadata`
- Constructed acs (preprod): `https://{accountId}.preprod.hiredscore.com/{accountId}/saml_sp/acs`
- Constructed logout (preprod): `https://{accountId}.preprod.hiredscore.com/{accountId}/saml_sp/sls`

If the portal URL **differs** from the constructed one, the constructed URL is replaced with the portal URL.

---

## What gets filled

**Location:** Page 4 — table under **"I. HiredScore Application Information: Business Requirements"**, **column 2 only**.

Each cell in column 2 contains **two lines** — one for Staging and one for Production — both present in the same cell. Only the URL `[Client_URL]` placeholder within the env-matching line is replaced per run. The labels ("Staging:" / "Production:") and the other env's line are left untouched.

Example cell before any run (Application entity ID):
```
Staging:
https://[Client_URL].preprod.hiredscore.com/[Client_URL]/saml_sp/metadata
Production:
https://[Client_URL].app.hiredscore.com/[Client_URL]/saml_sp/metadata
```

After preprod run (only staging line updated):
```
Staging:
https://ptc.preprod.hiredscore.com/ptc/saml_sp/metadata
Production:
https://[Client_URL].app.hiredscore.com/[Client_URL]/saml_sp/metadata
```

After production run (accumulates into same file):
```
Staging:
https://ptc.preprod.hiredscore.com/ptc/saml_sp/metadata
Production:
https://ptc.app.hiredscore.com/ptc/saml_sp/metadata
```

| Row label | Column 2 staging pattern | Column 2 production pattern |
|---|---|---|
| Application entity ID | `[Client_URL].preprod.hiredscore.com/[Client_URL]/saml_sp/metadata` | `[Client_URL].app.hiredscore.com/[Client_URL]/saml_sp/metadata` |
| End-user SP initiated link | `cloud-preprod.hiredscore.com/[Client_URL]` | `cloud.hiredscore.com/[Client_URL]` |
| Sign-On URL | same as entity ID | same as entity ID |
| ACS URL (reply URL) | `[Client_URL].preprod.hiredscore.com/[Client_URL]/saml_sp/acs` | `[Client_URL].app.hiredscore.com/[Client_URL]/saml_sp/acs` |
| Logout URL | `[Client_URL].preprod.hiredscore.com/[Client_URL]/saml_sp/sls` | `[Client_URL].app.hiredscore.com/[Client_URL]/saml_sp/sls` |

---

## Strict scope — what is NOT changed

- No changes outside the Business Requirements table on page 4.
- Column 1 (row labels) is never modified.
- The other environment's rows are never touched in a single run.
- No changes to any other page, section, heading, or metadata.
- "Insert TIC Name" and "Insert TIC email Address" fields are intentionally left as-is.

---

## Output file
`{outputDir}/{accountId}/{baseName}-{accountId}.docx`

Example: `~/Desktop/TICDocs/ptc/Client-HiredScore-SSO---Whitelisting-Technical-Questionnaire-ptc.docx`

---

## Implementation notes
- Word's grammar checker splits `[Client_URL]` across `<w:r>` runs with `<w:proofErr>` elements. The processor normalises these before doing any replacement.
- The `[Client_URL]` placeholder in the template represents the `account_id` (subdomain and path segment).
- If the template is regenerated, verify the URL patterns in `fillSSO` in `server.js` still match the new template content.

---

## Validation (automatic, up to 3 attempts)

After filling, the processor verifies the output before saving:

**Check:** The env-specific domain (`{accountId}.preprod.hiredscore.com` for preprod, `{accountId}.app.hiredscore.com` for prod) must be present in the output document XML.

| Pass condition | Fail condition |
|---|---|
| Domain found verbatim in XML | `[Client_URL]` replacement didn't fire (XML pattern mismatch or unexpected split) |

On failure the processor retries the full extract → fill cycle up to **3 times total**. If all 3 attempts fail, the best-effort result is saved with a `validationWarning` in the response. For SSO, since filling is deterministic (not AI-driven), a repeated failure indicates the template XML structure has changed — re-inspect the split patterns in `fillSSO` in `server.js`.

