import { apiJson, showToast, formatTime, withBusy } from "./_ui.js";
import { covers } from "./_covers.js";
import { initTemplates } from "./_templates.js";

const el = id => document.getElementById(id);
const search = el("search-input"), list = el("docs-list"), menu = el("doc-menu");
const sort = el("sort"), format = el("format");
const openTemplates = initTemplates(apiJson);
const previews = covers();
let documents = [], filter = "all", role, readOnly = true, trigger, renameId;
const mayCreate = () => !readOnly && ["owner", "editor"].includes(role);

function view(mode) {
  list.dataset.mode = mode;
  for (const b of document.querySelectorAll("[data-view]")) {
    b.setAttribute("aria-pressed", b.dataset.view === mode);
  }
}
try { view(localStorage.getItem("ad:library-view") === "list" ? "list" : "grid"); }
catch { view("grid"); }
for (const b of document.querySelectorAll("[data-view]")) {
  b.onclick = () => {
    view(b.dataset.view);
    try { localStorage.setItem("ad:library-view", b.dataset.view); } catch {}
  };
}

function card(doc) {
  const row = el("library-item").content.firstElementChild.cloneNode(true);
  const title = doc.title || doc.id;
  const link = row.querySelector("a");
  link.href = "/" + encodeURIComponent(doc.id) + ".html";
  link.title = title + " · " + link.pathname;
  row.querySelector("strong").textContent = title;
  const time = row.querySelector("time");
  const date = new Date(doc.updatedAt);
  time.dateTime = doc.updatedAt;
  time.textContent = "Updated " + date.toLocaleDateString("en", {
    month: "short", day: "numeric", year: date.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined,
  });
  time.title = formatTime(doc.updatedAt);
  const type = (doc.format || "html").toUpperCase();
  row.querySelector(".revision").textContent = type + " · v" + doc.latest;
  const shared = doc.visibility === "shared";
  const access = row.querySelector(".access-icon");
  access.title = shared ? (doc.linkCount ? "Active links: " + doc.linkCount : "Shared") : "Private";
  access.setAttribute("role", "img");
  access.setAttribute("aria-label", access.title);
  access.innerHTML = shared
    ? '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></svg>'
    : '<svg viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>';
  const cover = row.querySelector(".cover");
  cover.querySelector("span").textContent = type;
  previews.watch(cover, doc);
  const button = row.querySelector("button");
  button.setAttribute("aria-label", "Actions for " + title);
  button.onclick = () => showActions(doc, button, link.href);
  return row;
}

function render() {
  closeActions();
  const query = search.value.trim().toLowerCase();
  const filtered = documents.filter(doc =>
    (filter === "all" || doc.visibility === filter) &&
    (format.value === "all" || (doc.format || "html") === format.value) &&
    (!query || doc.id.includes(query) || doc.title?.toLowerCase().includes(query))
  );
  for (const tab of document.querySelectorAll("[data-filter]")) {
    tab.setAttribute("aria-pressed", tab.dataset.filter === filter);
  }
  el("format-name").textContent = format.selectedOptions[0].textContent;
  el("sort-control").title = "Sort by " + sort.selectedOptions[0].textContent.toLowerCase();
  el("doc-count").textContent = filtered.length + (filtered.length === 1 ? " document" : " documents")
    + (!mayCreate() ? " · Read only" : "");
  el("clear-filters").hidden = !query && filter === "all" && format.value === "all";
  el("empty-state").hidden = filtered.length > 0;
  el("empty-state").textContent = documents.length ? "No documents match these filters."
    : mayCreate() ? "Publish a document with your agent or start with a template." : "No documents available.";
  // Filtering leaves the current snapshots mounted.
  const visible = new Set(filtered.map(doc => doc.id));
  for (const row of list.children) row.hidden = !visible.has(row.dataset.id);
}

