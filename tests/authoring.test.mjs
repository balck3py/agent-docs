import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { it } from "node:test";
import { authoringWarnings } from "../lib/authoring.mjs";
import { authoringGuide } from "../cli/client.mjs";

const viewport = '<meta name="viewport" content="width=device-width, initial-scale=1">';

it("reports page-wide styles in adjacent rules, media queries and inline styles once", () => {
  const html = viewport + `<style>
    html, body { background: #fff }main { max-width: 780px }
    @media (min-width: 1000px) { body { height: 100vh } }
  </style><body style="background-image: linear-gradient(red, blue)"></body>`;
  const issues = authoringWarnings(html);
  assert.equal(issues.length, 3);
  assert.match(issues[0], /transparent/);
  assert.match(issues[1], /Fill/);
  assert.match(issues[2], /scroll/);
  assert.match(authoringWarnings(viewport + '<main style="width:100vw">')[0], /Fill/);
  assert.match(authoringWarnings("<svg></svg>", "svg")[0], /viewBox/);
});

it("allows component styling and ignores literal code and Markdown", () => {
  const html = viewport + `<style>
    /* body { background:red } */
    :root {background:transparent}main{width:100%}
    .card { background:#eee;max-width:50ch } pre { overflow:auto }
  </style><!-- <body style="background:red"> -->
  <script>const example = '<style>main{width:500px}</style>'</script>`;
  assert.deepEqual(authoringWarnings(html), []);
  assert.deepEqual(authoringWarnings("<body style='background:red'>", "md"), []);
});

it("provides a self-contained four-section example with a complete linked outline", () => {
  const example = authoringGuide().split("```html\n")[1].split("```")[0];
  assert.deepEqual(authoringWarnings(example), []);
  assert.match(example, /<html lang="[^"]+">/);
  assert.doesNotMatch(example, /<(?:link\b|script\b[^>]*\bsrc=)|@import/i);
  const targets = [...example.matchAll(/<section id="([^"]+)"/g)].map(m => m[1]);
  const links = [...example.matchAll(/<a href="#([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(targets).size, 4);
  assert.deepEqual(links, targets);
  assert.match(example, /@media print/);
});

it("keeps all bundled templates compatible with Fill", () => {
  const root = new URL("../public/templates/", import.meta.url);
  for (const file of readdirSync(root)) {
    const source = readFileSync(new URL(file, root), "utf8");
    assert.deepEqual(authoringWarnings(source, file.split(".").pop()), [], file);
  }
});

it("flags external runtime assets while allowing links, canonicals and data URIs", () => {
  assert.match(authoringWarnings(viewport + '<script src="https://cdn.example.com/app.js"></script>')[0], /external assets/i);
  assert.match(authoringWarnings(viewport + '<link rel="stylesheet" href="https://cdn.example.com/a.css">')[0], /external assets/i);
  assert.match(authoringWarnings(viewport + '<link href="//cdn.example.com/icon.png" rel="shortcut icon">')[0], /external assets/i);
  assert.match(authoringWarnings(viewport + '<img src="http://example.com/pic.png">')[0], /external assets/i);
  assert.match(authoringWarnings(viewport + '<style>@import url("https://fonts.example.com/a.css");</style>')[0], /external assets/i);
  assert.match(authoringWarnings(viewport + '<style>.bg{background:url(//cdn.example.com/bg.png)}</style>')[0], /external assets/i);
  const safe = viewport
    + '<link rel="canonical" href="https://example.com/doc">'
    + '<a href="https://example.com">Source</a>'
    + '<img src="data:image/svg+xml,<svg xmlns=\'http://www.w3.org/2000/svg\'></svg>">'
    + '<style>/* @import url("https://ignored.example.com/a.css"); */ .bg{background:url("data:image/png;base64,AA==")}</style>'
    + '<!-- <script src="https://commented.example.com/a.js"></script> -->';
  assert.deepEqual(authoringWarnings(safe), []);
});

it("flags outbound network calls in real scripts without matching code blocks or comments", () => {
  for (const call of ['fetch("/api")', 'navigator.sendBeacon("/log")', 'new XMLHttpRequest()', 'new WebSocket("wss://x")', 'new EventSource("/ev")']) {
    assert.match(authoringWarnings(viewport + `<script>const u = "https://example.com"; ${call};</script>`)[0], /network calls/i);
  }
  const safe = viewport
    + '<pre><code>fetch("/api")</code></pre>'
    + '<!-- <script>fetch("/api")</script> -->'
    + '<script type="application/json">{"call":"fetch(\'/api\')"}</script>'
    + '<script>// fetch("/api")\n/* new WebSocket("wss://x") */\nconst doc = "new XMLHttpRequest()";</script>';
  assert.deepEqual(authoringWarnings(safe), []);
});

it("flags tables missing horizontal scroll support and multi-section docs missing print rules", () => {
  assert.match(authoringWarnings(viewport + '<table><tr><td>A</td></tr></table>')[0], /<table>/);
  assert.deepEqual(authoringWarnings(viewport + '<style>.table-wrap{overflow-x:auto}</style><div class="table-wrap"><table></table></div>'), []);
  assert.deepEqual(authoringWarnings(viewport + '<div style="min-width:0;overflow-x:auto"><table></table></div>'), []);

  assert.match(authoringWarnings(viewport + '<section>1</section><section>2</section><section>3</section>')[0], /@media print/);
  assert.match(authoringWarnings(viewport + '<nav><a href="#a">A</a></nav>')[0], /@media print/);
  assert.deepEqual(authoringWarnings(viewport + '<section>1</section><section>2</section>'), []);
  assert.deepEqual(authoringWarnings(viewport + '<style>@media print{nav{display:none}}</style><nav></nav><section></section><section></section><section></section>'), []);
});
