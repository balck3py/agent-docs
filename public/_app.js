import { showDiff } from "./_diff.js";
import { preview } from "./_formats.js";
import { sharing } from "./_links.js";
import { initEditor, connectData, hasDraft } from "./_editor.js";
import { initTemplates } from "./_templates.js";

const pageType = document.body?.dataset?.page;
let toastTimer = null;

function showToast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 2400);
}

async function copyText(text, label = "Link copied") {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label);
  } catch {
    showToast("Copy failed. Select the text and copy manually.");
  }
}

function formatTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function apiJson(url, options = {}) {
  const res = await fetch(url, {
    credentials: "same-origin",
    cache: "no-store",
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

async function withBusy(btn, fn) {
  if (btn.disabled) return;
  btn.disabled = true;
  try {
    await fn();
  } catch (err) {
    showToast(err?.message || "Action failed");
  } finally {
    btn.disabled = false;
  }
}

/* ==================== Dashboard ==================== */

async function initDashboard() {
  const loginCard = document.getElementById("login-card");
  const docsSection = document.getElementById("docs-section");
  const controls = document.getElementById("dashboard-controls");
  const loginForm = document.getElementById("login-form");
  const loginError = document.getElementById("login-error");
  const searchInput = document.getElementById("search-input");
  const logoutBtn = document.getElementById("logout-btn");

  let allDocs = [];
  let role;
  initTemplates(apiJson);

  async function refreshDocs() {
    const data = await apiJson("/api/docs");
    allDocs = data.docs || [];
    renderList();
  }

  function renderList() {
    const listEl = document.getElementById("docs-list");
    const emptyEl = document.getElementById("empty-state");
    const countEl = document.getElementById("doc-count");
    const q = (searchInput.value || "").trim().toLowerCase();
    const filtered = q
      ? allDocs.filter((d) => d.id.toLowerCase().includes(q) || (d.title || "").toLowerCase().includes(q))
      : allDocs;

    countEl.textContent = `${filtered.length} document${filtered.length === 1 ? "" : "s"}`;
    listEl.replaceChildren();
    emptyEl.hidden = filtered.length > 0;

    for (const doc of filtered) {
      const row = document.createElement("div");
      row.className = "doc-row";

      const info = document.createElement("div");
      info.className = "doc-info";

      const titleLine = document.createElement("div");
      titleLine.className = "doc-title-line";

      const link = document.createElement("a");
      link.className = "doc-link";
      link.href = `/${encodeURIComponent(doc.id)}.html`;
      link.textContent = doc.title || doc.id;

      const badge = document.createElement("span");
      badge.className = `badge ${doc.visibility === "shared" ? "badge-shared" : "badge-private"}`;
      badge.textContent = doc.visibility === "shared" ? (doc.shareVersion ? `Shared · v${doc.shareVersion}` : "Shared · All") : "Private";

      if (doc.linkCount) badge.textContent = "Shared · " + doc.linkCount;
      titleLine.append(link, badge);

      const sub = document.createElement("div");
      sub.className = "doc-sub";
      const slugSpan = document.createElement("span");
      slugSpan.textContent = `/${doc.id}.html`;
      const verSpan = document.createElement("span");
      verSpan.textContent = `v${doc.latest}`;
      const timeSpan = document.createElement("span");
      timeSpan.textContent = formatTime(doc.updatedAt);
      sub.append(slugSpan, verSpan, timeSpan);

      info.append(titleLine, sub);

      const actions = document.createElement("div");
      actions.className = "doc-actions";

      if (role !== "owner") {
        row.append(info);
        listEl.append(row);
        continue;
      }
      const manage = document.createElement("a");
      manage.className = "btn btn-sm";
      manage.href = link.href + "#share";
      manage.textContent = doc.visibility === "shared" ? "Manage links" : "Share";
      actions.append(manage);
      if (doc.visibility === "shared") {
        const stop = document.createElement("button");
        stop.className = "btn btn-sm btn-ghost";
        stop.textContent = "Revoke all";
        stop.onclick = () => withBusy(stop, async () => {
          if (!confirm("Revoke every active link for " + doc.title + "?")) return;
          await apiJson("/api/docs/" + doc.id, { method: "PATCH", body: JSON.stringify({ visibility: "private" }) });
          await refreshDocs();
        });
        actions.append(stop);
      }

      const delBtn = document.createElement("button");
      delBtn.className = "btn btn-sm btn-ghost btn-danger";
      delBtn.type = "button";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", () => {
        if (delBtn.dataset.confirm !== "1") {
          delBtn.dataset.confirm = "1";
          delBtn.textContent = "Confirm?";
          setTimeout(() => {
            delBtn.dataset.confirm = "";
            delBtn.textContent = "Delete";
          }, 3000);
          return;
        }
        withBusy(delBtn, async () => {
          await apiJson(`/api/docs/${encodeURIComponent(doc.id)}`, { method: "DELETE" });
          showToast(`Deleted /${doc.id}.html`);
          await refreshDocs();
        });
      });
      actions.append(delBtn);

      row.append(info, actions);
      listEl.append(row);
    }
  }

  async function checkSession() {
    const auth = await apiJson("/api/auth");
    if (auth.authenticated) {
      role = auth.role;
      document.getElementById("new-document").hidden = role === "reader";
      loginCard.hidden = true;
      docsSection.hidden = false;
      controls.hidden = false;
      await refreshDocs();
    } else {
      allDocs = [];
      searchInput.value = "";
      renderList();
      loginCard.hidden = false;
      docsSection.hidden = true;
      controls.hidden = true;
    }
  }

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    loginError.hidden = true;
    const tokenInput = document.getElementById("owner-token");
    try {
      await apiJson("/api/auth", {
        method: "POST",
        body: JSON.stringify({ token: tokenInput.value }),
      });
      tokenInput.value = "";
      await checkSession();
    } catch (err) {
      loginError.textContent = err.message;
      loginError.hidden = false;
    }
  });

  logoutBtn.addEventListener("click", () =>
    withBusy(logoutBtn, async () => {
      await apiJson("/api/auth", { method: "DELETE" });
      await checkSession();
    })
  );

  searchInput.addEventListener("input", renderList);

  await checkSession();
}

