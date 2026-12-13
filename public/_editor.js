import { showDiff } from "./_diff.js";
import { preview } from "./_formats.js";

const el = id => document.getElementById(id);

export function draftKey(meta, version) {
  return "ad:draft:" + meta.draftSpace + ":" + meta.id + ":" + meta.createdAt + ":" + version;
}

export function hasDraft(meta, version) {
  try { return meta.writable && localStorage.getItem(draftKey(meta, version)) !== null; }
  catch { return false; }
}

export function initEditor({ endpoint, current, snapshot, apiJson, selectVersion, setMeta, showToast }) {
  const editor = el("editor"), draft = el("draft"), status = el("draft-status");
  const message = el("edit-message"), note = el("note"), live = el("live");
  let key, baseVersion, initial, previous, timer, busy = false;

  function setBusy(value) {
    busy = value;
    editor.querySelectorAll("button,input,textarea").forEach(control => control.disabled = value);
  }
  function refresh() {
    live.srcdoc = preview(draft.value, current().meta.format);
  }
  function save() {
    const dirty = draft.value !== initial || note.value !== "";
    try {
      if (dirty) {
        localStorage.setItem(key, JSON.stringify({ baseVersion, content: draft.value, note: note.value }));
      } else localStorage.removeItem(key);
      status.textContent = dirty ? "Saved on this device" : "No changes";
      return true;
    } catch {
      status.textContent = "Browser storage unavailable";
      return false;
    }
  }
  function changed() {
    clearTimeout(timer);
    save();
    timer = setTimeout(refresh, 250);
  }
  draft.oninput = () => {
    el("undo-ai").hidden = true;
    changed();
  };
  note.oninput = save;
  const review = el("review");
  let suggestion;
  function compare(title, before, after, ai = false) {
    suggestion = ai ? after : null;
    el("review-title").textContent = title;
    el("review-detail").textContent = showDiff(el("review-source"), before, after);
    el("apply-ai").hidden = !ai || before === after;
    review.showModal();
    el("close-review").focus();
  }
  review.onclose = () => {
    suggestion = null;
    el("review-source").replaceChildren();
  };
  el("close-review").onclick = () => review.close();
  el("review-draft").onclick = async () => {
    setBusy(true);
    try {
      const latest = current().meta.latest;
      compare("v" + latest + " → draft", (await snapshot(latest)).replace(/\r\n?/g, "\n"), draft.value);
    } catch (err) { message.textContent = err.message; }
    finally { setBusy(false); }
  };
  el("edit").onclick = () => {
    const { meta, active, html } = current();
    if (!meta.writable) return;
    key = draftKey(meta, active);
    initial = html.replace(/\r\n?/g, "\n");
    let saved;
    try { saved = JSON.parse(localStorage.getItem(key)); } catch { /* Storage can be disabled. */ }
    baseVersion = saved?.baseVersion ?? meta.latest;
    draft.value = saved?.content ?? initial;
    note.value = saved?.note || "";
    el("editor-title").textContent = meta.id + " · v" + active + " · " + meta.format.toUpperCase();
    status.textContent = saved ? "Draft recovered" : "Local draft";
    el("assistant").open = false;
    el("assistant").hidden = !meta.provider;
    el("provider-info").textContent = "Send this draft and your instructions to " + meta.provider + ". Review before publishing.";
    el("undo-ai").hidden = true;
    message.textContent = baseVersion !== meta.latest ? "The document has changed. Save a copy or discard the older draft."
      : active !== meta.latest ? "Editing a historical revision. Publishing adds a new version." : "";
    editor.showModal();
    refresh();
  };

  function close() {
    if (busy) return;
    if (save() || confirm("Local storage unavailable. Close without saving?")) editor.close();
  }
  editor.oncancel = e => { e.preventDefault(); close(); };
  editor.onclose = () => {
    clearTimeout(timer);
    live.removeAttribute("srcdoc");
    previous = null;
    el("instruction").value = "";
  };
  el("close-editor").onclick = close;
  el("discard").onclick = () => {
    if (!confirm("Discard this local draft? Published versions are unchanged.")) return;
    draft.value = initial;
    note.value = "";
    save();
    editor.close();
  };

  el("draft-copy").onclick = async () => {
    const slug = prompt("Choose a new slug for this private document");
    if (!slug?.trim()) return;
    setBusy(true);
    try {
      const doc = await apiJson("/api/docs", {
        method: "POST", body: JSON.stringify({
          slug, title: "Copy of " + current().meta.title, content: draft.value,
          format: current().meta.format, visibility: "private", note: note.value,
        }),
      });
      location.assign("/" + doc.id + ".html");
    } catch (err) { message.textContent = err.message; }
    finally { setBusy(false); }
  };
  el("publish").onclick = async () => {
    const { meta } = current();
    if (draft.value === initial) {
      message.textContent = "Change the source before publishing.";
      return;
    }
    if (meta.fullHistoryShared && !confirm("Full-history links will include this version. Publish now?")) return;
    setBusy(true);
    try {
      const result = await apiJson(endpoint, {
        method: "PUT", body: JSON.stringify({ content: draft.value, note: note.value, baseVersion }),
      });
      try { localStorage.removeItem(key); } catch { /* No stored draft. */ }
      editor.close();
      setMeta(result);
      await selectVersion(result.version);
      showToast("Published v" + result.version);
    } catch (err) {
      const error = err.status === 409 ? "A newer edit exists. Your draft is intact. Save a copy or reload and merge." : err.message;
      if (editor.open) message.textContent = error;
      else showToast("Published. Refresh to view the latest version.");
    } finally { setBusy(false); }
  };

  el("suggest").onclick = async () => {
    const instruction = el("instruction").value.trim();
    if (!instruction) return;
    setBusy(true);
    message.textContent = "Waiting for suggestion…";
    try {
      const result = await apiJson(endpoint + "?suggest=1", {
        method: "POST", headers: { "X-Agent-Docs": "edit" },
        body: JSON.stringify({ content: draft.value, instruction, format: current().meta.format }),
      });
      message.textContent = "";
      compare("Draft → AI suggestion", draft.value, result.content, true);
    } catch (err) { message.textContent = err.message; }
    finally { setBusy(false); }
  };
  el("apply-ai").onclick = () => {
    if (!suggestion) return;
    previous = draft.value;
    draft.value = suggestion;
    el("undo-ai").hidden = false;
    message.textContent = "Applied to the draft only. Review before publishing.";
    review.close();
    changed();
  };
  el("undo-ai").onclick = () => {
    draft.value = previous;
    el("undo-ai").hidden = true;
    message.textContent = "";
    changed();
  };
}

