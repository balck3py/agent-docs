export function sharing({ dialog, endpoint, current, update, apiJson }) {
  const el = id => dialog.querySelector("#" + id);
  const list = el("links");
  const feedback = el("feedback");
  const form = el("create-link");
  let busy = false;

  function render() {
    const { meta, active } = current();
    list.replaceChildren();
    el("scope").options[0].textContent = "Only v" + active;
    const links = meta.links || [];
    form.hidden = !!meta.readOnly;
    el("access-info").textContent = meta.readOnly
      ? (links.length ? "Read only · You can copy existing links." : "Read only · This document has no share links.")
      : links.length
        ? "Each link has its own scope. Revoking one leaves the others unchanged."
        : "Private · Create a separate link for each review.";
    for (const item of links) {
      const row = document.createElement("section");
      const title = document.createElement("strong");
      const detail = document.createElement("div");
      detail.className = "muted";
      title.textContent = item.label + " · " + (item.version ? "v" + item.version : "All versions");
      detail.textContent = item.expired ? "Expired" : item.expiresAt
        ? "Expires " + new Date(item.expiresAt).toLocaleString() : "No expiry";
      row.append(title, detail);
      const actions = document.createElement("div");
      actions.className = "link-actions";
      function button(label, action) {
        const b = document.createElement("button");
        b.className = "btn btn-sm" + (label === "Revoke" ? " btn-danger" : "");
        b.textContent = label;
        b.onclick = action;
        actions.append(b);
      }
      if (!item.expired) {
        const field = document.createElement("input");
        field.className = "input";
        field.readOnly = true;
        field.value = item.url;
        field.setAttribute("aria-label", item.label + " URL");
        row.append(field);
        button("Copy", async () => {
          try {
            await navigator.clipboard.writeText(field.value);
            feedback.textContent = "Link copied";
          } catch {
            field.select();
            feedback.textContent = "Copy the selected link manually.";
          }
        });
        if (!meta.readOnly) button("Rotate", () => change({ action: "rotate", id: item.id }));
      }
      if (!meta.readOnly) button("Revoke", () => change({ action: "revoke", id: item.id }));
      row.append(actions);
      list.append(row);
    }
  }

  async function change(link) {
    if (busy) return;
    busy = true;
    form.querySelector("fieldset").disabled = true;
    feedback.textContent = "Saving…";
    try {
      const result = await apiJson(endpoint, { method: "PATCH", body: JSON.stringify({ link }) });
      update(result);
      render();
      if (link.action === "create") {
        form.reset();
        list.lastElementChild.querySelector("input")?.focus();
        list.scrollTop = list.scrollHeight;
        el("scope").onchange();
      }
      feedback.textContent = { create: "Link ready", rotate: "Link replaced", revoke: "Link revoked" }[link.action];
    } catch (err) {
      feedback.textContent = err.message;
    } finally {
      busy = false;
      form.querySelector("fieldset").disabled = false;
    }
  }

  el("scope").onchange = () => {
    el("scope-info").textContent = el("scope").value === "all"
      ? "Includes past and future revisions. Anyone with the link can download the source."
      : "Only this snapshot and its source will be available.";
  };
  form.onsubmit = event => {
    event.preventDefault();
    const hours = Number(el("lifetime").value);
    change({
      action: "create", label: el("link-label").value,
      version: el("scope").value === "single" ? current().active : null,
      expiresAt: hours ? new Date(Date.now() + hours * 3600000).toISOString() : null,
    });
  };
  return () => {
    form.reset();
    feedback.textContent = "";
    render();
    el("scope").onchange();
    dialog.showModal();
  };
}
