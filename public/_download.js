export function downloadHtml(page, name) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(new Blob([page], { type: "text/html;charset=utf-8" }));
  link.href = url;
  link.download = name + ".html";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

// Print the selected snapshot in its own browsing context. Printing the host
// page would clip long documents to the iframe and include viewer controls.
// Only this transient, opaque frame can open the browser print dialog.
let printing = false;
export function printPdf(page, notify) {
  if (printing) return;
  printing = true;
  const sheet = document.createElement("iframe");
  sheet.className = "print-sheet";
  sheet.title = "Print document";
  sheet.tabIndex = -1;
  sheet.setAttribute("sandbox", "allow-scripts allow-modals");
  sheet.referrerPolicy = "no-referrer";
  function unavailable() {
    cleanup();
    notify("Printing unavailable. Save the HTML and open it in a browser with PDF printing enabled.");
  }
  let timeout = setTimeout(unavailable, 30000);
  function cleanup() {
    clearTimeout(timeout);
    window.removeEventListener("message", onMessage);
    sheet.remove();
    printing = false;
  }
  function onMessage(event) {
    if (event.source !== sheet.contentWindow) return;
    if (event.data === "agent-docs:ready") {
      clearTimeout(timeout);
      timeout = setTimeout(unavailable, 5000);
    }
    if (event.data === "agent-docs:printing") {
      clearTimeout(timeout);
      timeout = setTimeout(cleanup, 300000);
    }
    if (event.data === "agent-docs:printed") cleanup();
  }
  window.addEventListener("message", onMessage);
  // Run before page scripts. Keep the doctype first to preserve standards mode.
  const bootstrap = `<script>
    (() => {
      const printPage = window.print.bind(window);
      addEventListener("beforeprint", () => parent.postMessage("agent-docs:printing", "*"), { once: true });
      addEventListener("afterprint", () => parent.postMessage("agent-docs:printed", "*"), { once: true });
      addEventListener("load", async () => {
        await document.fonts.ready;
        parent.postMessage("agent-docs:ready", "*");
        printPage();
      }, { once: true });
    })();
  </script><style>@media print { html { print-color-adjust: exact; -webkit-print-color-adjust: exact } }</style>`;
  const doctype = page.match(/^\s*<!doctype\s+html[^>]*>/i)?.[0] || "";
  sheet.srcdoc = doctype + bootstrap + page.slice(doctype.length);
  document.body.append(sheet);
}