// The host never accepts storage commands from the sandbox. A toolbar click
// opens a one-shot reply channel for the current frame only.
export function connectData({ frame, endpoint, current, apiJson }) {
  const status = el("data-status");
  const url = endpoint + "?state=1";
  let revision = 0, generation = 0;
  async function run(action) {
    const ticket = generation;
    const { meta, active } = current();
    if (!meta.writable || active !== meta.latest) return;
    const buttons = [el("load-data"), el("save-data")];
    buttons.forEach(b => b.disabled = true);
    status.textContent = "Working…";
    try {
      if (action === "load") {
        const state = await apiJson(url);
        if (generation !== ticket) return;
        if (state.data !== null) frame.contentWindow.postMessage({ type: "agent-docs:load", data: state.data }, "*");
        revision = state.revision;
        status.textContent = revision ? "Loaded revision " + revision : "No saved data";
      } else {
        const data = await new Promise((resolve, reject) => {
          const { port1, port2 } = new MessageChannel();
          const timeout = setTimeout(() => {
            port1.close();
            reject(new Error("Document does not support saving"));
          }, 2500);
          port1.onmessage = event => {
            port1.close();
            clearTimeout(timeout);
            resolve(event.data);
          };
          frame.contentWindow.postMessage({ type: "agent-docs:save" }, "*", [port2]);
        });
        if (generation !== ticket) return;
        const state = await apiJson(url, { method: "PUT", body: JSON.stringify({ data, revision }) });
        if (generation !== ticket) return;
        revision = state.revision;
        status.textContent = "Saved revision " + revision + " · Visible to editors";
      }
    } catch (err) {
      if (generation === ticket) status.textContent = err.message;
    } finally { buttons.forEach(b => b.disabled = false); }
  }
  el("load-data").onclick = () => run("load");
  el("save-data").onclick = () => run("save");
  return () => {
    revision = 0;
    generation++;
    status.textContent = "Shared editor data · Load before editing";
  };
}