/* ==================== Viewer ==================== */

async function initViewer() {
  const el = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const slug = location.pathname.match(/^\/([a-z0-9-]+)\.html$/)?.[1] || params.get("id");
  const endpoint = "/api/docs/" + encodeURIComponent(slug);
  const key = params.get("s");
  const query = key ? "?s=" + encodeURIComponent(key) : "";
  const frame = el("doc-frame"), panel = el("history-panel"), dialog = el("sharing");
  const source = el("source"), baseline = el("baseline");
  let meta, active, html, loadId = 0, viewId = 0, mode = "preview";
  let width = "full";
  const cache = new Map();

  function toggleHistory(open) {
    panel.hidden = !open;
    el("history").setAttribute("aria-expanded", String(open));
  }

  async function snapshot(version) {
    if (cache.has(version)) return cache.get(version);
    const res = await fetch(endpoint + "/v/" + version + query, { cache: "no-store" });
    if (!res.ok) throw new Error("Unable to open v" + version + ". Check access and refresh.");
    const value = await res.text();
    // Bound retained content. Guest requests always recheck link access.
    if (!key) {
      if (cache.size >= 4) cache.delete(cache.keys().next().value);
      cache.set(version, value);
    }
    return value;
  }

  function renderHistory() {
    const pinned = !meta.isOwner && !meta.member && meta.shareVersion;
    const label = pinned ? "Shared · v" + meta.shareVersion : "Shared";
    el("visibility").textContent = meta.visibility === "private" ? "Private" : label;
    el("visibility").className = "badge badge-" + meta.visibility;
    el("doc-title").textContent = meta.title;
    el("history").title = "/" + slug + ".html";
    el("revision").textContent = "v" + active + (pinned ? " · Pinned" : active === meta.latest ? " · Latest" : "");
    el("dashboard").hidden = !meta.isOwner && !meta.member;
    el("share").hidden = !meta.isOwner;
    el("edit").hidden = el("duplicate").hidden = !meta.writable;
    el("copy-source").textContent = "Copy " + meta.format.toUpperCase();
    el("download").title = "Download " + meta.format.toUpperCase();
    el("download").setAttribute("aria-label", el("download").title);
    el("restore").hidden = !meta.writable || active === meta.latest;
    el("restore").textContent = "Restore v" + active + " as a new version";
    document.querySelector('[data-mode="compare"]').hidden = meta.versions.length < 2;
    el("version-list").replaceChildren();
    baseline.replaceChildren();
    for (const item of [...meta.versions].reverse()) {
      const btn = document.createElement("button");
      btn.className = "version-item" + (item.v === active ? " active" : "");
      btn.setAttribute("aria-current", String(item.v === active));
      const top = document.createElement("span");
      top.className = "version-item-top";
      top.textContent = "v" + item.v + (pinned ? " · Pinned" : item.v === meta.latest ? " · Latest" : "");
      const time = document.createElement("span");
      time.className = "muted";
      time.textContent = formatTime(item.at);
      if (hasDraft(meta, item.v)) top.textContent += " · Local draft";
      top.append(time);
      const note = document.createElement("span");
      note.className = "version-item-note";
      note.textContent = item.note || item.file;
      btn.append(top, note);
      btn.onclick = () => {
        toggleHistory(false);
        el("history").focus();
        if (active !== item.v) selectVersion(item.v).catch(err => showToast(err.message));
      };
      el("version-list").append(btn);
      if (item.v !== active) baseline.add(new Option("v" + item.v, item.v));
    }
    baseline.value = active > 1 ? active - 1 : meta.latest;
  }

  async function selectVersion(version) {
    const request = ++loadId;
    let next;
    el("workbench").inert = true;
    try {
      next = await snapshot(version);
    } finally {
      if (request === loadId) el("workbench").inert = false;
    }
    if (request !== loadId) return;
    active = version;
    html = next;
    const url = new URL(location.href);
    if (active === meta.latest) url.searchParams.delete("v");
    else url.searchParams.set("v", active);
    history.replaceState(null, "", url);
    renderHistory();
    // Never parse document HTML on the host origin.
    frame.srcdoc = preview(html, meta.format);
    resetData();
    el("stage").hidden = el("workbench").hidden = false;
    await setView(mode);
  }

  function applyWidth() {
    if (mode === "preview" && width !== "full") el("stage").dataset.width = width;
    else delete el("stage").dataset.width;
    document.querySelectorAll("[data-width][aria-pressed]").forEach(btn => {
      btn.setAttribute("aria-pressed", String(btn.dataset.width === width));
    });
  }

  async function setView(next) {
    const request = ++viewId;
    mode = next;
    document.querySelectorAll("[data-mode]").forEach(btn => {
      btn.setAttribute("aria-pressed", String(btn.dataset.mode === mode));
    });
    applyWidth();
    el("data-bar").hidden = !meta.writable || mode !== "preview" || active !== meta.latest || meta.format !== "html" || !html.includes("data-agent-state");
    frame.hidden = el("devices").hidden = el("focus").hidden = mode !== "preview";
    el("code-view").hidden = mode === "preview";
    el("copy-source").hidden = mode !== "source";
    el("compare-controls").hidden = mode !== "compare";
    el("source-label").textContent = slug + "." + meta.format + " · v" + active;
    el("change-summary").textContent = "";
    source.textContent = mode === "source" ? html : "";
    source.scrollTop = source.scrollLeft = 0;
    if (mode !== "compare") return;
    source.textContent = "Loading…";
    try {
      const older = await snapshot(Number(baseline.value));
      if (request !== viewId) return;
      el("change-summary").textContent = showDiff(source, older, html);
    } catch (err) {
      if (request === viewId) source.textContent = err.message;
    }
  }

  document.querySelectorAll("[data-mode]").forEach(btn => btn.onclick = () => setView(btn.dataset.mode));
  document.querySelectorAll("button[data-width]").forEach(btn => btn.onclick = () => {
    width = btn.dataset.width;
    applyWidth();
  });
  baseline.onchange = () => setView("compare");
  el("history").onclick = () => {
    if (panel.hidden) renderHistory();
    toggleHistory(panel.hidden);
  };
  document.addEventListener("click", event => {
    if (!event.target.closest(".identity")) toggleHistory(false);
  });
  window.addEventListener("blur", () => toggleHistory(false));
  el("focus").onclick = () => {
    el("workbench").hidden = true;
    el("unfocus").hidden = false;
    el("unfocus").focus();
  };
  el("unfocus").onclick = () => {
    el("workbench").hidden = false;
    el("unfocus").hidden = true;
    el("focus").focus();
  };
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    if (!panel.hidden) {
      toggleHistory(false);
      el("history").focus();
    }
    if (!el("unfocus").hidden) el("unfocus").click();
  });
  el("copy-source").onclick = () => copyText(html, "Source copied");
  el("download").onclick = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([html], { type: "application/octet-stream" }));
    link.download = slug + "-v" + active + "." + meta.format;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  };

  el("duplicate").onclick = () => {
    toggleHistory(false);
    el("copy-error").textContent = "";
    el("new-title").value = ("Copy of " + meta.title).slice(0, 160);
    el("new-slug").value = "";
    el("remix-note").textContent = "Start at v1 using the source from v" + active + ". History and links stay with the original.";
    el("remix").showModal();
    el("new-slug").focus();
  };
  el("remix-form").onsubmit = async event => {
    event.preventDefault();
    const button = el("create-copy");
    if (button.disabled) return;
    button.disabled = true;
    el("copy-error").textContent = "";
    try {
      const doc = await apiJson("/api/docs", {
        method: "POST",
        body: JSON.stringify({
          slug: el("new-slug").value,
          title: el("new-title").value,
          visibility: "private",
          format: meta.format, content: html,
        }),
      });
      location.assign("/" + encodeURIComponent(doc.id) + ".html");
    } catch (err) {
      el("copy-error").textContent = err.message;
    } finally {
      button.disabled = false;
    }
  };

  el("restore").onclick = () => withBusy(el("restore"), async () => {
    const target = active;
    const baseVersion = meta.latest;
    if (!confirm("Copy v" + target + " into v" + (baseVersion + 1) + "? All previous versions will remain.")) return;
    toggleHistory(false);
    const result = await apiJson(endpoint, {
      method: "PUT",
      body: JSON.stringify({ restoreVersion: target, baseVersion }),
    });
    meta = { ...result, provider: meta.provider, draftSpace: meta.draftSpace };
    mode = "preview";
    await selectVersion(result.version);
    showToast("Restored v" + target + " as v" + result.version);
  });

  const current = () => ({ meta, html, active, slug });
  const resetData = connectData({ frame, endpoint, apiJson, current });
  initEditor({ endpoint, apiJson, current, snapshot, selectVersion, setMeta: result => {
    meta = { ...result, provider: meta.provider, draftSpace: meta.draftSpace };
    mode = "preview";
  }, showToast });
  el("share").onclick = sharing({ dialog, current, endpoint, apiJson, update(result) {
    meta = { ...result, provider: meta.provider, draftSpace: meta.draftSpace };
    renderHistory();
  } });

  async function loadDoc() {
    try {
      if (!slug) throw new Error("Invalid document URL");
      meta = await apiJson(endpoint + (query ? query + "&" : "?") + "meta=1");
      document.title = meta.title + " · Agent Docs";
      const requested = Number(params.get("v"));
      await selectVersion(meta.versions.some(item => item.v === requested) ? requested : meta.latest);
      el("viewer-state").hidden = true;
      if (meta.isOwner && location.hash === "#share") {
        history.replaceState(null, "", location.pathname + location.search);
        el("share").click();
      }
    } catch (err) {
      const login = err.status === 404 && !key && !(await apiJson("/api/auth").catch(() => ({}))).authenticated;
      el("state-heading").textContent = login ? "Private document" : "Document unavailable";
      el("state-message").textContent = login ? "Sign in with your owner password or team access token." : err.message;
      el("viewer-login-form").hidden = !login;
      el("viewer-state").hidden = false;
    }
  }

  el("viewer-login-form").onsubmit = async event => {
    event.preventDefault();
    const input = el("viewer-owner-token");
    el("viewer-login-error").hidden = true;
    try {
      await apiJson("/api/auth", { method: "POST", body: JSON.stringify({ token: input.value }) });
      input.value = "";
      await loadDoc();
    } catch (err) {
      el("viewer-login-error").textContent = err.message;
      el("viewer-login-error").hidden = false;
    }
  };
  await loadDoc();
}

if (pageType === "dashboard") initDashboard().catch(err => showToast(err.message));
if (pageType === "viewer") initViewer().catch(err => showToast(err.message));
