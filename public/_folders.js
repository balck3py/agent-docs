import { apiJson, showToast, withBusy } from "./_ui.js";

const el = id => document.getElementById(id);
const root = "Your library";
const count = (n, noun) => n + " " + noun + (n === 1 ? "" : "s");

export function initFolders({ refresh, resetFilters, showMenu, closeActions }) {
  const panel = el("folder-section"), list = el("folder-list"), path = el("folder-path");
  const editor = el("folder-editor"), moveDialog = el("move-dialog");
  const narrow = matchMedia("(max-width:540px)"), medium = matchMedia("(max-width:840px)");
  let folders = new Map(), docs = [], current = null, owner = false, writable = false;
  let expanded = false, collapsed = false, selecting = false, visible = [], dragging;
  let generation = 0, dragGhost = null;
  const selected = new Set();

  function clearDragGhost() {
    if (dragGhost) {
      dragGhost.remove();
      dragGhost = null;
    }
  }

  function lineage(id) {
    const result = [], seen = new Set();
    while (folders.has(id) && !seen.has(id)) {
      seen.add(id);
      const folder = folders.get(id);
      result.push(folder);
      id = folder.parentId;
    }
    return result.reverse();
  }
  const label = id => id ? lineage(id).map(f => f.name).join(" / ") : root;

  const href = id => id ? "/" + encodeURIComponent(folders.get(id).slug) : "/";

  function locationId() {
    const segment = location.pathname.split("/")[1];
    let id = new URLSearchParams(location.search).get("folder");
    if (segment && segment !== "index.html") {
      let slug;
      try { slug = decodeURIComponent(segment).normalize("NFC"); } catch { slug = ""; }
      id = [...folders.values()].find(f => f.slug === slug || f.aliases?.includes(slug))?.id;
    }
    if (!segment && !id) return null;
    if (segment === "index.html" && !id) return null;
    if (!folders.has(id)) {
      showToast("Folder no longer available");
      id = null;
    }
    const url = new URL(location.href);
    url.pathname = href(id);
    url.searchParams.delete("folder");
    history.replaceState(null, "", url);
    return id;
  }

  function load(data, isOwner) {
    generation++;
    folders = new Map((data.folders || []).map(f => [f.id, f]));
    docs = data.docs;
    owner = isOwner && Array.isArray(data.folders);
    writable = owner && !data.readOnly;
    current = owner ? locationId() : null;
    el("new-folder").hidden = el("add-folder").hidden = !writable;
    el("move-doc").hidden = !writable;
    selectMode(false);
  }

  function reset() {
    load({ docs: [] }, false);
    for (const node of [path, list, el("destinations")]) node.replaceChildren();
    panel.hidden = path.hidden = el("unfiled").hidden = true;
    editor.close();
    moveDialog.close();
    dragging = null;
    clearDragGhost();
  }

  function navigate(id, push = true) {
    if (push) history.pushState(null, "", href(id));
    current = id;
    expanded = collapsed = false;
    resetFilters();
    window.scrollTo(0, 0);
  }
  window.addEventListener("popstate", () => {
    if (owner) navigate(locationId(), false);
  });

  function linkTo(link, id) {
    link.href = href(id);
    link.onclick = event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(id);
    };
  }

  function breadcrumbs() {
    path.replaceChildren();
    path.hidden = !current;
    if (!current) return;
    const items = [{ name: root, id: null }, ...lineage(current)];
    items.forEach((item, index) => {
      if (index > 0) {
        const sep = document.createElement("span");
        sep.setAttribute("aria-hidden", "true");
        sep.textContent = "/";
        path.append(sep);
      }
      const link = document.createElement("a");
      link.textContent = item.name;
      link.dir = "auto";
      linkTo(link, item.id);
      if (item.id === current) link.setAttribute("aria-current", "page");
      enableDrop(link, item.id);
      path.append(link);
    });
  }

  function limitRows() {
    const limit = narrow.matches ? 2 : medium.matches ? 4 : 6;
    const toggle = el("expand-folders");
    toggle.hidden = list.children.length <= limit || collapsed;
    toggle.textContent = expanded ? "Show less" : "Show all (" + list.children.length + ")";
    list.hidden = collapsed;
    el("toggle-folders").setAttribute("aria-expanded", !collapsed);
    [...list.children].forEach((node, i) => node.hidden = !expanded && i >= limit);
  }
  for (const media of [narrow, medium]) media.addEventListener("change", limitRows);
  el("expand-folders").onclick = () => { expanded = !expanded; limitRows(); };
  el("toggle-folders").onclick = () => { collapsed = !collapsed; limitRows(); };

  function renderFolders(query, filter) {
    breadcrumbs();
    el("unfiled").hidden = !owner || !!current;
    el("search-input").placeholder = current ? "Search entire library" : "Search library";
    el("search-input").setAttribute("aria-label", el("search-input").placeholder);
    const rows = [...folders.values()].filter(f => query
      ? f.name.toLowerCase().includes(query) : f.parentId === current);
    rows.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    panel.hidden = !rows.length || filter !== "all";
    if (query) collapsed = false;
    const totals = new Map();
    function add(id, kind) {
      if (!id) return;
      if (!totals.has(id)) totals.set(id, { folders: 0, docs: 0 });
      totals.get(id)[kind]++;
    }
    for (const folder of folders.values()) add(folder.parentId, "folders");
    for (const doc of docs) add(doc.folderId, "docs");
    list.replaceChildren(...rows.map(folder => {
      const item = el("folder-item").content.firstElementChild.cloneNode(true);
      const link = item.querySelector("a"), actions = item.querySelector("button");
      linkTo(link, folder.id);
      link.title = label(folder.id);
      item.querySelector("strong").textContent = folder.name;
      const total = totals.get(folder.id);
      item.querySelector("small").textContent = query && folder.parentId ? label(folder.parentId) :
        !total ? "Empty" : [total.folders && count(total.folders, "folder"), total.docs && count(total.docs, "document")].filter(Boolean).join(" · ");
      actions.hidden = !writable;
      actions.setAttribute("aria-label", "Actions for folder " + folder.name);
      actions.onclick = () => folderMenu(folder, actions);
      enableDrop(item, folder.id);
      return item;
    }));
    limitRows();
  }

  function matches(doc, query, filter) {
    if (current && !query && doc.folderId !== current) return false;
    return filter === "unfiled" ? !doc.folderId : filter === "all" || doc.visibility === filter;
  }

  async function save(input, message) {
    const request = generation;
    const result = await apiJson("/api/folders", { method: "POST", body: JSON.stringify(input) });
    if (generation !== request) return;
    await refresh();
    showToast(message);
    return result;
  }

  function edit(parentId, folder, afterCreate) {
    const name = el("folder-name");
    el("folder-title").textContent = folder ? "Rename folder" : "New folder";
    el("folder-save").textContent = folder ? "Save" : "Create";
    el("folder-parent").textContent = "In " + label(parentId);
    name.value = folder?.name || "";
    el("folder-error").textContent = "";
    el("folder-form").onsubmit = event => {
      event.preventDefault();
      const cancel = el("folder-cancel");
      withBusy(el("folder-save"), async () => {
        cancel.disabled = name.disabled = true;
        try {
          const input = folder ? { action: "rename", id: folder.id } : { action: "create", parentId };
          const result = await save({ ...input, name: name.value }, folder ? "Folder renamed" : "Folder created");
          editor.close();
          if (result && afterCreate) afterCreate(result);
          else if (result && !folder) {
            if (parentId !== current) navigate(parentId);
            else resetFilters();
            expanded = true;
            collapsed = false;
            limitRows();
          }
        } catch (err) { el("folder-error").textContent = err.message; }
        finally { cancel.disabled = name.disabled = false; }
      }, folder ? "Saving…" : "Creating…");
    };
    editor.oncancel = event => { if (el("folder-save").disabled) event.preventDefault(); };
    editor.showModal();
    name.select();
  }
  el("folder-cancel").onclick = () => editor.close();
  el("add-folder").onclick = () => edit(current);
  el("new-folder").onclick = () => { closeActions(true); edit(current); };

  function folderMenu(folder, button) {
    const bind = (id, handler) => {
      el("folder-" + id).onclick = () => { closeActions(true); handler(); };
    };
    bind("open", () => navigate(folder.id));
    bind("create", () => edit(folder.id));
    bind("rename", () => edit(folder.parentId, folder));
    bind("move", () => move([], folder));
    bind("delete", () => {
      const dialog = el("confirm-action"), confirm = el("confirm-button");
      el("confirm-heading").textContent = "Delete folder?";
      el("confirm-detail").textContent = "Documents in “" + folder.name +
        "” will become unfiled. Subfolders move up one level. All documents and share links are kept.";
      el("confirm-error").textContent = "";
      confirm.textContent = "Delete folder";
      el("cancel-action").onclick = () => dialog.close();
      confirm.onclick = () => withBusy(confirm, async () => {
        try {
          await save({ action: "delete", id: folder.id }, "Folder deleted");
          dialog.close();
        } catch (err) { el("confirm-error").textContent = err.message; }
      });
      dialog.showModal();
    });
    showMenu(el("folder-menu"), button);
  }

  function assign(slugs, folderId) {
    return save({ action: "assign", slugs, folderId },
      "Moved " + count(slugs.length, "document") + " to " + (folderId ? label(folderId) : "Unfiled"));
  }

  function move(slugs, folder) {
    const search = el("move-search"), targets = el("destinations"), error = el("move-error");
    const newBtn = el("move-new"), cancelBtn = el("move-cancel");
    const moving = new Set(slugs);
    const ids = new Set(docs.filter(doc => moving.has(doc.id)).map(d => d.folderId));
    const currentId = folder ? folder.parentId : ids.size === 1 ? [...ids][0] : undefined;
    el("move-heading").textContent = "Move " + (folder ? "folder" : count(slugs.length, "document"));
    search.value = error.textContent = "";
    let busy = false;
    function setBusy(on, clickedBtn) {
      busy = on;
      search.disabled = newBtn.disabled = cancelBtn.disabled = on;
      if (on) {
        for (const btn of targets.querySelectorAll("button")) btn.disabled = true;
        if (clickedBtn) {
          clickedBtn.setAttribute("aria-busy", "true");
          clickedBtn.setAttribute("aria-label", clickedBtn.textContent + " (moving)");
        }
      } else {
        if (clickedBtn) {
          clickedBtn.removeAttribute("aria-busy");
          clickedBtn.removeAttribute("aria-label");
        }
        if (moveDialog.open) draw();
      }
    }
    async function choose(id, clickedBtn) {
      if (busy) return;
      error.textContent = "";
      setBusy(true, clickedBtn);
      try {
        if (folder) await save({ action: "move", id: folder.id, parentId: id }, "Folder moved");
        else await assign(slugs, id);
        moveDialog.close();
      } catch (err) { error.textContent = err.message; }
      finally { setBusy(false, clickedBtn); }
    }
    function draw() {
      const query = search.value.trim().toLowerCase();
      const options = [...folders.keys()].filter(id => !folder || !lineage(id).includes(folder))
        .map(id => ({ id, text: label(id) })).sort((a, b) => a.text.localeCompare(b.text));
      options.unshift({ id: null, text: folder ? root : "Unfiled" });
      targets.replaceChildren(...options.filter(o => o.text.toLowerCase().includes(query)).map(({ id, text }) => {
        const button = document.createElement("button");
        button.textContent = text;
        button.dataset.id = id === null ? "" : id;
        button.disabled = id === currentId;
        if (button.disabled) button.setAttribute("aria-current", "true");
        button.onclick = () => choose(id, button);
        return button;
      }));
      if (!targets.childElementCount) targets.textContent = "No matching folders";
    }
    newBtn.hidden = !!folder;
    newBtn.onclick = () => edit(current, null, created => {
      search.value = "";
      draw();
      const btn = [...targets.querySelectorAll("button")].find(b => b.dataset.id === created.id);
      choose(created.id, btn);
    });
    moveDialog.oncancel = event => { if (busy) event.preventDefault(); };
    search.oninput = draw;
    draw();
    moveDialog.showModal();
    search.focus();
  }
  el("move-cancel").onclick = () => moveDialog.close();

  function selectionStatus() {
    el("selection-count").textContent = selected.size + " selected";
    el("move-selected").disabled = !selected.size;
    el("select-all").textContent = selected.size === visible.length ? "Clear" : "Select all";
  }
  function selectMode(on) {
    selecting = on;
    selected.clear();
    el("selection-bar").hidden = !on;
    el("select-docs").hidden = !writable || on || !visible.length;
    for (const input of el("docs-list").querySelectorAll(".pick-doc")) {
      input.hidden = !on;
      input.checked = false;
    }
    selectionStatus();
  }
  el("select-docs").onclick = () => selectMode(true);
  el("cancel-selection").onclick = () => selectMode(false);
  el("select-all").onclick = () => {
    const check = selected.size !== visible.length;
    for (const input of el("docs-list").querySelectorAll(".library-item:not([hidden]) .pick-doc")) {
      input.checked = check;
      const id = input.closest(".library-item").dataset.id;
      if (check) selected.add(id);
      else selected.delete(id);
    }
    selectionStatus();
  };
  el("move-selected").onclick = () => move([...selected]);
  function wire(row, doc) {
    if (!writable) return;
    const pick = row.querySelector(".pick-doc"), link = row.querySelector("a");
    pick.setAttribute("aria-label", "Select " + (doc.title || doc.id));
    pick.onchange = () => {
      if (pick.checked) selected.add(doc.id);
      else selected.delete(doc.id);
      selectionStatus();
    };
    link.onclick = event => {
      if (!selecting) return;
      event.preventDefault();
      pick.click();
    };
    link.ondragstart = event => {
      dragging = selected.has(doc.id) ? [...selected] : [doc.id];
      clearDragGhost();
      dragGhost = document.createElement("div");
      dragGhost.className = "drag-ghost";
      dragGhost.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6Z"/><path d="M14 3v4h4"/></svg>';
      const title = document.createElement("span");
      title.textContent = doc.title || doc.id;
      dragGhost.append(title);
      if (dragging.length > 1) {
        const badge = document.createElement("span");
        badge.className = "drag-count";
        badge.textContent = dragging.length;
        dragGhost.append(badge);
      }
      document.body.append(dragGhost);
      event.dataTransfer.clearData();
      event.dataTransfer.setData("application/x-agent-docs", "move");
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setDragImage?.(dragGhost, 20, 18);
    };
    link.ondragend = () => { dragging = null; clearDragGhost(); };
  }

  function enableDrop(node, folderId) {
    if (!writable) return;
    node.ondragover = event => {
      if (!dragging) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      node.classList.add("drop-target");
    };
    node.ondragleave = event => {
      if (!node.contains(event.relatedTarget)) node.classList.remove("drop-target");
    };
    node.ondrop = event => {
      event.preventDefault();
      node.classList.remove("drop-target");
      if (dragging) assign(dragging, folderId).catch(err => showToast(err.message));
      dragging = null;
    };
  }
  return {
    load, reset, matches, wire, move,
    showLocation(row, doc, query) {
      const link = row.querySelector(".document-link");
      const prefix = doc.folderId ? href(doc.folderId) : "";
      link.href = prefix + "/" + encodeURIComponent(doc.id) + ".html";
      link.title = (doc.title || doc.id) + " · " + decodeURIComponent(link.pathname);
      const tag = row.querySelector(".doc-location");
      tag.hidden = !doc.folderId || (!!current && !query);
      if (!tag.hidden) {
        tag.title = label(doc.folderId);
        tag.querySelector("span").textContent = folders.get(doc.folderId)?.name;
      }
    },
    destination: () => writable && current ? current : undefined,
    inside: () => !!current,
    render(query, filter, filtered) {
      visible = filtered;
      selectMode(false);
      renderFolders(query, filter);
    },
  };
}
