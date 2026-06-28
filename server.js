import express from "express";
import { Agent, CursorAgentError, JsonlLocalAgentStore } from "@cursor/sdk";
import { execSync } from "child_process";
import { writeFileSync, readFileSync, mkdirSync, readdirSync, existsSync } from "fs";
import { join, dirname } from "path";
import { homedir } from "os";
import { fileURLToPath } from "url";
import { webcrypto } from "crypto";
import PizZip from "pizzip";
import {
  PORT,
  RESOURCES_DIR,
  DEFAULT_OUTPUT_DIR,
  AGENT_STORE_DIR,
  PUBLIC_DIR,
  AGENT_MODEL,
  WORKDAY_SANDBOX_PARA_ID,
  WORKDAY_PRODUCTION_PARA_ID,
  WORKDAY_TEMPLATE_SIGNATURE,
  PLACEHOLDER_ACCOUNT,
  FILENAME_STRIP_PREFIXES,
  TEAMS_STAGING_PARA_ID,
  TEAMS_PRODUCTION_PARA_ID,
  TEMPLATE_SKILLS,
} from "./constants.js";

// Polyfill global crypto for Node < 19
if (!globalThis.crypto) globalThis.crypto = webcrypto;

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(express.json({ limit: "2mb" }));
app.use(express.static(PUBLIC_DIR));

// Allow requests from portal pages (bookmarklet cross-origin calls)
app.use((_req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin",  "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  next();
});
app.options("*", (_req, res) => res.sendStatus(204));

// Use JSONL store so Node < 22.13 (no built-in sqlite) works fine
mkdirSync(AGENT_STORE_DIR, { recursive: true });
const localStore = new JsonlLocalAgentStore(AGENT_STORE_DIR);

// In-memory preview store {id -> html}
const previews = new Map();

