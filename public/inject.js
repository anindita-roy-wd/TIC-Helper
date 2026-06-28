// TIC Helper (Cursor) — injected panel UI
// Loaded by the bookmarklet. Runs in the context of the portal page.

(function () {
  const SERVER          = "http://localhost:3131";
  const STORAGE_CMDS    = "tic_commands";
  const STORAGE_SETTINGS = "tic_settings";

  // Prevent double-injection
  if (document.getElementById("tic-root")) {
    document.getElementById("tic-root").style.display = "flex";
    return;
  }

  // ── State ─────────────────────────────────────────────────────────────────
  let settings = JSON.parse(localStorage.getItem(STORAGE_SETTINGS) || "{}");
  let commands  = JSON.parse(localStorage.getItem(STORAGE_CMDS)    || "null") || [];

  // ── Styles ─────────────────────────────────────────────────────────────────
  const style = document.createElement("style");
  style.textContent = `
    #tic-root * { box-sizing:border-box; margin:0; padding:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif; }
    #tic-root {
      position:fixed; bottom:24px; right:24px; z-index:2147483647;
      width:350px; background:#1e1e2e; color:#cdd6f4; border-radius:14px;
      box-shadow:0 8px 40px rgba(0,0,0,.6); display:flex; flex-direction:column;
      font-size:13px; overflow:hidden; max-height:92vh;
    }
    #tic-root .t-header {
      display:flex; align-items:center; gap:8px; padding:11px 14px 10px;
      border-bottom:1px solid #313244; cursor:move; user-select:none; flex-shrink:0;
    }
    #tic-root .t-logo  { font-size:16px; color:#89b4fa; flex-shrink:0; font-weight:700; }
    #tic-root .t-title { font-weight:700; font-size:13px; flex:1; }
    #tic-root .t-subtitle { font-size:10px; color:#6c7086; }
    #tic-root .t-dot   { width:9px; height:9px; border-radius:50%; background:#45475a; flex-shrink:0; }
    #tic-root .t-dot.online  { background:#a6e3a1; }
    #tic-root .t-dot.offline { background:#f38ba8; }
    #tic-root .t-close { background:none; border:none; color:#6c7086; font-size:18px; cursor:pointer; line-height:1; padding:0 0 0 4px; }
    #tic-root .t-close:hover { color:#f38ba8; }
    #tic-root .t-body  { padding:10px 12px; overflow-y:auto; }
    #tic-root .t-lbl   { font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:.06em; color:#6c7086; margin:8px 0 5px; }

    /* Built-in command card */
    #tic-root .t-builtin {
      background:#181825; border:1px solid #313244; border-radius:9px;
      padding:10px 12px; margin-bottom:6px;
    }
    #tic-root .t-builtin-name { font-weight:700; font-size:12.5px; color:#cdd6f4; margin-bottom:3px; }
    #tic-root .t-builtin-desc { font-size:11px; color:#6c7086; margin-bottom:10px; line-height:1.4; }
    #tic-root .t-builtin-run  {
      width:100%; background:#89b4fa; color:#1e1e2e; border:none; border-radius:7px;
      font-size:12.5px; font-weight:700; padding:8px; cursor:pointer; font-family:inherit;
    }
    #tic-root .t-builtin-run:hover   { background:#b4d0fa; }
    #tic-root .t-builtin-run:disabled { opacity:.45; cursor:default; }

    /* Saved commands */
    #tic-root .t-cmd {
      display:flex; align-items:center; background:#313244; border-radius:7px;
      padding:0 4px 0 10px; gap:6px; margin-bottom:4px;
    }
    #tic-root .t-cmd-info  { flex:1; min-width:0; padding:6px 0; }
    #tic-root .t-cmd-name  { font-size:12.5px; font-weight:500; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    #tic-root .t-cmd-prev  { font-size:10.5px; color:#6c7086; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-top:1px; }
    #tic-root .t-cmd-acts  { display:flex; gap:2px; flex-shrink:0; }
    #tic-root .t-run { background:#89b4fa; color:#1e1e2e; border:none; border-radius:5px; padding:4px 9px; font-size:11.5px; font-weight:700; cursor:pointer; }
    #tic-root .t-run:hover { background:#b4d0fa; }
    #tic-root .t-del { background:none; border:none; color:#45475a; font-size:15px; cursor:pointer; padding:3px 6px; border-radius:4px; line-height:1; }
    #tic-root .t-del:hover { color:#f38ba8; }
    #tic-root .t-add { width:100%; background:none; border:1px dashed #45475a; border-radius:7px; color:#6c7086; font-size:12px; padding:6px; cursor:pointer; margin-top:2px; }
    #tic-root .t-add:hover { border-color:#89b4fa; color:#89b4fa; }
    #tic-root .t-div { border:none; border-top:1px solid #313244; margin:10px 0 0; }
    #tic-root textarea, #tic-root input[type=text], #tic-root input[type=password], #tic-root input[type=number] {
      width:100%; background:#313244; border:1px solid #45475a; border-radius:6px;
      color:#cdd6f4; font-size:12.5px; padding:7px 10px; outline:none; resize:vertical; font-family:inherit;
    }
    #tic-root textarea { min-height:58px; }
    #tic-root textarea:focus, #tic-root input:focus { border-color:#89b4fa; }
    #tic-root .t-btn-main { width:100%; background:#89b4fa; color:#1e1e2e; border:none; border-radius:7px; font-size:13px; font-weight:700; padding:8px; cursor:pointer; margin-top:7px; font-family:inherit; }
    #tic-root .t-btn-main:hover { background:#b4d0fa; }
    #tic-root .t-btn-main:disabled { opacity:.45; cursor:default; }
    #tic-root .t-btn-sec { background:#313244; color:#cdd6f4; border:none; border-radius:6px; padding:5px 12px; font-size:12px; cursor:pointer; font-family:inherit; }
    #tic-root .t-btn-sec:hover { background:#45475a; }
    #tic-root .t-status { display:flex; align-items:center; gap:8px; padding:8px 0 0; font-size:12px; color:#a6adc8; }
    #tic-root .t-spin { width:13px; height:13px; border:2px solid #45475a; border-top-color:#89b4fa; border-radius:50%; animation:tic-spin .8s linear infinite; flex-shrink:0; }
    @keyframes tic-spin { to { transform:rotate(360deg); } }
    #tic-root .t-result { font-size:12px; padding:6px 0 0; }
    #tic-root .t-result.ok   { color:#a6e3a1; }
    #tic-root .t-result.fail { color:#f38ba8; }
    #tic-root .t-link { color:#89b4fa; cursor:pointer; background:none; border:none; font-size:12px; font-family:inherit; padding:0; text-decoration:underline; }
    #tic-root .t-settings-row { text-align:right; padding:6px 0 0; }
    #tic-root .t-settings { display:none; border-top:1px solid #313244; padding-top:10px; margin-top:6px; flex-direction:column; gap:6px; }
    #tic-root .t-settings label { font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:.05em; color:#6c7086; display:block; margin-bottom:3px; }
    #tic-root .t-new-cmd { display:none; flex-direction:column; gap:6px; margin-top:4px; }
    #tic-root .t-row { display:flex; gap:6px; justify-content:flex-end; margin-top:2px; }
    #tic-root .t-empty { color:#6c7086; font-style:italic; font-size:11.5px; padding:4px 0; }
    #tic-root .t-badge { display:inline-block; background:#313244; border-radius:6px; font-size:10px; padding:1px 7px; color:#89b4fa; margin-left:5px; }
  `;
  document.head.appendChild(style);

  // ── HTML ──────────────────────────────────────────────────────────────────
  const root = document.createElement("div");
  root.id = "tic-root";
  root.innerHTML = `
    <div class="t-header" id="tic-drag">
      <span class="t-logo">TIC</span>
      <div style="flex:1;min-width:0">
        <div class="t-title">TIC Helper <span style="font-size:10px;color:#6c7086;font-weight:400">(Cursor)</span></div>
      </div>
      <span class="t-dot" id="tic-dot" title="Companion server"></span>
      <button class="t-close" id="tic-close">×</button>
    </div>

    <div class="t-body">

      <!-- ── Built-in commands ── -->
      <div class="t-lbl">Built-in</div>

      <div class="t-builtin">
        <div class="t-builtin-name">Generate Endpoint Doc<span class="t-badge">Word</span></div>
        <div class="t-builtin-desc">Extracts Account Endpoint URLs from this page and fills the Integration Configuration Guide template.</div>
        <button class="t-builtin-run" id="tic-endpoints-btn">▶ Generate Endpoint Doc</button>
      </div>

      <div class="t-builtin">
        <div class="t-builtin-name">Summarise page<span class="t-badge">MD + Tab</span></div>
        <div class="t-builtin-desc">Summarises key data from this page into Markdown, saves to Desktop, and opens a preview in a new tab.</div>
        <button class="t-builtin-run" id="tic-summarise-btn">▶ Summarise &amp; Preview</button>
      </div>

      <!-- ── Saved commands ── -->
      <hr class="t-div" />
      <div class="t-lbl">Saved Commands</div>
      <div id="tic-cmds"></div>
      <button class="t-add" id="tic-add">+ Add command</button>

      <div class="t-new-cmd" id="tic-new-cmd">
        <input type="text" id="tic-new-name" placeholder="Command name" maxlength="50" />
        <textarea id="tic-new-text" placeholder="Instruction for Cursor AI…" rows="3"></textarea>
        <div class="t-row">
          <button class="t-btn-sec" id="tic-cancel-new">Cancel</button>
          <button class="t-btn-sec" id="tic-save-new" style="background:#89b4fa;color:#1e1e2e;font-weight:700">Save</button>
        </div>
      </div>

      <!-- ── Custom run ── -->
      <hr class="t-div" />
      <div class="t-lbl">Custom instruction</div>
      <textarea id="tic-custom" placeholder="Type a one-off instruction and click Run…" rows="3"></textarea>
      <button class="t-btn-main" id="tic-run-custom">▶ Run</button>

      <!-- ── Status / result ── -->
      <div class="t-status" id="tic-status" style="display:none">
        <div class="t-spin"></div>
        <span id="tic-status-txt"></span>
      </div>
      <div class="t-result" id="tic-result" style="display:none"></div>

      <!-- ── Settings ── -->
      <div class="t-settings-row">
        <button class="t-link" id="tic-settings-btn">⚙ Settings</button>
      </div>
      <div class="t-settings" id="tic-settings">
        <div>
          <label>Cursor API Key</label>
          <input type="password" id="tic-api-key" placeholder="cursor_…" />
        </div>
        <div>
          <label>Companion port</label>
          <input type="number" id="tic-port" value="3131" min="1024" max="65535" />
        </div>
        <div>
          <label>Output folder (where docs are saved)</label>
          <input type="text" id="tic-output-dir" placeholder="Loading default…" />
        </div>
        <button class="t-btn-main" id="tic-save-settings">Save settings</button>
      </div>

    </div>`;
  document.body.appendChild(root);

  // populate settings fields
  document.getElementById("tic-api-key").value  = settings.apiKey    || "";
  document.getElementById("tic-port").value     = settings.port      || 3131;
  document.getElementById("tic-output-dir").value = settings.outputDir || "";

  // fetch default output dir from server to pre-fill if not yet saved
  {
    const port = settings.port || 3131;
    fetch(`http://localhost:${port}/config`)
      .then(r => r.ok ? r.json() : null)
      .then(cfg => {
        if (cfg && !settings.outputDir) {
          document.getElementById("tic-output-dir").value = cfg.defaultOutputDir || "";
        }
      })
      .catch(() => {});
  }

  // ── Server ping ────────────────────────────────────────────────────────────
  async function ping() {
    const port = settings.port || 3131;
    const dot  = document.getElementById("tic-dot");
    try {
      const r = await fetch(`http://localhost:${port}/health`, { signal: AbortSignal.timeout(1500) });
      dot.className = r.ok ? "t-dot online" : "t-dot offline";
      dot.title     = r.ok ? "Server online" : "Server error";
    } catch {
      dot.className = "t-dot offline";
      dot.title     = "Server not running — run: node server.js";
    }
  }
  ping();

  // ── Render saved commands ─────────────────────────────────────────────────
  function renderCmds() {
    const el = document.getElementById("tic-cmds");
    if (!commands.length) {
      el.innerHTML = '<div class="t-empty">No saved commands yet.</div>';
      return;
    }
    el.innerHTML = commands.map(c => `
      <div class="t-cmd">
        <div class="t-cmd-info">
          <div class="t-cmd-name">${esc(c.name)}</div>
          <div class="t-cmd-prev">${esc(c.instruction.slice(0, 55))}…</div>
        </div>
        <div class="t-cmd-acts">
          <button class="t-run" data-id="${c.id}">Run</button>
          <button class="t-del" data-id="${c.id}">×</button>
        </div>
      </div>`).join("");
    el.querySelectorAll(".t-run").forEach(b => b.addEventListener("click", () => {
      const c = commands.find(x => x.id === b.dataset.id);
      if (c) runCustom(c.instruction, c.name, false);
    }));
    el.querySelectorAll(".t-del").forEach(b => b.addEventListener("click", () => {
      commands = commands.filter(x => x.id !== b.dataset.id);
      save(); renderCmds();
    }));
  }
  renderCmds();

  // ── Add / cancel new command ──────────────────────────────────────────────
  document.getElementById("tic-add").addEventListener("click", () => {
    document.getElementById("tic-new-cmd").style.display = "flex";
    document.getElementById("tic-add").style.display = "none";
    document.getElementById("tic-new-name").focus();
  });
  document.getElementById("tic-cancel-new").addEventListener("click", closeNewForm);
  document.getElementById("tic-save-new").addEventListener("click", () => {
    const name = document.getElementById("tic-new-name").value.trim();
    const text = document.getElementById("tic-new-text").value.trim();
    if (!name || !text) { alert("Fill in both fields."); return; }
    commands.push({ id: uid(), name, instruction: text });
    save(); renderCmds(); closeNewForm();
  });
  function closeNewForm() {
    document.getElementById("tic-new-cmd").style.display = "none";
    document.getElementById("tic-add").style.display = "block";
    document.getElementById("tic-new-name").value = "";
    document.getElementById("tic-new-text").value = "";
  }

  // ── Built-in: Integration Endpoints doc ───────────────────────────────────
  document.getElementById("tic-endpoints-btn").addEventListener("click", async () => {
    if (!checkKey()) return;
    const page   = extractPage();
    const params = extractUrlParams();
    setStatus("Extracting endpoint URLs…");
    clearResult();
    setBusy(true);

    const port = settings.port || 3131;
    try {
      const res = await fetch(`http://localhost:${port}/extract-docx`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey: settings.apiKey, page, params, outputDir: settings.outputDir || null }),
      });
      if (!res.ok) { const b = await res.text(); throw new Error(b || `Server error ${res.status}`); }
      const data = await res.json();
      clearStatus();

      // data.generated is an array of { fileName, filePath } (one per template)
      const files = data.generated || [{ fileName: data.fileName, filePath: data.filePath }];
      const ok    = files.filter(f => !f.error);
      const errs  = files.filter(f =>  f.error);

      if (ok.length) {
        const el = document.getElementById("tic-result");
        el.style.display = "block";
        el.className = "t-result ok";
        el.innerHTML = `✓ ${ok.length} doc${ok.length > 1 ? "s" : ""} saved:<br>` +
          ok.map(f => `<button class="t-link" data-path="${esc(f.filePath)}">${esc(f.fileName)}</button>`).join("<br>");
        el.querySelectorAll(".t-link[data-path]").forEach(btn => {
          btn.addEventListener("click", () => {
            fetch(`http://localhost:${settings.port || 3131}/reveal`, {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ filePath: btn.dataset.path }),
            }).catch(() => {});
          });
        });
      }
      if (errs.length) {
        errs.forEach(f => {
          const el = document.getElementById("tic-result");
          el.innerHTML += `<br><span style="color:#f38ba8">✗ ${esc(f.fileName)}: ${esc(f.error)}</span>`;
        });
      }
    } catch (err) {
      clearStatus();
      setResult(serverErrMsg(err), "fail");
    } finally {
      setBusy(false);
    }
  });

  // ── Built-in: Summarise + preview in new tab ──────────────────────────────
  document.getElementById("tic-summarise-btn").addEventListener("click", () => {
    runCustom(
      "Summarise the key data points, figures, and information on this page in a concise Markdown report. Use ## headings, tables for structured data, and bullet lists.",
      "Summarise page",
      true  // openTab = true
    );
  });

  // ── Custom run ────────────────────────────────────────────────────────────
  document.getElementById("tic-run-custom").addEventListener("click", () => {
    const instruction = document.getElementById("tic-custom").value.trim();
    if (!instruction) { alert("Type an instruction first."); return; }
    runCustom(instruction, "Custom instruction", false);
  });

  // ── Core: generic extraction ──────────────────────────────────────────────
  async function runCustom(instruction, label, openTab) {
    if (!checkKey()) return;
    const page = extractPage();
    setStatus("Sending to Cursor AI…");
    clearResult();
    setBusy(true);

    const port = settings.port || 3131;
    try {
      const res = await fetch(`http://localhost:${port}/extract`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instruction, label, apiKey: settings.apiKey, page, outputDir: settings.outputDir || null }),
      });
      if (!res.ok) { const b = await res.text(); throw new Error(b || `Server error ${res.status}`); }
      const data = await res.json();
      clearStatus();
      setResult(`✓ Saved: ${data.fileName}`, "ok", data.filePath);

      // Open preview tab if requested
      if (openTab && data.markdown) {
        try {
          const prevRes = await fetch(`http://localhost:${port}/preview`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ markdown: data.markdown, title: label }),
          });
          if (prevRes.ok) {
            const { url } = await prevRes.json();
            window.open(url, "_blank");
          }
        } catch { /* preview is best-effort */ }
      }
    } catch (err) {
      clearStatus();
      setResult(serverErrMsg(err), "fail");
    } finally {
      setBusy(false);
    }
  }

  // ── Settings ──────────────────────────────────────────────────────────────
  document.getElementById("tic-settings-btn").addEventListener("click", () => {
    const s = document.getElementById("tic-settings");
    s.style.display = s.style.display === "none" ? "flex" : "none";
  });
  document.getElementById("tic-save-settings").addEventListener("click", () => {
    settings.apiKey    = document.getElementById("tic-api-key").value.trim();
    settings.port      = parseInt(document.getElementById("tic-port").value, 10) || 3131;
    settings.outputDir = document.getElementById("tic-output-dir").value.trim() || null;
    localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(settings));
    document.getElementById("tic-settings").style.display = "none";
    ping();
    setResult("Settings saved.", "ok");
  });

  // ── Close + drag ──────────────────────────────────────────────────────────
  document.getElementById("tic-close").addEventListener("click", () => { root.style.display = "none"; });

  const handle = document.getElementById("tic-drag");
  let dragging = false, ox = 0, oy = 0;
  handle.addEventListener("mousedown", e => {
    dragging = true;
    ox = e.clientX - root.getBoundingClientRect().left;
    oy = e.clientY - root.getBoundingClientRect().top;
    e.preventDefault();
  });
  document.addEventListener("mousemove", e => {
    if (!dragging) return;
    root.style.left = (e.clientX - ox) + "px";
    root.style.top  = (e.clientY - oy) + "px";
    root.style.right = "auto"; root.style.bottom = "auto";
  });
  document.addEventListener("mouseup", () => { dragging = false; });

  // ── Helpers ───────────────────────────────────────────────────────────────
  function extractPage() {
    const clone = document.body.cloneNode(true);
    clone.querySelectorAll("script,style,noscript,nav,header,footer,[aria-hidden='true']").forEach(el => el.remove());
    const text = (clone.innerText || clone.textContent || "")
      .split("\n").map(l => l.trim()).filter(l => l).join("\n").slice(0, 30_000);
    return { url: location.href, title: document.title, text };
  }

  function extractUrlParams() {
    try {
      const p = new URLSearchParams(location.search);
      return {
        account_id:  p.get("account_id")  || "",
        environment: p.get("environment") || "",
      };
    } catch {
      return { account_id: "", environment: "" };
    }
  }

  function checkKey() {
    if (!settings.apiKey) {
      setResult("No API key — open ⚙ Settings and add your Cursor API key.", "fail");
      return false;
    }
    return true;
  }

  function setStatus(msg) {
    document.getElementById("tic-status").style.display = "flex";
    document.getElementById("tic-status-txt").textContent = msg;
  }
  function clearStatus() {
    document.getElementById("tic-status").style.display = "none";
  }
  function setResult(msg, cls, filePath) {
    const el = document.getElementById("tic-result");
    el.style.display = "block";
    el.className = "t-result " + (cls || "");
    if (filePath) {
      el.innerHTML = esc(msg) + ' <button class="t-link" id="tic-open">Open in Finder ↗</button>';
      document.getElementById("tic-open").addEventListener("click", () => {
        fetch(`http://localhost:${settings.port || 3131}/reveal`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ filePath }),
        }).catch(() => {});
      });
    } else {
      el.textContent = msg;
    }
  }
  function clearResult() {
    const el = document.getElementById("tic-result");
    el.style.display = "none";
    el.textContent = "";
  }
  function setBusy(busy) {
    document.getElementById("tic-run-custom").disabled = busy;
    document.getElementById("tic-endpoints-btn").disabled = busy;
    document.getElementById("tic-summarise-btn").disabled = busy;
  }
  function serverErrMsg(err) {
    if (err.message && (err.message.includes("fetch") || err.message.includes("Failed to fetch"))) {
      return "Server not running — open a terminal and run: cd companion && node server.js";
    }
    return "Error: " + err.message;
  }
  function save() { localStorage.setItem(STORAGE_CMDS, JSON.stringify(commands)); }
  function esc(s) { return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }
  function uid()  { return Math.random().toString(36).slice(2, 10); }

})();
