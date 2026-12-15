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
  assert.match(example, /<html lang="zh-CN">/);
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