// ── Setup page ──────────────────────────────────────────────────────────────
app.get("/", (_req, res) => {
  const bookmarklet = `javascript:(function(){var s=document.createElement('script');s.src='http://localhost:${PORT}/inject.js?_='+Date.now();document.head.appendChild(s);})();`;
  res.setHeader("Content-Type", "text/html");
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>TIC Helper (Cursor) — Setup</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 680px; margin: 60px auto; padding: 0 20px; color: #222; }
    h1 { font-size: 1.4em; margin-bottom: 4px; }
    .step { margin: 24px 0; }
    .step h2 { font-size: 1em; margin-bottom: 8px; }
    .bookmarklet-btn {
      display: inline-block; padding: 10px 20px; background: #1a73e8;
      color: #fff; border-radius: 8px; font-weight: 700; font-size: 1em;
      text-decoration: none; cursor: grab; user-select: none;
    }
    .bookmarklet-btn:hover { background: #1558b0; }
    code { background: #f4f4f4; padding: 2px 6px; border-radius: 4px; font-size: 0.9em; }
    .hint { font-size: 0.85em; color: #888; margin-top: 6px; }
    p { color: #555; margin: 8px 0; }
  </style>
</head>
<body>
  <h1>TIC Helper (Cursor) — Setup</h1>
  <div class="step">
    <h2>Step 1 — Drag this to your Chrome bookmarks bar</h2>
    <a class="bookmarklet-btn" href="${bookmarklet}">TIC Helper (Cursor)</a>
    <p class="hint">Show bookmarks bar: ⌘⇧B</p>
  </div>
  <div class="step">
    <h2>Step 2 — Add your Cursor API key</h2>
    <p>Get it at <a href="https://cursor.com/dashboard/integrations" target="_blank">cursor.com/dashboard/integrations</a>.<br/>
    Click the bookmark on any page → open ⚙ Settings → paste key → Save.</p>
  </div>
  <div class="step">
    <h2>Built-in commands</h2>
    <ul style="color:#555;line-height:2">
      <li><strong>Integration Endpoints</strong> — extracts Account Endpoint URLs and fills the Word doc template</li>
      <li><strong>Summarise page</strong> — generates Markdown and opens it in a new tab</li>
    </ul>
  </div>
  <p style="margin-top:40px;color:#aaa;font-size:0.85em">Server on port ${PORT}</p>
</body>
</html>`);
});

// ── Health check ────────────────────────────────────────────────────────────
app.get("/health", (_req, res) => res.json({ status: "ok", port: PORT }));

// ── Config (exposes server-side paths to the panel) ─────────────────────────
app.get("/config", (_req, res) => res.json({ defaultOutputDir: DEFAULT_OUTPUT_DIR, port: PORT }));

// ── Reveal file in Finder ───────────────────────────────────────────────────
app.post("/reveal", (req, res) => {
  const { filePath } = req.body;
  if (filePath) {
    try { execSync(`open -R "${filePath}"`); } catch { /* best-effort */ }
  }
  res.json({ ok: true });
});

// ── Preview endpoint (markdown → HTML in new tab) ───────────────────────────
app.post("/preview", (req, res) => {
  const { markdown, title } = req.body;
  if (!markdown) return res.status(400).json({ error: "Missing markdown" });

  const id  = Math.random().toString(36).slice(2, 12);
  const html = buildPreviewHtml(markdown, title || "TIC Helper — Summary");
  previews.set(id, html);
  setTimeout(() => previews.delete(id), 30 * 60 * 1000); // expire after 30min
  res.json({ url: `http://localhost:${PORT}/preview/${id}` });
});

app.get("/preview/:id", (req, res) => {
  const html = previews.get(req.params.id);
  if (!html) return res.status(404).send("Preview not found or expired.");
  res.setHeader("Content-Type", "text/html");
  res.send(html);
});

// ── Generic markdown extraction ─────────────────────────────────────────────
app.post("/extract", async (req, res) => {
  const { instruction, label, apiKey, page, outputDir } = req.body;
  if (!instruction || !apiKey || !page?.text) {
    return res.status(400).json({ error: "Missing instruction, apiKey, or page content." });
  }
  console.log(`[extract] label="${label}" url=${page.url}`);

  const prompt = `You are a web content extraction assistant.

The user is on this page:
URL: ${page.url}
Title: ${page.title}

USER INSTRUCTION:
${instruction}

PAGE CONTENT:
${page.text.slice(0, 20_000)}

---
Respond with ONLY clean Markdown. No preamble — just the formatted output.
Use ## headings, | tables |, and - bullet lists.`;

  let markdown = "";
  try {
    const result = await Agent.prompt(prompt, {
      apiKey,
      model: { id: AGENT_MODEL },
      local: { cwd: process.cwd(), settingSources: [], store: localStore },
    });
    if (result.status === "error") throw new Error(`Agent run failed (id: ${result.id})`);
    markdown = typeof result.result === "string" ? result.result : JSON.stringify(result.result, null, 2);
    if (!markdown.trim()) throw new Error("Agent returned empty content.");
  } catch (err) {
    if (err instanceof CursorAgentError) {
      const msg = `Cursor Agent error: ${err.message}` + (err.isRetryable ? " (retryable)" : " — check your API key.");
      console.error(msg);
      return res.status(502).json({ error: msg });
    }
    console.error("[extract] error:", err);
    return res.status(500).json({ error: String(err?.message || err) });
  }

  const { fileName, filePath } = saveMarkdown(markdown, label || "Summary", page.url, outputDir || DEFAULT_OUTPUT_DIR);
  console.log(`[extract] saved → ${filePath}`);
  return res.json({ fileName, filePath, markdown });
});

// ── Technical Pre-requisite Docs: parallel isolated processing per template ──
app.post("/extract-docx", async (req, res) => {
  const { apiKey, page, outputDir } = req.body;
  if (!apiKey || !page?.text) {
    return res.status(400).json({ error: "Missing apiKey or page content." });
  }

  const outDir = outputDir || DEFAULT_OUTPUT_DIR;
  const templateFiles = readdirSync(RESOURCES_DIR).filter(f => f.endsWith(".docx"));

  // Process each template sequentially so logs are ordered and errors are isolated
  const generated = [];
  for (const tmplFile of templateFiles) {
    try {
      const result = await processTemplate({ tmplFile, apiKey, page, outDir });
      generated.push(result);
    } catch (err) {
      generated.push({ fileName: tmplFile, error: String(err?.message || err) });
    }
  }

  return res.json({ generated });
});

// ── Per-template processor (runs in isolation) ────────────────────────────────
async function processTemplate({ tmplFile, apiKey, page, outDir }) {
  // Each processor independently derives account + env from the page URL
  const pageUrl     = new URL(page.url);
  const accountId   = (pageUrl.searchParams.get("account_id")  || "unknown").toLowerCase();
  const environment = (pageUrl.searchParams.get("environment") || "unknown").toLowerCase();
  const isProd      = /^prod/i.test(environment);

  const accountDir = join(outDir, accountId);
  mkdirSync(accountDir, { recursive: true });

  const templatePath = join(RESOURCES_DIR, tmplFile);
  console.log(`[${tmplFile.slice(0,20)}] account=${accountId} env=${environment}`);
  const baseName = tmplFile
    .replace(/\.docx$/i, "")
    .replace(/\s+/g, "-")
    .slice(0, 60);
  const fileName = `${baseName}-${accountId}.docx`;
  const filePath = join(accountDir, fileName);

  // Detect which template this is — by filename (reliable) rather than paraId
  // (sequential paraIds like 00000057/00000078 collide across templates)
  const nameLower = tmplFile.toLowerCase();
  const isWorkday = nameLower.includes("workday");
  const isTeams   = nameLower.includes("teams") || nameLower.includes("hm__ta") || nameLower.includes("hm_ta");
  const isSSO     = nameLower.includes("sso") || nameLower.includes("whitelisting");

  if (!isWorkday && !isSSO && !isTeams) {
    console.log(`[extract-docx] ${tmplFile}: no recognised template type — skipping`);
    return { fileName, filePath: null, skipped: true };
  }

  // Load the skill instructions for this template (matched by filename)
  const skillEntry = TEMPLATE_SKILLS.find(s => tmplFile === s.template);
  const skill = skillEntry && existsSync(skillEntry.skill)
    ? readFileSync(skillEntry.skill, "utf8")
    : null;

  console.log(`[extract-docx] processing "${skillEntry?.name ?? tmplFile}" (${isProd ? "prod" : "preprod"})`);

  const MAX_ATTEMPTS = 3;
  let lastValidation = null;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    if (attempt > 1) {
      console.log(`[extract-docx] "${skillEntry?.name ?? tmplFile}" retry ${attempt}/${MAX_ATTEMPTS} — ${lastValidation?.reason}`);
    }

    // Reload XML fresh on every attempt (from existing output for accumulation, else template)
    const sourceFile = existsSync(filePath) ? filePath : templatePath;
    const docxBuf    = readFileSync(sourceFile, sourceFile === filePath ? undefined : "binary");
    const zip        = new PizZip(docxBuf);
    let   docXml     = zip.files["word/document.xml"].asText();

    // Extract
    const extracted = await extractForTemplate({ apiKey, page, isProd, isWorkday, isSSO, isTeams, skill });

    // Fill
    if (isWorkday) docXml = fillWorkday(docXml, extracted, isProd);
    if (isSSO)     docXml = fillSSO(docXml, extracted, isProd, accountId);
    if (isTeams)   docXml = fillTeams(docXml, extracted, isProd);

    // Validate
    lastValidation = validateDocument(docXml, extracted, isProd, accountId, isWorkday, isSSO, isTeams);

    // Save regardless (on success saves clean result; on final attempt saves best effort)
    if (lastValidation.ok || attempt === MAX_ATTEMPTS) {
      zip.file("word/document.xml", docXml);
      const outBuf  = zip.generate({ type: "nodebuffer", compression: "DEFLATE" });
      const existed = existsSync(filePath);
      writeFileSync(filePath, outBuf);

      if (lastValidation.ok) {
        console.log(`[extract-docx] ${existed ? "updated" : "created"} → ${filePath}`);
        return { fileName, filePath };
      } else {
        console.warn(`[extract-docx] saved with validation warning after ${MAX_ATTEMPTS} attempts: ${lastValidation.reason} → ${filePath}`);
        return { fileName, filePath, validationWarning: lastValidation.reason };
      }
    }
  }
}

// ── Template-specific AI extraction ──────────────────────────────────────────
async function extractForTemplate({ apiKey, page, isProd, isWorkday, isSSO, isTeams, skill }) {
  let fieldsInstructions, jsonShape;

  if (isWorkday) {
    fieldsInstructions = `Look for the "Generated Endpoints" → "Integration Endpoints" section.
Extract the first URL listed:
- ${isProd ? "production_url" : "sandbox_url"}: the first URL in Integration Endpoints`;
    jsonShape = isProd ? `{"production_url": ""}` : `{"sandbox_url": ""}`;
  } else if (isSSO) {
    // Extract actual URLs from portal to verify/override the constructed ones
    fieldsInstructions = `Look for the "SSO Endpoints" section on the page.
Extract the ${isProd ? "production" : "staging"} URLs:
- entity_id_url: the Entity ID URL
- acs_url: the ACS (Assertion Consumer Service / reply) URL
- logout_url: the Logout / SLS URL
If a field is not present on the page, leave it as an empty string.`;
    jsonShape = `{"entity_id_url": "", "acs_url": "", "logout_url": ""}`;
  } else if (isTeams) {
    fieldsInstructions = `Look for the "HM<>TA Endpoints" section. It contains a single line labelled "Hm<>ta:".
- teams_url: the URL on that line`;
    jsonShape = `{"teams_url": ""}`;
  }

  const prompt = `You are extracting endpoint URLs from a HiredScore portal page.
${skill ? `\nContext (skill instructions for this document):\n${skill.slice(0, 2000)}\n` : ""}
Page URL: ${page.url}
Page title: ${page.title}

PAGE CONTENT:
${page.text.slice(0, 20_000)}

---
${fieldsInstructions}

Return ONLY a JSON object — no explanation, no markdown:
${jsonShape}`;

  const result = await Agent.prompt(prompt, {
    apiKey,
    model: { id: AGENT_MODEL },
    local: { cwd: process.cwd(), settingSources: [], store: localStore },
  });

  if (result.status === "error") throw new Error(`Agent run failed (id: ${result.id})`);
  const raw = typeof result.result === "string" ? result.result : JSON.stringify(result.result);
  const jsonStart = raw.indexOf("{");
  const jsonEnd   = raw.lastIndexOf("}");
  if (jsonStart === -1 || jsonEnd === -1) throw new Error("Agent returned no JSON.");
  return JSON.parse(raw.slice(jsonStart, jsonEnd + 1));
}

// ── Document fill functions (one per template type) ───────────────────────────
function fillWorkday(docXml, extracted, isProd) {
  if (!isProd && extracted.sandbox_url) {
    docXml = docXml.replace(
      new RegExp(`(w14:paraId="${WORKDAY_SANDBOX_PARA_ID}"[^>]*>[\\s\\S]*?<\\/w:pPr>)(<\\/w:p>)`),
      `$1<w:r><w:rPr><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr><w:t>${xmlEsc(extracted.sandbox_url)}</w:t></w:r>$2`
    );
  } else if (isProd && extracted.production_url) {
    docXml = docXml.replace(
      new RegExp(`(w14:paraId="${WORKDAY_PRODUCTION_PARA_ID}"[^>]*>[\\s\\S]*?<\\/w:pPr>)(<\\/w:p>)`),
      `$1<w:r><w:rPr><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr><w:t>${xmlEsc(extracted.production_url)}</w:t></w:r>$2`
    );
  }
  return docXml;
}

function fillSSO(docXml, extracted, isProd, accountId) {
  // Normalize Word's grammar-check run splits for [Client_URL]:
  //   "[Client_URL" | <proofErr gramStart/> | next run | "]"
  //   "/["          | <proofErr gramEnd/>   | next run | "Client_URL]"
  docXml = docXml.replace(
    /\[Client_URL<\/w:t><\/w:r><w:proofErr w:type="gramStart"\/><w:r[^>]*><w:rPr>[\s\S]*?<\/w:rPr><w:t>\]/g,
    "[Client_URL]"
  );
  docXml = docXml.replace(
    /\/\[<\/w:t><\/w:r><w:proofErr w:type="gramEnd"\/><w:r[^>]*><w:rPr>[\s\S]*?<\/w:rPr><w:t>Client_URL\]/g,
    "/[Client_URL]"
  );

  // After normalisation, [Client_URL] and .preprod/.app domain are in sibling
  // <w:r> runs — they're never a single contiguous string. Work at the paragraph
  // level: each <w:p> contains all runs for that line, so the env marker and the
  // placeholder are both substrings of the same paragraph XML.
  const esc = xmlEsc(accountId);
  const envMarkers = isProd
    ? [".app.hiredscore.com", "cloud.hiredscore.com"]
    : [".preprod.hiredscore.com", "cloud-preprod.hiredscore.com"];

  docXml = docXml.replace(
    /(<w:p\b[^>]*>[\s\S]*?<\/w:p>)/g,
    (para) => {
      if (!para.includes("[Client_URL]")) return para;
      if (envMarkers.some(m => para.includes(m))) {
        return para.replaceAll("[Client_URL]", esc);
      }
      return para;
    }
  );

  // Verify constructed URLs against what the portal shows; override if different.
  const envDomain = isProd
    ? `${accountId}.app.hiredscore.com`
    : `${accountId}.preprod.hiredscore.com`;
  const constructed = {
    entity_id: `https://${envDomain}/${accountId}/saml_sp/metadata`,
    acs:       `https://${envDomain}/${accountId}/saml_sp/acs`,
    logout:    `https://${envDomain}/${accountId}/saml_sp/sls`,
  };
  const fromPortal = {
    entity_id: extracted.entity_id_url || "",
    acs:       extracted.acs_url       || "",
    logout:    extracted.logout_url    || "",
  };
  for (const [key, portalUrl] of Object.entries(fromPortal)) {
    const builtUrl = constructed[key];
    if (portalUrl && portalUrl !== builtUrl) {
      console.log(`[fillSSO] ${key}: portal URL differs — overriding constructed value`);
      docXml = docXml.replaceAll(xmlEsc(builtUrl), xmlEsc(portalUrl));
    }
  }
  return docXml;
}

function fillTeams(docXml, extracted, isProd) {
  const paraId = isProd ? TEAMS_PRODUCTION_PARA_ID : TEAMS_STAGING_PARA_ID;
  const prefix = isProd ? "Production: " : "Staging: ";
  const url    = extracted.teams_url || "";
  if (url) docXml = injectUrlInParagraph(docXml, paraId, prefix, url);
  return docXml;
}

// ── Validation (per template type) ────────────────────────────────────────────
function validateDocument(docXml, extracted, isProd, accountId, isWorkday, isSSO, isTeams) {
  if (isWorkday) {
    const url = isProd ? extracted.production_url : extracted.sandbox_url;
    if (!url) return { ok: false, reason: "No URL was extracted from the portal" };
    if (!docXml.includes(xmlEsc(url))) return { ok: false, reason: `Extracted URL not found in output XML: ${url}` };
  }
  if (isSSO) {
    const domain = isProd
      ? `${accountId}.app.hiredscore.com`
      : `${accountId}.preprod.hiredscore.com`;
    if (!docXml.includes(xmlEsc(domain))) {
      return { ok: false, reason: `Expected domain "${domain}" not found in output — [Client_URL] replacement may have failed` };
    }
  }
  if (isTeams) {
    const url = extracted.teams_url;
    if (!url) return { ok: false, reason: "No teams_url was extracted from the portal" };
    if (!docXml.includes(xmlEsc(url))) return { ok: false, reason: `Teams URL not found in output XML: ${url}` };
  }
  return { ok: true };
}

// ── Helpers ─────────────────────────────────────────────────────────────────
function saveMarkdown(markdown, label, sourceUrl, outputDir = DEFAULT_OUTPUT_DIR) {
  mkdirSync(outputDir, { recursive: true });
  const ts       = new Date().toISOString().replace(/[:.]/g, "-").replace("T", "_").slice(0, 19);
  const fileName = `TIC-${label.replace(/[^a-zA-Z0-9]/g, "-").slice(0, 40)}_${ts}.md`;
  const filePath = join(outputDir, fileName);
  const header   = `# ${label}\n\n**Source:** ${sourceUrl}\n**Date:** ${new Date().toLocaleString()}\n\n---\n\n`;
  writeFileSync(filePath, header + markdown, "utf8");
  return { fileName, filePath };
}

function xmlEsc(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Replace all occurrences of `find` within the single <w:p> paragraph
// identified by the given paraId — leaving other paragraphs untouched.
function replaceInParagraph(docXml, paraId, find, replacement) {
  return docXml.replace(
    new RegExp(`(<w:p[^>]*w14:paraId="${paraId}"[^>]*>[\\s\\S]*?<\\/w:p>)`),
    (match) => match.replaceAll(find, replacement)
  );
}

// Replace the entire URL content of a paragraph (by paraId) with a clean run
// containing `prefix + url` (e.g. "Staging: https://...").
// Preserves the paragraph properties (<w:pPr>) but discards the old template runs.
function injectUrlInParagraph(docXml, paraId, prefix, url) {
  return docXml.replace(
    new RegExp(`(<w:p[^>]*w14:paraId="${paraId}"[^>]*>)([\\s\\S]*?)(<\\/w:p>)`),
    (_, open, inner, close) => {
      const pPr = inner.match(/<w:pPr[\s\S]*?<\/w:pPr>/)?.[0] ?? "";
      const newRun = `<w:r><w:rPr><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr>`
                   + `<w:t xml:space="preserve">${xmlEsc(prefix)}${xmlEsc(url)}</w:t></w:r>`;
      return `${open}${pPr}${newRun}${close}`;
    }
  );
}

function buildPreviewHtml(markdown, title) {
  const escaped = markdown
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  // Basic markdown → HTML conversion
  let html = escaped
    // headings
    .replace(/^#### (.+)$/gm, "<h4>$1</h4>")
    .replace(/^### (.+)$/gm,  "<h3>$1</h3>")
    .replace(/^## (.+)$/gm,   "<h2>$1</h2>")
    .replace(/^# (.+)$/gm,    "<h1>$1</h1>")
    // bold / italic
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g,     "<em>$1</em>")
    // inline code
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    // horizontal rule
    .replace(/^---$/gm, "<hr/>")
    // bullet lists (wrap consecutive <li>s in <ul>)
    .replace(/^- (.+)$/gm, "<li>$1</li>")
    // tables (simple)
    .replace(/^\|(.+)\|$/gm, (row) => {
      const cells = row.slice(1, -1).split("|").map(c => c.trim());
      return "<tr>" + cells.map(c => `<td>${c}</td>`).join("") + "</tr>";
    })
    .replace(/^<tr>.*<\/tr>$/gm, (row) => row) // already handled
    // paragraphs
    .replace(/\n\n/g, "</p><p>");

  // Wrap li runs in ul, tr runs in table
  html = html.replace(/(<li>.*?<\/li>(\n<li>.*?<\/li>)*)/gs, "<ul>$1</ul>");
  html = html.replace(/(<tr>.*?<\/tr>(\n<tr>.*?<\/tr>)*)/gs, "<table>$1</table>");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>${title}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; max-width: 860px; margin: 40px auto; padding: 0 24px; color: #24292f; line-height: 1.6; }
    h1,h2,h3,h4 { margin: 24px 0 8px; border-bottom: 1px solid #eee; padding-bottom: 4px; }
    code { background: #f6f8fa; padding: 2px 6px; border-radius: 4px; font-size: 0.9em; }
    table { border-collapse: collapse; width: 100%; margin: 16px 0; }
    td,th { border: 1px solid #d0d7de; padding: 8px 12px; }
    tr:nth-child(even) { background: #f6f8fa; }
    ul { padding-left: 24px; }
    li { margin: 4px 0; }
    hr { border: none; border-top: 1px solid #eee; margin: 24px 0; }
    strong { font-weight: 600; }
    p { margin: 12px 0; }
    .header { background: #1e1e2e; color: #cdd6f4; padding: 12px 24px; margin: -40px -24px 32px; font-size: 13px; }
    .header strong { color: #89b4fa; }
  </style>
</head>
<body>
  <div class="header"><strong>TIC Helper (Cursor)</strong> — ${title}</div>
  <p>${html}</p>
</body>
</html>`;
}

// ── Start ───────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n  TIC Helper (Cursor) — companion server`);
  console.log(`  http://localhost:${PORT}  ← open to get the bookmarklet\n`);
});
