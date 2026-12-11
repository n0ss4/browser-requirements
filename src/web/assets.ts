/** The web page (spec 009): one HTML file, a stylesheet and a script, served from memory. No third parties. */

export const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Which browsers does this site need?</title>
<link rel="stylesheet" href="/app.css">
<script type="module" src="/app.js"></script>
</head>
<body>
<main>
  <h1>Which browsers does this site need?</h1>
  <p class="lead">Paste a web address. The page, its scripts and its stylesheets are downloaded and read, and you get the oldest version of each browser that can run it, with the feature that decides it.</p>
  <form id="form">
    <input id="url" name="url" type="text" inputmode="url" autocomplete="url" placeholder="google.com" required aria-label="Web address">
    <button id="go" type="submit">Analyse</button>
  </form>
  <p id="status" role="status" aria-live="polite"></p>
  <section id="result" hidden>
    <h2 id="page"></h2>
    <p id="facts"></p>
    <table>
      <thead><tr><th scope="col">Browser</th><th scope="col">Needs at least</th><th scope="col">Because of</th></tr></thead>
      <tbody id="rows"></tbody>
    </table>
    <div id="extra"></div>
    <details id="skipped-box" hidden><summary id="skipped-title"></summary><ul id="skipped"></ul></details>
    <p class="note">Static reading of what the server sent to a current desktop Chrome, assuming the site works in today's browsers: what one of them lacks is not counted, and partial support counts. Code that only runs in some cases, or checks for a feature in ways the reading doesn't recognise, can still make a minimum look higher than it is: check the feature named. Scripts added at run time, workers and iframes are not followed.</p>
  </section>
</main>
<footer><p>Made with <a href="https://github.com/n0ss4/browser-requirements">browser-requirements</a>. Support data: MDN browser-compat-data.</p></footer>
</body>
</html>
`;

export const STYLE = `:root { color-scheme: light dark; --fg: #1d1d1f; --muted: #6e6e73; --bg: #fff; --line: #d2d2d7; --accent: #0a66c2; --bad: #b3261e; }
@media (prefers-color-scheme: dark) { :root { --fg: #f5f5f7; --muted: #a1a1a6; --bg: #161617; --line: #3a3a3c; --accent: #4da3ff; --bad: #ff8a80; } }
* { box-sizing: border-box; }
body { margin: 0; font: 16px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--fg); background: var(--bg); }
main { max-width: 860px; margin: 0 auto; padding: 48px 20px 24px; }
h1 { font-size: 2rem; line-height: 1.2; margin: 0 0 8px; }
h2 { font-size: 1.15rem; margin: 32px 0 4px; word-break: break-all; }
.lead, .note, #facts, footer { color: var(--muted); }
.note { font-size: .875rem; margin-top: 24px; }
form { display: flex; gap: 8px; margin: 24px 0 8px; }
input { flex: 1; min-width: 0; font: inherit; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; background: transparent; color: inherit; }
input:focus-visible, button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
button { font: inherit; font-weight: 600; padding: 10px 18px; border: 0; border-radius: 8px; background: var(--accent); color: #fff; cursor: pointer; }
button:disabled { opacity: .6; cursor: progress; }
#status.error { color: var(--bad); }
table { width: 100%; border-collapse: collapse; margin-top: 12px; }
th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--line); vertical-align: top; }
th { font-size: .8rem; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); }
td.version { font-weight: 700; white-space: nowrap; font-variant-numeric: tabular-nums; }
td.version.none { color: var(--bad); }
.where { display: block; font: .75rem ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--muted); word-break: break-all; }
#extra p { margin: 16px 0 0; }
details { margin-top: 16px; } summary { cursor: pointer; color: var(--muted); }
footer { max-width: 860px; margin: 0 auto; padding: 0 20px 32px; font-size: .875rem; }
a { color: var(--accent); }
`;

export const SCRIPT = `const $ = (id) => document.getElementById(id);
const text = (tag, content, className) => { const el = document.createElement(tag); el.textContent = content; if (className) el.className = className; return el; };
const version = (v) => (v === null ? 'any' : v === 'not-supported' ? 'not supported' : v);

function show(data) {
  $('page').textContent = data.page;
  const baseline = data.baseline.status === false ? 'Not Baseline' : 'Baseline ' + (data.baseline.year ?? '') + (data.baseline.status === 'high' ? ' (widely available)' : ' (newly available)');
  const coverage = data.coverage ? ' · covers ' + data.coverage.covered + '% of ' + data.coverage.audience + ' usage' : '';
  $('facts').textContent = data.files + ' files read · ' + baseline + coverage;
  const rows = $('rows');
  rows.replaceChildren();
  for (const b of data.browsers) {
    const tr = document.createElement('tr');
    tr.append(text('th', b.name));
    tr.firstChild.scope = 'row';
    tr.append(text('td', version(b.minimum), 'version' + (b.minimum === 'not-supported' ? ' none' : '')));
    const why = document.createElement('td');
    if (b.because.length === 0) why.textContent = '—';
    for (const f of b.because.slice(0, 3)) {
      const item = text('div', f.name);
      if (f.where) item.append(text('span', f.where, 'where'));
      why.append(item);
    }
    if (b.because.length > 3) why.append(text('div', '+' + (b.because.length - 3) + ' more', 'where'));
    tr.append(why);
    rows.append(tr);
  }
  const extra = $('extra');
  extra.replaceChildren();
  const line = (label, list, note) => {
    const known = (list || []).filter((b) => b.minimum !== null && b.minimum !== 'not-supported');
    if (known.length === 0) return;
    extra.append(text('p', label + ': ' + known.map((b) => b.name + ' ' + version(b.minimum)).join(' · ') + '. ' + note));
  };
  line('Styles look as written from', data.styles, 'Older browsers ignore those styles: the page works but looks different.');
  line('Markup fully supported from', data.markup, 'Older browsers ignore those elements and attributes.');
  if (data.optional.length > 0) {
    const names = data.optional.slice(0, 6).map((o) => o.name + ' (not in ' + o.missingIn.join(', ') + ')').join(' · ');
    extra.append(text('p', 'Used only where available, not counted: ' + names + (data.optional.length > 6 ? ' and ' + (data.optional.length - 6) + ' more' : '') + '. A current browser lacks them and the site works there, so it does without them.'));
  }
  const skipped = $('skipped');
  skipped.replaceChildren(...data.skipped.map((s) => text('li', s.file + ': ' + s.reason)));
  $('skipped-title').textContent = data.skipped.length + ' file' + (data.skipped.length === 1 ? '' : 's') + ' not read';
  $('skipped-box').hidden = data.skipped.length === 0;
  $('result').hidden = false;
}

$('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const url = $('url').value.trim();
  if (!url) return;
  $('go').disabled = true;
  $('status').className = '';
  $('status').textContent = 'Downloading and reading ' + url + '…';
  history.replaceState(null, '', '?url=' + encodeURIComponent(url));
  try {
    const response = await fetch('/api/analyze', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'HTTP ' + response.status);
    $('status').textContent = '';
    show(data);
  } catch (error) {
    $('status').className = 'error';
    $('status').textContent = error.message;
    $('result').hidden = true;
  } finally {
    $('go').disabled = false;
  }
});

const initial = new URLSearchParams(location.search).get('url');
if (initial) { $('url').value = initial; $('form').requestSubmit(); }
`;
