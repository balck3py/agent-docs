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

      const toggleBtn = document.createElement("button");
      toggleBtn.className = "btn btn-sm";
      toggleBtn.type = "button";
      toggleBtn.textContent = doc.visibility === "shared" ? "Make Private" : "Share";
      toggleBtn.addEventListener("click", () =>
        withBusy(toggleBtn, async () => {
          if (doc.visibility !== "shared") {
            location.assign(link.href + "#share");
            return;
          }

          await apiJson(`/api/docs/${encodeURIComponent(doc.id)}`, {
            method: "PATCH",
            body: JSON.stringify({ visibility: "private" }),
          });
          showToast("Set to private (share links revoked)");
          await refreshDocs();
        })
      );

      actions.append(toggleBtn);

      if (doc.visibility === "shared") {
        const copyShareBtn = document.createElement("button");
        copyShareBtn.className = "btn btn-sm btn-ghost";
        copyShareBtn.type = "button";
        copyShareBtn.textContent = "Copy Share";
        copyShareBtn.addEventListener("click", () =>
          withBusy(copyShareBtn, async () => {
            const meta = await apiJson(`/api/docs/${encodeURIComponent(doc.id)}?meta=1`);
            if (meta.shareUrl) await copyText(meta.shareUrl, "Share link copied");
          })
        );

        const rotateBtn = document.createElement("button");
        rotateBtn.className = "btn btn-sm btn-ghost";
        rotateBtn.type = "button";
        rotateBtn.textContent = "Rotate";
        rotateBtn.addEventListener("click", () =>
          withBusy(rotateBtn, async () => {
            const updated = await apiJson(`/api/docs/${encodeURIComponent(doc.id)}`, {
              method: "PATCH",
              body: JSON.stringify({ rotateShareKey: true }),
            });
            if (updated.shareUrl) await copyText(updated.shareUrl, "New share link copied");
          })
        );
        actions.append(copyShareBtn, rotateBtn);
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
      loginCard.hidden = true;
      docsSection.hidden = false;
      controls.hidden = false;
      await refreshDocs();
    } else {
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

// Trim equal lines first. Bound the LCS table for large generated pages.
function diffLines(before, after) {
  const a = before.split("\n"), b = after.split("\n");
  let start = 0, endA = a.length, endB = b.length;
  while (start < endA && start < endB && a[start] === b[start]) start++;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const rows = endA - start, cols = endB - start;
  const chunks = [];
  function emit(kind, lines) {
    if (!lines.length) return;
    chunks.push({ kind, text: lines.join("\n") + "\n" });
  }
  const coarse = (rows + 1) * (cols + 1) > 500000 || rows + cols > 5000;
  if (coarse) {
    emit("removed", a.slice(start, endA));
    emit("added", b.slice(start, endB));
  } else {
    const lengths = Array.from({ length: rows + 1 }, () => new Uint16Array(cols + 1));
    for (let i = rows - 1; i >= 0; i--) {
      for (let j = cols - 1; j >= 0; j--) {
        lengths[i][j] = a[start+i] === b[start+j] ? 1 + lengths[i+1][j+1]
          : Math.max(lengths[i+1][j], lengths[i][j+1]);
      }
    }
    let i = 0, j = 0;
    while (i < rows || j < cols) {
      if (i < rows && j < cols && a[start+i] === b[start+j]) {
        emit("same", ["  " + a[start+i]]);
        i++;
        j++;
      } else if (j === cols || (i < rows && lengths[i+1][j] >= lengths[i][j+1])) {
        emit("removed", ["− " + a[start+i++]]);
      } else {
        emit("added", ["+ " + b[start+j++]]);
      }
    }
  }
  return { chunks, start, coarse };
}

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
    const pinned = !meta.isOwner && meta.shareVersion;
    const label = meta.shareVersion ? "Shared · v" + meta.shareVersion : "Shared · All";
    el("visibility").textContent = meta.visibility === "private" ? "Private" : label;
    el("visibility").className = "badge badge-" + meta.visibility;
    el("doc-title").textContent = meta.title;
    el("history").title = "/" + slug + ".html";
    el("revision").textContent = "v" + active + (pinned ? " · Pinned" : active === meta.latest ? " · Latest" : "");
    el("duplicate").hidden = el("share").hidden = el("dashboard").hidden = !meta.isOwner;
    el("restore").hidden = !meta.isOwner || active === meta.latest;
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
    frame.srcdoc = html;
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
    frame.hidden = el("devices").hidden = el("focus").hidden = mode !== "preview";
    el("code-view").hidden = mode === "preview";
    el("copy-source").hidden = mode !== "source";
    el("compare-controls").hidden = mode !== "compare";
    el("source-label").textContent = slug + ".html · v" + active;
    el("change-summary").textContent = "";
    source.textContent = mode === "source" ? html : "";
    source.scrollTop = source.scrollLeft = 0;
    if (mode !== "compare") return;
    source.textContent = "Loading…";
    try {
      const older = await snapshot(Number(baseline.value));
      if (request !== viewId) return;
      const { chunks, start, coarse } = diffLines(older, html);
      source.replaceChildren();
      if (!chunks.length) source.textContent = "Identical HTML";
      else el("change-summary").textContent = (coarse ? "Changed block" : "Changes") + " from line " + (start + 1);
      for (const chunk of chunks) {
        const line = document.createElement("span");
        line.className = chunk.kind;
        line.textContent = chunk.text;
        source.append(line);
      }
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
  el("history").onclick = () => toggleHistory(panel.hidden);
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
  el("copy-source").onclick = () => copyText(html, "HTML copied");
  el("download").onclick = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    link.download = slug + "-v" + active + ".html";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  };

  el("duplicate").onclick = () => {
    toggleHistory(false);
    el("copy-error").textContent = "";
    el("new-title").value = ("Copy of " + meta.title).slice(0, 160);
    el("new-slug").value = "";
    el("remix-note").textContent = "Start at v1 using the HTML from v" + active + ". History and links stay with the original.";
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
          content: html,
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
    mode = "preview";
    await selectVersion(result.version);
    showToast("Restored v" + target + " as v" + result.version);
  });

  function updateScope() {
    const single = el("scope").value === "single";
    const same = meta.shareUrl && (single ? meta.shareVersion === active : !meta.shareVersion);
    el("scope-info").textContent = single
      ? "Anyone with the link can read this snapshot and download its HTML. Other versions stay private."
      : "Anyone with the link can read and download past, current and future versions.";
    if (meta.shareUrl && !same) el("scope-info").textContent += " The previous link will stop working.";
    el("apply-share").hidden = !!same;
    el("apply-share").textContent = meta.shareUrl ? "Replace link" : "Create link";
  }

  function renderSharing() {
    el("current-link").hidden = !meta.shareUrl;
    el("share-url").value = meta.shareUrl || "";
    el("access-info").textContent = !meta.shareUrl ? "Private · Only you and your agents have access."
      : meta.shareVersion ? "Current link · Only v" + meta.shareVersion : "Current link · All versions";
    el("scope").options[0].textContent = "Only v" + active;
    el("scope").value = meta.shareUrl && !meta.shareVersion ? "all" : "single";
    updateScope();
  }

  el("scope").onchange = updateScope;
  el("share").onclick = () => {
    if (!Object.hasOwn(meta, "shareVersion")) {
      showToast("Upgrade the Agent Docs API before sharing.");
      return;
    }
    el("feedback").textContent = "";
    renderSharing();
    dialog.showModal();
  };
  el("copy-link").onclick = async () => {
    try {
      await navigator.clipboard.writeText(el("share-url").value);
      el("feedback").textContent = "Link copied";
    } catch {
      el("share-url").select();
      el("feedback").textContent = "Copy the selected link manually.";
    }
  };

  async function changeAccess(body) {
    const controls = dialog.querySelectorAll("button,select");
    controls.forEach(b => b.disabled = true);
    el("feedback").textContent = "Saving…";
    try {
      meta = await apiJson(endpoint, { method: "PATCH", body: JSON.stringify(body) });
      renderHistory();
      renderSharing();
      el("feedback").textContent = meta.shareUrl ? "Link ready" : "Link revoked";
    } catch (err) {
      el("feedback").textContent = err.message;
    } finally {
      controls.forEach(b => b.disabled = false);
    }
  }

  el("apply-share").onclick = () => changeAccess({
    visibility: "shared",
    shareVersion: el("scope").value === "single" ? active : null,
  });
  el("rotate").onclick = () => changeAccess({ rotateShareKey: true });
  el("revoke").onclick = () => changeAccess({ visibility: "private" });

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
      el("state-message").textContent = login ? "Enter your owner password to view this document." : err.message;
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
