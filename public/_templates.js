import { themeFrame } from "./_theme.js";
import { preview } from "./_formats.js";

const templates = [
  ["launch-checklist.html", "Launch checklist", "Track tasks across sessions"],
  ["team-budget.html", "Budget calculator", "Try team sizes and billing periods"],
  ["pitch-deck.html", "Product pitch", "Present a three-slide proposal"],
  ["decision.md", "Decision record", "Outline options and next steps"],
  ["flow.svg", "Process diagram", "Sketch a three-step workflow"],
  ["blank.html", "Blank page", "Start with a minimal HTML file"],
];

export function initTemplates(apiJson) {
  const el = id => document.getElementById(id);
  const dialog = el("templates"), error = el("template-error");
  const submit = el("create-template"), previewFrame = el("template-preview");
  const applyTheme = themeFrame(previewFrame);
  let choice, content, format, folderId;
  async function select(index) {
    choice = index;
    const [file, title] = templates[index];
    format = file.split(".").pop();
    submit.disabled = true;
    el("template-download").href = "/templates/" + file;
    error.textContent = "";
    previewFrame.removeAttribute("srcdoc");
    el("template-title").value = title;
    el("template-slug").value = file.split(".")[0];
    [...el("template-list").children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === index)));
    try {
      const res = await fetch("/templates/" + file);
      if (!res.ok) throw new Error("Unable to load template");
      const text = await res.text();
      if (choice !== index) return;
      content = text;
      previewFrame.srcdoc = applyTheme(preview(content, format), content, format);
      submit.disabled = false;
    } catch (err) { error.textContent = err.message; }
  }
  templates.forEach(([file, title, hint], index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn";
    const heading = document.createElement("strong");
    heading.textContent = title + " · " + file.split(".")[1].toUpperCase();
    const caption = document.createElement("small");
    caption.textContent = hint;
    button.append(heading, caption);
    button.onclick = () => select(index);
    el("template-list").append(button);
  });
  el("template-form").onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    try {
      const result = await apiJson("/api/docs", { method: "POST", body: JSON.stringify({
        slug: el("template-slug").value, title: el("template-title").value,
        content, format, folderId, visibility: "private", note: "Created from " + templates[choice][1],
      }) });
      if (folderId && result.folderId !== folderId) {
        alert("Document created. Check its folder in the library before moving it again.");
      }
      location.assign(new URL(result.url, location.origin).pathname);
    } catch (err) {
      error.textContent = err.message;
      submit.disabled = false;
    }
  };
  const intro = el("template-intro").textContent;
  return (canCreate, destination) => {
    folderId = destination;
    el("templates-title").textContent = canCreate ? "Start a document" : "Templates";
    el("template-intro").textContent = canCreate ? intro : "Preview or download a template to use with your agent.";
    el("template-form").hidden = !canCreate;
    el("template-download").hidden = canCreate;
    dialog.showModal();
    select(0);
  };
}