function sortDocuments() {
  const key = sort.value;
  documents.sort((a, b) => key === "title"
    ? (a.title || a.id).localeCompare(b.title || b.id, undefined, { numeric: true })
    : Date.parse(b[key]) - Date.parse(a[key]));
}

function sortCards() {
  sortDocuments();
  // Keep keyboard navigation in the same order as the cards.
  const rows = new Map([...list.children].map(row => [row.dataset.id, row]));
  documents.forEach((doc, index) => {
    const row = rows.get(doc.id);
    if (row === list.children[index]) return;
    if (list.moveBefore) list.moveBefore(row, list.children[index]);
    else list.insertBefore(row, list.children[index]);
  });
  render();
}

function clearDocs() {
  closeActions();
  previews.clear();
  documents = [];
  list.replaceChildren();
}

async function refresh() {
  el("retry-library").hidden = true;
  el("doc-count").textContent = "Loading documents…";
  try {
    const data = await apiJson("/api/docs");
    clearDocs();
    readOnly = data.readOnly;
    documents = data.docs;
    sortDocuments();
    el("new-document").hidden = !mayCreate();
    el("starters").hidden = false;
    el("starter-heading").textContent = mayCreate() ? "Make something new" : "Templates";
    const rows = documents.map(doc => {
      const row = card(doc);
      row.dataset.id = doc.id;
      return row;
    });
    list.replaceChildren(...rows);
    render();
  } catch (err) {
    clearDocs();
    el("doc-count").textContent = err.message;
    el("retry-library").hidden = false;
  }
}

function closeActions(returnFocus = false) {
  menu.hidden = true;
  if (!trigger) return;
  trigger.setAttribute("aria-expanded", "false");
  if (returnFocus) trigger.focus({ preventScroll: true });
  trigger = null;
}

function showActions(doc, button, url) {
  const previous = trigger;
  closeActions();
  if (previous === button) return;
  trigger = button;
  trigger.setAttribute("aria-expanded", "true");
  const owner = role === "owner";
  const shared = doc.visibility === "shared";
  el("open-doc").href = url;
  el("copy-doc").href = url + "#duplicate";
  el("copy-doc").hidden = !mayCreate();
  el("manage-doc").href = url + "#share";
  el("manage-doc").hidden = !owner || (readOnly && !shared);
  el("manage-doc").querySelector("span").textContent = readOnly ? "View links" : shared ? "Manage links" : "Share";
  el("stop-sharing").hidden = !owner || readOnly || !shared;
  el("delete-doc").hidden = el("rename-doc").hidden = !owner || readOnly;
  el("copy-address").onclick = async () => {
    closeActions(true);
    try {
      await navigator.clipboard.writeText(url);
      showToast("Link copied. Access permissions unchanged.");
    } catch { prompt("Copy document link", url); }
  };
  el("rename-doc").onclick = () => {
    closeActions(true);
    renameId = doc.id;
    el("rename-title").value = doc.title || doc.id;
    el("rename-error").textContent = "";
    el("rename").showModal();
    el("rename-title").select();
  };
  for (const id of ["stop-sharing", "delete-doc"]) {
    el(id).onclick = () => {
      closeActions(true);
      const remove = id === "delete-doc";
      const dialog = el("confirm-action"), confirmButton = el("confirm-button");
      el("confirm-heading").textContent = remove ? "Delete document?" : "Revoke all links?";
      const title = doc.title || doc.id;
      el("confirm-detail").textContent = remove
        ? "“" + title + "” and its version history will leave the library. All share links will stop working."
        : "All existing share links for “" + title + "” will stop working. The document will stay in your library.";
      el("confirm-error").textContent = "";
      confirmButton.textContent = remove ? "Delete" : "Revoke all";
      el("cancel-action").onclick = () => dialog.close();
      confirmButton.onclick = () => withBusy(confirmButton, async () => {
        try {
          await apiJson("/api/docs/" + encodeURIComponent(doc.id), remove
            ? { method: "DELETE" } : { method: "PATCH", body: JSON.stringify({ visibility: "private" }) });
          dialog.close();
          await refresh();
          showToast(remove ? "Document deleted" : "All links revoked");
        } catch (err) { el("confirm-error").textContent = err.message; }
      });
      dialog.showModal();
    };
  }
  menu.hidden = false;
  positionActions();
  el("open-doc").focus({ preventScroll: true });
}

