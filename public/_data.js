const el = id => document.getElementById(id);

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
