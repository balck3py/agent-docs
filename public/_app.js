import { pageScroller } from "./_scroll.js";
import { preview } from "./_formats.js";
import { sharing } from "./_links.js";
import { connectData } from "./_data.js";
import { downloadHtml, printPdf } from "./_download.js";
import { readerSettings, watchVersions } from "./_reading.js";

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
    err.code = data?.error?.code;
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
  let role, readOnly;
  const create = document.getElementById("new-document");
  let openTemplates;
  create.onclick = () => withBusy(create, async () => {
    if (!openTemplates) {
      const { initTemplates } = await import("./_templates.js");
      openTemplates = initTemplates(apiJson);
    }
    openTemplates();
  });

  async function refreshDocs() {
    const data = await apiJson("/api/docs");
    readOnly = data.readOnly;
    document.getElementById("new-document").hidden = readOnly || role === "reader";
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

    countEl.textContent = `${filtered.length} document${filtered.length === 1 ? "" : "s"}${readOnly ? " · Read only" : ""}`;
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

      if (role !== "owner" || readOnly) {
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
  const menu = el("download-menu");
  const display = pageScroller(frame, el("workbench"));
  let meta, active, html, loadId = 0;
  const cache = new Map();
  const settings = readerSettings(setWidth);
  const refreshNotice = watchVersions({
    current: () => meta,
    check: () => apiJson(endpoint + (query ? query + "&" : "?") + "meta=1&check=1"),
    open: () => openDocument(null),
    showToast,
  });

  function toggleHistory(open) {
    panel.hidden = !open;
    el("history").setAttribute("aria-expanded", String(open));
  }

  async function snapshot(version) {
    if (cache.has(version)) return cache.get(version);
    const res = await fetch(endpoint + "/v/" + version + query, { cache: "no-store" });
    if (!res.ok) throw new Error("Unable to open v" + version + ". Check access and refresh.");
    return res.text();
  }

  function renderHistory() {
    refreshNotice();
    const pinned = !meta.isOwner && !meta.member && meta.shareVersion;
    const label = pinned ? "Shared · v" + meta.shareVersion : "Shared";
    el("visibility").textContent = meta.visibility === "private" ? "Private" : label;
    el("visibility").className = "badge badge-" + meta.visibility;
    el("doc-title").textContent = meta.title;
    el("history").title = "/" + slug + ".html";
    el("revision").textContent = "v" + active + (pinned ? " · Pinned" : active === meta.latest ? " · Latest" : "");
    el("dashboard").hidden = !meta.isOwner && !meta.member;
    el("share").hidden = !meta.isOwner;
    el("duplicate").hidden = !meta.writable;
    el("restore").hidden = !meta.writable || active === meta.latest;
    el("restore").textContent = "Restore v" + active + " as a new version";
    el("version-list").replaceChildren();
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
    }
  }

  // Initial view and explicit updates get content and authorized metadata in
  // one request. Later history switches need only a single raw snapshot.
  async function openDocument(requested) {
    const request = ++loadId;
    const args = new URLSearchParams(query);
    if (requested) args.set("v", requested);
    let doc;
    try {
      doc = await apiJson(endpoint + (args.size ? "?" + args : ""));
    } catch (err) {
      if (!requested || err.code !== "VERSION_NOT_FOUND") throw err;
      doc = await apiJson(endpoint + query);
    }
    if (request !== loadId) return;
    if (meta && doc.createdAt !== meta.createdAt) cache.clear();
    const { content, ...details } = doc;
    meta = details;
    document.title = meta.title + " · Agent Docs";
    showVersion(doc.version, content);
  }

  async function selectVersion(version) {
    const request = ++loadId;
    el("workbench").inert = true;
    try {
      const next = await snapshot(version);
      if (request === loadId) showVersion(version, next);
    } finally {
      el("workbench").inert = false;
    }
  }

  function showVersion(version, content) {
    active = version;
    html = content;
    if (!key && !cache.has(version)) {
      if (cache.size >= 4) cache.delete(cache.keys().next().value);
      cache.set(version, content);
    }
    const url = new URL(location.href);
    if (active === meta.latest) url.searchParams.delete("v");
    else url.searchParams.set("v", active);
    history.replaceState(null, "", url);
    renderHistory();
    // Never parse document HTML on the host origin.
    display(preview(html, meta.format), meta, version);
    resetData();
    el("data-bar").hidden = !meta.writable || active !== meta.latest || meta.format !== "html" || !html.includes("data-agent-state");
    el("stage").hidden = false;
  }

  function setWidth(width) {
    el("stage").dataset.width = width;
    for (const button of el("layouts").children) {
      button.setAttribute("aria-pressed", String(button.dataset.width === width));
    }
  }
  for (const button of el("layouts").children) {
    button.onclick = () => settings.choose(button.dataset.width);
  }

  function toggleDownloads(open) {
    menu.hidden = !open;
    el("download").setAttribute("aria-expanded", String(open));
  }
  function closeMenus() {
    toggleHistory(false);
    toggleDownloads(false);
  }
  el("history").onclick = () => toggleHistory(panel.hidden);
  el("download").onclick = () => toggleDownloads(menu.hidden);
  document.addEventListener("click", event => {
    if (!event.target.closest(".identity")) toggleHistory(false);
    if (!event.target.closest(".downloads")) toggleDownloads(false);
  });
  window.addEventListener("blur", closeMenus);
  document.addEventListener("focusin", event => {
    if (!event.target.closest(".downloads")) toggleDownloads(false);
    if (!event.target.closest(".identity")) toggleHistory(false);
  });

  // Browsers require a user gesture for native fullscreen. On first load
  // fill the tab, then use the Fullscreen API on an explicit button click.
  function immersive(on) {
    closeMenus();
    el("workbench").hidden = on;
    el("unfocus").hidden = !on;
  }
  el("focus").onclick = async () => {
    settings.remember(true);
    immersive(true);
    el("unfocus").focus();
    if (document.fullscreenEnabled && !document.fullscreenElement) {
      try { await document.documentElement.requestFullscreen(); }
      catch { /* In-tab reading stays available on restricted browsers. */ }
    }
  };
  el("unfocus").onclick = () => {
    settings.remember(false);
    immersive(false);
    el("focus").focus();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement) {
      settings.remember(false);
      immersive(false);
    }
  });
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
    if (!menu.hidden) {
      toggleDownloads(false);
      el("download").focus();
    } else if (!panel.hidden) {
      toggleHistory(false);
      el("history").focus();
    } else if (!el("unfocus").hidden) el("unfocus").click();
  });

  el("download-html").onclick = () => {
    toggleDownloads(false);
    downloadHtml(preview(html, meta.format), slug + "-v" + active);
  };
  el("download-pdf").onclick = () => {
    toggleDownloads(false);
    printPdf(preview(html, meta.format), showToast);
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
    meta = result;
    await selectVersion(result.version);
    showToast("Restored v" + target + " as v" + result.version);
  });

  const current = () => ({ meta, html, active, slug });
  const resetData = connectData({ frame, endpoint, apiJson, current });
  el("share").onclick = sharing({ dialog, current, endpoint, apiJson, update(result) {
    meta = result;
    renderHistory();
  } });

  async function loadDoc() {
    try {
      if (!slug) throw new Error("Invalid document URL");
      const requested = Number(params.get("v"));
      await openDocument(Number.isSafeInteger(requested) && requested > 0 ? requested : null);
      el("viewer-state").hidden = true;
      const manageLinks = meta.isOwner && location.hash === "#share";
      immersive(!manageLinks && settings.immersive());
      if (manageLinks) {
        history.replaceState(null, "", location.pathname + location.search);
        el("share").click();
      }
    } catch (err) {
      const login = err.status === 404 && !key && !(await apiJson("/api/auth").catch(() => ({}))).authenticated;
      el("state-heading").textContent = login ? "Private document" : "Document unavailable";
      el("state-message").textContent = login ? "Sign in with your owner password or team access token." : err.message;
      el("viewer-login-form").hidden = !login;
      el("viewer-state").hidden = false;
    } finally {
      el("loading").hidden = true;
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
