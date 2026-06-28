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
  SSO_TEMPLATE_SIGNATURE,
  SSO_STAGING_PARA_MAP,
  SSO_PRODUCTION_PARA_MAP,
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

// ── Integration Endpoints: extract + fill ALL Word docs in resources/ ────────
app.post("/extract-docx", async (req, res) => {
  const { apiKey, page, params = {}, outputDir } = req.body;
  if (!apiKey || !page?.text) {
    return res.status(400).json({ error: "Missing apiKey or page content." });
  }

  const accountId   = (params.account_id  || "unknown").toLowerCase();
  const environment = (params.environment || "unknown").toLowerCase();
  const outDir      = outputDir || DEFAULT_OUTPUT_DIR;

  console.log(`[extract-docx] account=${accountId} env=${environment} url=${page.url} outDir=${outDir}`);

  const prompt = `You are extracting integration endpoint URLs from a Workday/HiredScore portal configuration page.

The user is on this page:
URL: ${page.url}
Title: ${page.title}

PAGE CONTENT:
${page.text.slice(0, 20_000)}

---
Extract all the endpoint URLs listed below. If a value is not found on the page, return an empty string.

1. Workday integration endpoints (look for "Account Endpoint URLs" section):
   - sandbox_url: the sandbox or implementation endpoint URL
   - production_url: the production endpoint URL

2. SSO endpoints (look for an "SSO Endpoints" section or similar):
   - entity_id_url: the Entity ID URL
   - acs_url: the ACS (Assertion Consumer Service) URL
   - logout_url: the Logout / SLS URL

Respond with ONLY a JSON object, nothing else:
{
  "sandbox_url": "",
  "production_url": "",
  "entity_id_url": "",
  "acs_url": "",
  "logout_url": "",
  "account_name": "<the account or client name shown on the page, or empty string>",
  "notes": "<any important notes, or empty string>"
}`;

  let extracted;
  try {
    const result = await Agent.prompt(prompt, {
      apiKey,
      model: { id: AGENT_MODEL },
      local: { cwd: process.cwd(), settingSources: [], store: localStore },
    });
    if (result.status === "error") throw new Error(`Agent run failed (id: ${result.id})`);
    const raw = typeof result.result === "string" ? result.result : JSON.stringify(result.result);
    const jsonStart = raw.indexOf("{");
    const jsonEnd   = raw.lastIndexOf("}");
    if (jsonStart === -1 || jsonEnd === -1) throw new Error("Agent did not return valid JSON.");
    extracted = JSON.parse(raw.slice(jsonStart, jsonEnd + 1));
  } catch (err) {
    if (err instanceof CursorAgentError) {
      const msg = `Cursor Agent error: ${err.message}` + (err.isRetryable ? " (retryable)" : " — check your API key.");
      console.error(msg);
      return res.status(502).json({ error: msg });
    }
    console.error("[extract-docx] error:", err);
    return res.status(500).json({ error: String(err?.message || err) });
  }

  // Process ALL .docx files in resources/
  mkdirSync(outDir, { recursive: true });

  // Determine which Workday cell to fill based on environment
  const isProd = /^prod/i.test(environment);

  const generated = [];

  for (const tmplFile of readdirSync(RESOURCES_DIR).filter(f => f.endsWith(".docx"))) {
    const templatePath = join(RESOURCES_DIR, tmplFile);
    try {
      const baseName = tmplFile
        .replace(FILENAME_STRIP_PREFIXES, "")
        .replace(/\.docx$/i, "")
        .replace(/\s+/g, "-")
        .slice(0, 60);
      const fileName = `${baseName}-${accountId}.docx`;
      const filePath = join(outDir, fileName);

      // Use existing output file if present (so preprod + prod runs accumulate in one file)
      const sourceFile = existsSync(filePath) ? filePath : templatePath;
      const docxBuf    = readFileSync(sourceFile, sourceFile === filePath ? undefined : "binary");
      const zip        = new PizZip(docxBuf);
      let   docXml     = zip.files["word/document.xml"].asText();

      // ── Universal: replace all [ACCOUNT] placeholders with account_id ──────
      docXml = docXml.replaceAll(PLACEHOLDER_ACCOUNT, xmlEsc(accountId));

      // ── Workday Integration doc: fill the cell for the current environment ─
      const isWorkday = docXml.includes(`w14:paraId="${WORKDAY_SANDBOX_PARA_ID}"`)
                     || docXml.includes(`w14:paraId="${WORKDAY_PRODUCTION_PARA_ID}"`);
      if (isWorkday) {
        if (!isProd) {
          docXml = docXml.replace(
            new RegExp(`(w14:paraId="${WORKDAY_SANDBOX_PARA_ID}"[^>]*>[\\s\\S]*?<\\/w:pPr>)(<\\/w:p>)`),
            `$1<w:r><w:rPr><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr><w:t>${xmlEsc(extracted.sandbox_url || "(not provided)")}</w:t></w:r>$2`
          );
        } else {
          docXml = docXml.replace(
            new RegExp(`(w14:paraId="${WORKDAY_PRODUCTION_PARA_ID}"[^>]*>[\\s\\S]*?<\\/w:pPr>)(<\\/w:p>)`),
            `$1<w:r><w:rPr><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr><w:t>${xmlEsc(extracted.production_url || "(not provided)")}</w:t></w:r>$2`
          );
        }
        // Update document title (idempotent — only changes if not already set)
        docXml = docXml.replace(
          '<w:t xml:space="preserve"> Studio Integration Configuration Guide</w:t>',
          `<w:t xml:space="preserve"> Studio Integration Configuration Guide — ${xmlEsc(accountId)}</w:t>`
        );
      }

      // ── SSO & Whitelisting Questionnaire: per-field injection ────────────────
      const isSSO = docXml.includes(SSO_TEMPLATE_SIGNATURE);
      if (isSSO) {
        const paraMap = isProd ? SSO_PRODUCTION_PARA_MAP : SSO_STAGING_PARA_MAP;
        const prefix  = isProd ? "Production: " : "Staging: ";

        // entity_id and sign_on both use the same extracted entity_id_url
        const urlForField = {
          entity_id: extracted.entity_id_url || "",
          sign_on:   extracted.entity_id_url || "",
          acs:       extracted.acs_url       || "",
          logout:    extracted.logout_url    || "",
          sp_link:   null, // constructed from account_id below
        };

        for (const [field, { paraId, fill }] of Object.entries(paraMap)) {
          if (fill === "account_id") {
            // End-user SP link: replace [Client_URL] placeholder
            docXml = replaceInParagraph(docXml, paraId, "[Client_URL]", xmlEsc(accountId));
          } else {
            const url = urlForField[field];
            if (url) {
              docXml = injectUrlInParagraph(docXml, paraId, prefix, url);
            }
          }
        }
      }

      zip.file("word/document.xml", docXml);
      const outBuf = zip.generate({ type: "nodebuffer", compression: "DEFLATE" });
      const existed = existsSync(filePath);
      writeFileSync(filePath, outBuf);

      console.log(`[extract-docx] ${existed ? "updated" : "created"} → ${filePath}`);
      generated.push({ fileName, filePath });
    } catch (fileErr) {
      console.error(`[extract-docx] failed for ${tmplFile}:`, fileErr);
      generated.push({ fileName: tmplFile, error: String(fileErr?.message || fileErr) });
    }
  }

  return res.json({ generated, extracted });
});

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