function positionActions() {
  if (!trigger) return;
  const box = trigger.getBoundingClientRect();
  if (box.bottom <= 0 || box.top >= innerHeight) return closeActions();
  menu.style.left = Math.max(8, Math.min(innerWidth - menu.offsetWidth - 12, box.right - menu.offsetWidth)) + "px";
  const below = box.bottom + 5;
  menu.style.top = Math.max(8, below + menu.offsetHeight < innerHeight - 8 ? below : box.top - menu.offsetHeight - 5) + "px";
}

el("cancel-rename").onclick = () => el("rename").close();
el("rename-form").onsubmit = async event => {
  event.preventDefault();
  const title = el("rename-title").value.trim();
  if (!title) { el("rename-error").textContent = "Enter a title."; return; }
  await withBusy(event.submitter, async () => {
    try {
      await apiJson("/api/docs/" + encodeURIComponent(renameId), { method: "PATCH", body: JSON.stringify({ title }) });
      el("rename").close();
      await refresh();
    } catch (err) { el("rename-error").textContent = err.message; }
  });
};
document.addEventListener("click", e => {
  if (!menu.contains(e.target) && !e.target.closest(".item-actions")) closeActions();
});
document.addEventListener("focusin", e => {
  if (!menu.contains(e.target) && !e.target.closest(".item-actions")) closeActions();
});
window.addEventListener("resize", () => closeActions());
window.addEventListener("scroll", positionActions, { passive: true });
document.addEventListener("keydown", e => {
  if (el("docs-section").hidden || document.querySelector("dialog[open]")) return;
  if (e.key === "Escape" && trigger) closeActions(true);
  if (e.key === "/" && e.target !== search && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    search.focus();
    search.select();
  }
});
for (const b of document.querySelectorAll("[data-filter]")) {
  b.onclick = () => { filter = b.dataset.filter; render(); };
}
for (const b of document.querySelectorAll("[data-template], #new-document")) {
  b.onclick = () => openTemplates(b.dataset.template, mayCreate());
}
el("clear-filters").onclick = () => {
  filter = format.value = "all";
  search.value = "";
  render();
};
sort.onchange = sortCards;
format.onchange = search.oninput = render;
el("retry-library").onclick = refresh;

async function session() {
  const auth = await apiJson("/api/auth");
  role = auth.role;
  el("sign-in-header").hidden = el("login-card").hidden = auth.authenticated;
  el("docs-section").hidden = !auth.authenticated;
  document.body.classList.toggle("in-library", auth.authenticated);
  if (auth.authenticated) return refresh();
  clearDocs();
  el("starters").hidden = el("new-document").hidden = true;
  search.value = "";
  filter = format.value = "all";
  el("owner-token").focus();
}

el("login-form").onsubmit = async event => {
  event.preventDefault();
  el("login-error").hidden = true;
  try {
    await apiJson("/api/auth", { method: "POST", body: JSON.stringify({ token: el("owner-token").value }) });
    el("owner-token").value = "";
    await session();
  } catch (err) {
    el("login-error").textContent = err.message;
    el("login-error").hidden = false;
  }
};
el("logout-btn").onclick = () => withBusy(el("logout-btn"), async () => {
  // Stop queued private thumbnail reads before invalidating the session.
  clearDocs();
  try {
    await apiJson("/api/auth", { method: "DELETE" });
  } finally {
    await session();
  }
});
session().catch(err => showToast(err.message));
