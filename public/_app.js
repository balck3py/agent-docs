import { pageScroller } from "./_scroll.js";
import { themeFrame } from "./_theme.js";
import { isAdaptive, themedPage } from "./_palette.js";
import { preview } from "./_formats.js";
import { injectMermaidHtml } from "./_mermaid.js";
import { sharing } from "./_links.js";
import { connectData } from "./_data.js";
import { downloadHtml, printPdf } from "./_download.js";
import { readerSettings, watchVersions } from "./_reading.js";
import { showToast, formatTime, apiJson, withBusy } from "./_ui.js";

/* ==================== Viewer ==================== */

async function initViewer() {
  const el = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const slug = location.pathname.match(/\/([a-z0-9-]+)\.html$/)?.[1] || params.get("id");
  const endpoint = "/api/docs/" + encodeURIComponent(slug);
  const key = params.get("s");
  const query = key ? "?s=" + encodeURIComponent(key) : "";
  const frame = el("doc-frame"), panel = el("history-panel"), dialog = el("sharing");
  const menu = el("download-menu");
  const applyTheme = themeFrame(frame);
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

  const nav = el("reader-path"), ancestors = el("ancestors"), more = el("more-folders");
  function fitPath() {
    if (!nav.clientWidth) return;
    // Measure the full path, then collapse only ancestors if the title needs room.
    ancestors.removeAttribute("popover");
    more.hidden = true;
    if (!ancestors.childElementCount || !ancestors.showPopover) return;
    const current = nav.lastElementChild;
    if (current.scrollWidth > current.clientWidth) {
      ancestors.setAttribute("popover", "auto");
      more.hidden = false;
    }
  }
  new ResizeObserver(fitPath).observe(nav.parentElement);

  function renderPath() {
    const trail = !key && meta.isOwner ? meta.folderPath || [] : [];
    nav.hidden = !trail.length;
    const links = trail.map(folder => {
      const link = document.createElement("a");
      link.href = "/" + encodeURIComponent(folder.slug);
      link.textContent = link.title = folder.name;
      link.dir = "auto";
      return link;
    });
    const current = links.pop();
    ancestors.replaceChildren(...links);
    nav.replaceChildren(more, ancestors);
    if (current) nav.append(current);
    fitPath();
    // Use authenticated metadata, never the incoming folder prefix, as the source of truth.
    const url = new URL(location.href);
    url.pathname = (current?.pathname || "") + "/" + meta.id + ".html";
    if (active === meta.latest) url.searchParams.delete("v");
    else url.searchParams.set("v", active);
    history.replaceState(null, "", url);
    el("history").title = meta.title + " · " + decodeURIComponent(url.pathname);
  }

  function renderHistory() {
    refreshNotice();
    const pinned = !meta.isOwner && !meta.member && meta.shareVersion;
    const label = pinned ? "Shared · v" + meta.shareVersion : "Shared";
    el("visibility").textContent = meta.visibility === "private" ? "Private" : label;
    el("visibility").className = "badge badge-" + meta.visibility;
    el("doc-title").textContent = meta.title;
    renderPath();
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
    renderHistory();
    // Never parse document HTML on the host origin.
    let page = applyTheme(preview(html, meta.format), html, meta.format);
    if (meta.format === "html") page = injectMermaidHtml(page, html);
    el("stage").dataset.mode = frame.dataset.mode;
    display(page, meta, version);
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
  more.onclick = () => toggleHistory(false);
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

  function setToolbarHidden(hidden) {
    closeMenus();
    el("workbench").hidden = hidden;
    el("show-toolbar").hidden = !hidden;
    if (hidden && ancestors.popover) ancestors.hidePopover();
  }
  function toggleToolbar() {
    const hidden = !el("workbench").hidden;
    setToolbarHidden(hidden);
    settings.rememberToolbarHidden(hidden);
    el(hidden ? "show-toolbar" : "hide-toolbar").focus({ preventScroll: true });
  }
  el("hide-toolbar").onclick = toggleToolbar;
  el("show-toolbar").onclick = toggleToolbar;

  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || document.querySelector("dialog[open]") || ancestors.popover && ancestors.matches(":popover-open")) return;
    if (!menu.hidden) {
      toggleDownloads(false);
      el("download").focus();
    } else if (!panel.hidden) {
      toggleHistory(false);
      el("history").focus();
    } else if (!el("show-toolbar").hidden) toggleToolbar();
  });

  function exportPage(target) {
    let page = preview(html, meta.format);
    if (meta.format === "html") page = injectMermaidHtml(page, html);
    return isAdaptive(html, meta.format) ? themedPage(page, target) : page;
  }

  el("download-html").onclick = () => {
    toggleDownloads(false);
    downloadHtml(exportPage("download"), slug + "-v" + active);
  };
  el("download-pdf").onclick = () => {
    toggleDownloads(false);
    printPdf(exportPage("print"), showToast);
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
      const duplicate = meta.writable && location.hash === "#duplicate";
      setToolbarHidden(!manageLinks && !duplicate && settings.toolbarHidden());
      if (manageLinks || duplicate) {
        history.replaceState(null, "", location.pathname + location.search);
        el(manageLinks ? "share" : "duplicate").click();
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

initViewer().catch(err => showToast(err.message));
