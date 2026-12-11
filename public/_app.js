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
    showToast("Copy failed — select from address bar");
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
      badge.textContent = doc.visibility === "shared" ? "Shared" : "Private";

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
          const nextVis = doc.visibility === "shared" ? "private" : "shared";
          const updated = await apiJson(`/api/docs/${encodeURIComponent(doc.id)}`, {
            method: "PATCH",
            body: JSON.stringify({ visibility: nextVis }),
          });
          if (updated.shareUrl) {
            await copyText(updated.shareUrl, "Shared — link copied");
          } else {
            showToast("Set to private (share links revoked)");
          }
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

async function initViewer() {
  const match = /^\/([a-z0-9-]+)\.html$/.exec(window.location.pathname);
  const params = new URLSearchParams(window.location.search);
  const slug = match ? match[1] : params.get("id");
  const shareKey = params.get("s");
  const requestedVer = params.get("v") ? Number(params.get("v")) : null;

  const pill = document.getElementById("version-pill");
  const pillToggle = document.getElementById("pill-toggle");
  const pillMenu = document.getElementById("pill-menu");
  const pillSlug = document.getElementById("pill-slug");
  const pillVer = document.getElementById("pill-ver");
  const menuTitle = document.getElementById("menu-title");
  const menuVisibility = document.getElementById("menu-visibility");
  const versionList = document.getElementById("version-list");
  const ownerBar = document.getElementById("owner-bar");
  const shareToggleBtn = document.getElementById("viewer-share-toggle");
  const copyShareBtn = document.getElementById("viewer-copy-share");
  const rotateShareBtn = document.getElementById("viewer-rotate-share");
  const stateOverlay = document.getElementById("viewer-state");
  const stateHeading = document.getElementById("state-heading");
  const stateMessage = document.getElementById("state-message");
  const viewerLoginForm = document.getElementById("viewer-login-form");
  const viewerLoginError = document.getElementById("viewer-login-error");
  const frame = document.getElementById("doc-frame");

  const versionCache = new Map();
  let currentMeta = null;
  let activeVersion = null;

  function showState(heading, message, { allowLogin = false } = {}) {
    stateHeading.textContent = heading;
    stateMessage.textContent = message;
    viewerLoginForm.hidden = !allowLogin;
    stateOverlay.hidden = false;
    pill.hidden = true;
  }

  function updateHistoryUrl(ver) {
    const nextUrl = new URL(window.location.href);
    if (ver === currentMeta.latest) {
      nextUrl.searchParams.delete("v");
    } else {
      nextUrl.searchParams.set("v", String(ver));
    }
    history.replaceState(null, "", nextUrl.toString());
  }

  async function renderVersion(ver) {
    activeVersion = ver;
    const isLatest = ver === currentMeta.latest;
    pillVer.textContent = isLatest ? `v${ver} · Latest` : `v${ver}`;
    updateHistoryUrl(ver);
    renderVersionMenu();

    let html = versionCache.get(ver);
    if (html === undefined) {
      const qs = shareKey ? `?s=${encodeURIComponent(shareKey)}` : "";
      const res = await fetch(`/api/docs/${encodeURIComponent(slug)}/v/${ver}${qs}`, {
        credentials: "same-origin",
      });
      if (!res.ok) {
        showToast(`Failed to load v${ver}`);
        return;
      }
      html = await res.text();
      versionCache.set(ver, html);
    }
    if (activeVersion !== ver) return;
    frame.srcdoc = html;
  }

  function renderVersionMenu() {
    menuTitle.textContent = currentMeta.title || currentMeta.id;
    menuVisibility.textContent = currentMeta.visibility === "shared" ? "Shared" : "Private";
    menuVisibility.className = `badge ${currentMeta.visibility === "shared" ? "badge-shared" : "badge-private"}`;

    versionList.replaceChildren();
    const sorted = [...(currentMeta.versions || [])].sort((a, b) => b.v - a.v);
    for (const item of sorted) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `version-item${item.v === activeVersion ? " active" : ""}`;
      btn.setAttribute("role", "menuitem");

      const top = document.createElement("div");
      top.className = "version-item-top";
      const verLabel = document.createElement("span");
      verLabel.textContent = item.v === currentMeta.latest ? `v${item.v} (Latest)` : `v${item.v}`;
      const timeLabel = document.createElement("span");
      timeLabel.className = "muted";
      timeLabel.textContent = formatTime(item.at);
      top.append(verLabel, timeLabel);

      const note = document.createElement("div");
      note.className = "version-item-note";
      note.textContent = item.note || item.file;

      btn.append(top, note);
      btn.addEventListener("click", async () => {
        pillMenu.hidden = true;
        pillToggle.setAttribute("aria-expanded", "false");
        await renderVersion(item.v);
      });
      versionList.append(btn);
    }

    if (currentMeta.isOwner) {
      ownerBar.hidden = false;
      const isShared = currentMeta.visibility === "shared";
      shareToggleBtn.textContent = isShared ? "Make Private" : "Share";
      copyShareBtn.hidden = !isShared;
      rotateShareBtn.hidden = !isShared;
    } else {
      ownerBar.hidden = true;
    }
  }

  async function loadDoc() {
    if (!slug) {
      showState("Not Found", "Invalid document URL.");
      return;
    }
    const qs = new URLSearchParams({ meta: "1" });
    if (shareKey) qs.set("s", shareKey);
    try {
      currentMeta = await apiJson(`/api/docs/${encodeURIComponent(slug)}?${qs.toString()}`);
    } catch (err) {
      if (err.status === 404 && !shareKey) {
        const auth = await apiJson("/api/auth").catch(() => ({ authenticated: false }));
        if (!auth.authenticated) {
          showState("Private Document", "Sign in with your owner token to view this document.", { allowLogin: true });
          return;
        }
      }
      showState("404 · Not Found", "This document does not exist or your access link has been revoked.");
      return;
    }

    document.title = currentMeta.title ? `${currentMeta.title} · Agent Docs` : `${slug} · Agent Docs`;
    stateOverlay.hidden = true;
    pill.hidden = false;
    pillSlug.textContent = `/${currentMeta.id}.html`;

    const validRequested =
      requestedVer && (currentMeta.versions || []).some((v) => v.v === requestedVer)
        ? requestedVer
        : currentMeta.latest;
    await renderVersion(validRequested);
  }

  pillToggle.addEventListener("click", () => {
    const nextOpen = pillMenu.hidden;
    pillMenu.hidden = !nextOpen;
    pillToggle.setAttribute("aria-expanded", String(nextOpen));
  });

  document.addEventListener("click", (e) => {
    if (!pill.contains(e.target)) {
      pillMenu.hidden = true;
      pillToggle.setAttribute("aria-expanded", "false");
    }
  });

  shareToggleBtn.addEventListener("click", () =>
    withBusy(shareToggleBtn, async () => {
      const nextVis = currentMeta.visibility === "shared" ? "private" : "shared";
      currentMeta = await apiJson(`/api/docs/${encodeURIComponent(slug)}`, {
        method: "PATCH",
        body: JSON.stringify({ visibility: nextVis }),
      });
      renderVersionMenu();
      if (currentMeta.shareUrl) {
        await copyText(currentMeta.shareUrl, "Shared — link copied");
      } else {
        showToast("Set to private");
      }
    })
  );

  copyShareBtn.addEventListener("click", () =>
    withBusy(copyShareBtn, async () => {
      if (currentMeta?.shareUrl) await copyText(currentMeta.shareUrl, "Share link copied");
    })
  );

  rotateShareBtn.addEventListener("click", () =>
    withBusy(rotateShareBtn, async () => {
      currentMeta = await apiJson(`/api/docs/${encodeURIComponent(slug)}`, {
        method: "PATCH",
        body: JSON.stringify({ rotateShareKey: true }),
      });
      renderVersionMenu();
      if (currentMeta.shareUrl) await copyText(currentMeta.shareUrl, "New share link copied");
    })
  );

  viewerLoginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    viewerLoginError.hidden = true;
    const input = document.getElementById("viewer-owner-token");
    try {
      await apiJson("/api/auth", {
        method: "POST",
        body: JSON.stringify({ token: input.value }),
      });
      input.value = "";
      await loadDoc();
    } catch (err) {
      viewerLoginError.textContent = err.message;
      viewerLoginError.hidden = false;
    }
  });

  await loadDoc();
}

if (pageType === "dashboard") {
  initDashboard().catch((err) => showToast(err.message));
} else if (pageType === "viewer") {
  initViewer().catch((err) => showToast(err.message));
}
