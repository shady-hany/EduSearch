import {suggest} from './src/spelling.mjs';
import {search, queries, tokenize} from './src/engine.mjs';
import {verifyQuery} from './src/verify.mjs';
import {buildModel, readFileText, ACCEPTED, saveFiles, loadFiles, uniqueName} from './src/builder.mjs';

const main = document.querySelector('main');
const labels = {search: 'Search', documents: 'Documents', index: 'Word index', statistics: 'Term weights', vectors: 'Vectors', validation: 'Check results', method: 'How it works'};
const ROW_CAP = 400, MAX_FILE = 3 * 1024 * 1024, MAX_FILES = 200, SHOW_CHARS = 20000;
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const fmt = (n, d = 4) => Number(n).toFixed(d);
const kb = n => n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' KB';
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

let files = [], model = null, sample = null, currentQuery = '';
let docFilter = '', valQueries = null, openDocId = null, view = {statistics: 'tf', vectors: 'tfidf'};

const heading = (title, text) => `<h1>${title}</h1><p class="lead">${text}</p>`;
const table = (headers, rows, {wideLast = false} = {}) => `<div class="table-wrap"><table><thead><tr>${headers.map(h => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((v, i) => i === 0 ? `<th scope="row">${esc(v)}</th>` : `<td class="${v === '0' || v === 0 ? 'zero' : ''}${wideLast && i === r.length - 1 ? ' wide' : ''}">${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${rows.length ? '' : '<p class="empty">Nothing matches that filter.</p>'}`;
const docLabel = id => `${id} · ${model.documents.find(d => d.id === id)?.name ?? ''}`;
const totalWords = () => model.documents.reduce((a, d) => a + d.wordCount, 0);
const capNote = (shown, total) => total > shown ? `<p class="hint">Showing the first ${shown} of ${total} words. Type in the filter to find a specific one.</p>` : '';
const legend = () => `<p class="hint">Columns are documents: ${model.documents.map(d => `${d.id} = ${esc(d.name)}`).join(', ')}.</p>`;
const dl = (file, text = 'Download as CSV') => `<button type="button" class="linkbtn accent" data-csv="${file}">${text}</button>`;
const blank = (title = 'No documents yet') => `<div class="blank"><h2>${title}</h2><p>Add a few text files, or paste some text, and this page will start working.</p><p class="row-actions"><button class="primary" data-act="pick">Add files</button><button class="secondary" data-act="paste">Paste text</button>${sample ? '<button class="secondary" data-act="sample">Load the sample set</button>' : ''}</p></div>`;

function toast(msg, {warn = false, action = null} = {}) {
  const t = document.createElement('div'); t.className = 'toast' + (warn ? ' warn' : '');
  const span = document.createElement('span'); span.textContent = msg; t.append(span);
  if (action) { const b = document.createElement('button'); b.type = 'button'; b.textContent = action.label; b.addEventListener('click', () => { action.run(); t.remove(); }); t.append(b); }
  t.addEventListener('click', e => { if (e.target.tagName !== 'BUTTON') t.remove(); });
  const box = document.querySelector('#toasts'); box.append(t);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => t.remove(), action || warn ? 7000 : 3500);
}

function csvFor(file) {
  const ids = model.documents.map(d => d.id), q = v => `"${String(v).replace(/"/g, '""')}"`;
  const mat = k => [['term', ...ids], ...model.terms.map(t => [t, ...model[k][t]])];
  const rows = {
    'positional_index.csv': () => [['term', 'document', 'positions'], ...model.terms.flatMap(x => Object.entries(model.index[x]).map(([d, p]) => [x, d, p.join(' ')]))],
    'tf.csv': () => mat('tf'), 'weighted_tf.csv': () => mat('weightedTf'), 'tfidf.csv': () => mat('tfidf'), 'normalized_tfidf.csv': () => mat('normalized'),
    'df_idf.csv': () => [['term', 'df', 'idf'], ...model.terms.map(x => [x, model.df[x], model.idf[x]])],
    'document_lengths.csv': () => [['document', 'name', 'length'], ...model.documents.map((d, i) => [d.id, d.name, model.lengths[i]])]
  }[file]();
  return '\ufeff' + rows.map(r => r.map(q).join(',')).join('\n');
}

let saveWarned = false;
async function commit() {
  model = files.length ? buildModel(files) : null;
  valQueries = null;
  const saved = await saveFiles(files);
  if (!saved && files.length && !saveWarned) { saveWarned = true; toast('This browser would not save your documents, so they will be gone when you close the tab.', {warn: true}); }
  const n = model?.documents.length || 0;
  document.querySelector('#coll-name').textContent = n ? plural(n, 'document') : 'No documents';
}
async function addFiles(list) {
  const problems = []; let added = 0;
  if (list.length > 3) document.querySelector('#coll-name').textContent = 'Reading files…';
  for (const f of list) {
    const ext = f.name.split('.').pop().toLowerCase();
    if (!ACCEPTED.includes(ext)) { problems.push(`${f.name}: this file type isn't supported (try ${ACCEPTED.slice(0, 4).map(e => '.' + e).join(', ')})`); continue; }
    if (f.size > MAX_FILE) { problems.push(`${f.name}: larger than 3 MB`); continue; }
    if (files.length >= MAX_FILES) { problems.push(`Stopped at ${MAX_FILES} documents, which is the limit`); break; }
    try {
      const text = await readFileText(f);
      if (!tokenize(text).length) { problems.push(`${f.name}: there is no readable text in it`); continue; }
      if (files.some(x => x.name === f.name && x.text === text)) { problems.push(`${f.name}: already in your documents`); continue; }
      files.push({name: uniqueName(files.map(x => x.name), f.name), text}); added++;
    } catch { problems.push(`${f.name}: could not be read`); }
  }
  await commit();
  if (added) toast(`Added ${plural(added, 'document')}`);
  if (problems.length) toast(problems.length === 1 ? problems[0] : `${problems[0]} (and ${problems.length - 1} more not added)`, {warn: true});
  render();
}
async function addText(name, text) {
  files.push({name: uniqueName(files.map(x => x.name), name.trim() || `pasted-${files.length + 1}.txt`), text});
  await commit(); toast('Document added'); render();
}
async function loadSample() {
  if (!sample) return toast('The sample set could not be loaded.', {warn: true});
  let n = 0;
  for (const d of sample.documents) { const name = d.id + '.txt'; if (!files.some(f => f.name === name && f.text === d.text)) { files.push({name: uniqueName(files.map(f => f.name), name), text: d.text}); n++; } }
  await commit(); toast(n ? `Added ${plural(n, 'sample document')}` : 'The sample set is already loaded'); render();
}
async function removeDoc(i) {
  const [gone] = files.splice(i, 1); await commit(); render();
  toast(`Removed ${gone.name}`, {action: {label: 'Undo', run: async () => { files.splice(i, 0, gone); await commit(); render(); }}});
}
async function clearAll() {
  const backup = files; files = []; await commit(); render();
  toast(`Removed all ${plural(backup.length, 'document')}`, {action: {label: 'Undo', run: async () => { files = backup; await commit(); render(); }}});
}

const BOOL = ['AND', 'OR', 'XOR', 'XNOR', 'NAND', 'NOR'];
const modeNotes = {
  PHRASE: 'Documents containing this exact phrase. The closer a document is to your words overall, the higher it ranks.',
  AND: 'Documents containing both phrases.', OR: 'Documents containing either phrase.',
  NOT: 'Documents with the first phrase but not the second. Only the first phrase counts towards the score.',
  XOR: 'Documents with one of the phrases, but not both.', XNOR: 'Documents with both phrases, or with neither.',
  NAND: 'Documents that do not contain both phrases together.', NOR: 'Documents with neither phrase.'
};
function exampleQueries() {
  const c = [...model.terms].sort((a, b) => model.df[b] - model.df[a] || b.length - a.length).filter(t => t.length > 3).slice(0, 4);
  if (c.length < 2) return c;
  return [c[0], `${c[0]} AND ${c[1]}`, `${c[0]} OR ${c[2] || c[1]}`, `${c[0]} NOT ${c[1]}`, `${c[0]} XOR ${c[1]}`];
}
function highlight(doc, phrases, positions) {
  const hit = new Set();
  positions.forEach((ps, i) => ps.forEach(p => { for (let j = 0; j < tokenize(phrases[i]).length; j++) hit.add(p + j); }));
  const text = doc.text.slice(0, SHOW_CHARS);
  let out = '', last = 0, n = 0;
  for (const m of text.matchAll(/[\p{L}\p{N}]+/gu)) { n++; out += esc(text.slice(last, m.index)) + (hit.has(n) ? `<mark>${esc(m[0])}</mark>` : esc(m[0])); last = m.index + m[0].length; }
  return out + esc(text.slice(last)) + (doc.text.length > SHOW_CHARS ? ' …' : '');
}
function renderResults(q) {
  const out = document.querySelector('#results');
  if (!q.trim()) { out.innerHTML = '<p class="none">Results will appear here as you type.</p>'; return; }
  const {results, mode, phrases, queryWeights, queryLength} = search(model, q), multi = BOOL.includes(mode);
  const allZero = results.length && results.every(d => d.score === 0);
  out.innerHTML = `<div class="layout"><section aria-label="Results"><div class="results-head"><h2>Results</h2><span class="muted small">${results.length ? `${results.length} of ${plural(model.documents.length, 'document')}` : 'none found'}</span></div>
    ${results.length ? results.map((d, i) => `<article class="result"><span class="rank">${i + 1}</span><a class="docname" href="#documents" data-open="${d.id}">${esc(d.name)}</a><span class="score" title="Cosine similarity with your search"><b>${fmt(d.score)}</b><span>similarity</span></span>
      <p class="${d.text.length > 320 ? 'clamp' : ''}">${highlight(d, phrases, d.positions)}</p>${d.text.length > 320 ? '<button type="button" class="expand">Read more</button>' : ''}
      <div class="meta"><span>${plural(d.wordCount, 'word')}</span>${d.positions.map((ps, j) => ps.length ? `<span>${multi ? `“${esc(phrases[j])}” at ` : 'starts at word '}${ps.slice(0, 10).join(', ')}${ps.length > 10 ? ' …' : ''}</span>` : '').join('')}</div>
      <div class="bar" aria-hidden="true"><i style="width:${Math.round(d.score * 100)}%"></i></div></article>`).join('')
      : '<p class="none">No document contains that. Try fewer words, or check the spelling.</p>'}</section>
    <aside class="notes" aria-label="How this was scored"><h2>How this was scored</h2><dl><dt>Search type</dt><dd>${esc(mode === "PHRASE" ? (tokenize(phrases[0]).length===1 ? "Term search" : "Phrase search") : mode === "NOT" ? "AND NOT" : mode)}</dd><dt>Documents found</dt><dd>${results.length}</dd><dt>Query vector length</dt><dd>${fmt(queryLength, 6)}</dd></dl>
    ${queryWeights.length ? table(['Term', 'TF weight', 'TF-IDF', 'Normalization'], queryWeights.map(w => [w.term, fmt(w.weightedTf), fmt(w.tfidf), fmt(w.normalized)])) : ''}
    <p class="small" style="margin-top:14px">${modeNotes[mode] || modeNotes.PHRASE}</p>
    ${allZero ? '<p class="small">All scores are 0: the query and matching documents have no shared nonzero weights. The matching rules still apply.</p>' : ''}</aside></div>`;
}
function searchPage() {
  main.innerHTML = heading('Search', 'Term search: one word. Phrase search: consecutive words. Boolean search: join two terms or phrases with <code>AND</code> or <code>AND NOT</code> in capitals.');
  if (!model) { main.innerHTML += blank(); return; }
  const ex = isSample() ? ['online', ...queries] : exampleQueries();
  main.innerHTML += (model.documents.length < 2 ? '<p class="notice">With only one document every score is 0, because a word that appears in every document carries no weight. Add another document to get a ranking.</p>' : '') +
    `<form id="search-form" role="search"><div class="finder"><input id="query" type="search" autocomplete="off" spellcheck="false" aria-label="Search your documents" placeholder="e.g. ${esc(ex[0] || 'online learning')}" value="${esc(currentQuery)}" required><button class="primary" type="submit">Search</button></div></form>
    <p id="suggestion" class="suggestion" aria-live="polite" hidden></p><p id="query-error" class="error" role="alert" hidden></p>
    ${ex.length ? `<p class="try">Try: ${ex.map(q => `<button type="button" data-example="${esc(q)}">${esc(q)}</button>`).join(' ')}</p>` : ''}
    <p class="summary">Searching ${plural(model.documents.length, 'document')}: ${model.terms.length} different words, ${totalWords()} in total.</p><div id="results" aria-live="polite"></div>`;
  const input = main.querySelector('#query'), err = main.querySelector('#query-error');
  const box = main.querySelector('#suggestion');
  let timer;
  const run = (q, quiet) => {
    clearTimeout(timer);
    box.replaceChildren();
    const correction = suggest(model, q);
    box.hidden = !correction;
    if (correction) {
      box.append('Did you mean: ');
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'linkbtn accent'; b.textContent = correction;
      b.addEventListener('click', () => { input.value = correction; run(correction); input.focus(); });
      box.append(b);
    }
    try { renderResults(q); currentQuery = q; err.hidden = true; }
    catch (e) { err.hidden = !!quiet; err.textContent = e.message; main.querySelector('#results').innerHTML = ''; }
  };
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => run(input.value, true), 150); });
  main.querySelector('#search-form').addEventListener('submit', e => { e.preventDefault(); run(input.value); });
  main.querySelectorAll('[data-example]').forEach(b => b.addEventListener('click', () => { input.value = b.dataset.example; run(b.dataset.example); input.focus(); }));
  run(currentQuery, true);
}

function docList() {
  const f = docFilter.toLowerCase().trim();
  const list = model.documents.map((d, i) => ({d, i})).filter(({d}) => !f || d.name.toLowerCase().includes(f) || d.text.toLowerCase().includes(f));
  if (!list.length) return '<p class="empty">No document matches that.</p>';
  return list.map(({d, i}) => {
    const toks = tokenize(d.text).slice(0, 400), flat = d.text.replace(/\s+/g, ' ').trim();
    return `<details class="doc" id="doc-${d.id}" ${openDocId === d.id ? 'open' : ''}><summary><span class="doc-name">${esc(d.name)}</span><span class="doc-meta">${plural(d.wordCount, 'word')} · ${kb(d.text.length)}</span><span class="doc-preview">${esc(flat.slice(0, 160))}</span></summary>
      <div class="doc-body"><div class="doc-text" tabindex="0">${esc(d.text.slice(0, SHOW_CHARS))}${d.text.length > SHOW_CHARS ? '\n\n… (shortened for display, the full text is indexed)' : ''}</div>
      <details><summary>Numbered words (${d.id})</summary><p class="tokens">${toks.map((t, k) => `<span><sup>${k + 1}</sup>${esc(t)}</span>`).join('')}${d.wordCount > toks.length ? `<span class="muted">+${d.wordCount - toks.length} more</span>` : ''}</p></details>
      <p class="doc-actions"><button type="button" class="linkbtn danger" data-remove="${i}">Remove this document</button></p></div></details>`;
  }).join('');
}
function documentsPage() {
  main.innerHTML = heading('Documents', 'Add the text you want to search. Everything stays in this browser.') +
    `<div class="docs-layout"><section class="adder" id="adder" aria-label="Add documents"><h2>Add documents</h2>
      <button class="primary" data-act="pick">Choose files</button><button class="secondary" data-act="folder">Choose folder</button><button class="secondary" data-act="paste">Paste text</button>${sample ? '<button class="secondary" data-act="sample">Load the sample set</button>' : ''}
      <p class="hint">Or drop files anywhere on this page. Plain text works best: ${ACCEPTED.slice(0, 5).map(e => '.' + e).join(', ')} and similar, up to 3 MB each.</p>
      ${model ? '<button type="button" class="linkbtn danger" data-act="clear">Remove all documents</button>' : ''}</section>
    <section aria-label="Your documents">${model ? `<div class="doclist-head"><h2>${plural(model.documents.length, 'document')}</h2><input id="doc-filter" class="filter" type="search" placeholder="Filter by name or text" aria-label="Filter documents" value="${esc(docFilter)}"></div><div id="doc-list">${docList()}</div>`
      : '<div class="doclist-head"><h2>Your documents</h2></div><p class="none">Nothing here yet. Add a few files, or load the sample set to see how it works.</p>'}</section></div>`;
  main.querySelector('#doc-filter')?.addEventListener('input', e => { docFilter = e.target.value; main.querySelector('#doc-list').innerHTML = docList(); });
  if (openDocId) { document.getElementById('doc-' + openDocId)?.scrollIntoView({block: 'center'}); openDocId = null; }
}

function indexPage() {
  main.innerHTML = heading('Word index', 'Every word found in your documents, how many documents contain it, and where it appears. Word numbers count from 1.');
  if (!model) { main.innerHTML += blank(); return; }
  main.innerHTML += `<div class="toolbar"><input type="search" id="term-filter" class="filter" placeholder="Find a word" aria-label="Find a word"><span class="muted small" id="count"></span><span class="grow">${dl('positional_index.csv')}</span></div><div id="index-table"></div>`;
  const update = () => {
    const q = main.querySelector('#term-filter').value.toLowerCase().trim(), all = model.terms.filter(t => t.includes(q));
    main.querySelector('#count').textContent = `${all.length} of ${model.terms.length} words`;
    main.querySelector('#index-table').innerHTML = table(['Word', 'Documents', 'Where it appears (document: word numbers)'], all.slice(0, ROW_CAP).map(t => [t, model.df[t], Object.entries(model.index[t]).map(([d, p]) => `${d}: ${p.slice(0, 20).join(', ')}${p.length > 20 ? ' …' : ''}`).join('   ')]), {wideLast: true}) + capNote(ROW_CAP, all.length) + legend();
  };
  main.querySelector('#term-filter').addEventListener('input', update); update();
}
function matrixPage(vector) {
  const key = vector ? 'vectors' : 'statistics';
  main.innerHTML = heading(vector ? 'Vectors' : 'Term weights', vector ? 'Each document as a row of numbers, one per word. A search is compared against these.' : 'How often each word appears in each document, and how much that word helps tell documents apart.');
  if (!model) { main.innerHTML += blank(); return; }
  const options = vector ? [['tfidf', 'TF-IDF', 'tfidf.csv'], ['normalized', 'Normalization', 'normalized_tfidf.csv'], ['lengths', 'Document lengths', 'document_lengths.csv']] : [['tf', 'TF', 'tf.csv'], ['weightedTf', 'TF weight', 'weighted_tf.csv'], ['dfidf', 'DF / IDF', 'df_idf.csv']];
  const notes = {tf: 'How many times the word appears in each document.', weightedTf: 'Repeats count for less and less: 1 + log10(count), or 0 if the word is missing.', dfidf: 'Rare words say more about a document than common ones: log10(documents ÷ documents containing the word).', tfidf: 'Softened count × rarity: how much each word counts in each document.', normalized: 'Each document scaled to length 1, so long documents do not win just for being long.', lengths: 'The length of each document’s weight list before scaling.'};
  main.innerHTML += `<div class="views" role="group" aria-label="Choose a table">${options.map(([v, l]) => `<button type="button" data-view="${v}">${l}</button>`).join('')}</div>
    <div class="toolbar"><input id="term-filter" class="filter" type="search" placeholder="Find a word" aria-label="Find a word"><span class="grow" id="matrix-download"></span></div><p class="note" id="matrix-note"></p><div id="matrix-table"></div>`;
  const update = () => {
    const k = view[key], filter = main.querySelector('#term-filter');
    main.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === k)));
    const all = model.terms.filter(t => t.includes(filter.value.toLowerCase().trim())); filter.disabled = k === 'lengths';
    main.querySelector('#matrix-download').innerHTML = dl(options.find(o => o[0] === k)[2]);
    main.querySelector('#matrix-note').textContent = notes[k];
    let h, rows, extra = '';
    if (k === 'dfidf') { h = ['Term', 'DF', 'IDF']; rows = all.slice(0, ROW_CAP).map(t => [t, model.df[t], fmt(model.idf[t])]); extra = capNote(ROW_CAP, all.length); }
    else if (k === 'lengths') { h = ['Document', 'Name', 'Length']; rows = model.documents.map((d, i) => [d.id, d.name, fmt(model.lengths[i], 6)]); }
    else { h = ['Word', ...model.documents.map(d => d.id)]; rows = all.slice(0, ROW_CAP).map(t => [t, ...model[k][t].map(v => v === 0 ? '0' : k === 'tf' ? v : fmt(v))]); extra = capNote(ROW_CAP, all.length) + legend(); }
    main.querySelector('#matrix-table').innerHTML = table(h, rows) + extra;
  };
  main.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => { view[key] = b.dataset.view; update(); }));
  main.querySelector('#term-filter').addEventListener('input', update); update();
}

const expected = [[['d1', 1], ['d5', .4476], ['d2', .4226], ['d9', .1939]], [['d3', .4226], ['d5', .3051], ['d8', .2731]], [['d5', .5322]], [['d1', 1], ['d2', .4226], ['d9', .1939]]];
const isSample = () => sample && model && model.documents.length === sample.documents.length && sample.documents.every((d, i) => model.documents[i].text === d.text);
function validationPage() {
  main.innerHTML = heading('Check results', 'Each search below is calculated twice: once by the search engine, and once by a separate routine that reads the raw text and ignores the index. If both give the same documents, order and scores, the search is marked as agreeing.');
  if (!model) { main.innerHTML += blank(); return; }
  if (!valQueries) valQueries = exampleQueries().slice(0, 5);
  const checks = valQueries.map(q => verifyQuery(model, q)), agree = checks.filter(c => c.pass).length;
  main.innerHTML += `<form id="val-form" class="check-form"><input id="val-query" type="search" autocomplete="off" spellcheck="false" aria-label="A search to check" placeholder="Add a search to check, e.g. ${esc(exampleQueries()[1] || 'a phrase')}" required><button class="primary" type="submit">Check</button></form><p id="val-error" class="error" role="alert" hidden></p>
    <div class="checks-summary"><h2>${agree} of ${checks.length} agree</h2><button type="button" class="linkbtn" data-vreset>Reset to suggested searches</button></div>` +
    (checks.length ? checks.map((c, i) => {
      const n = Math.max(c.engine?.length || 0, c.reference?.length || 0);
      const body = c.error ? `<p class="error" style="margin:0 0 12px">${esc(c.error)}</p>` : n ? table(['#', 'Engine', 'Score', 'Second method', 'Score'], Array.from({length: n}, (_, k) => [k + 1, c.engine[k] ? docLabel(c.engine[k].id) : '—', c.engine[k] ? fmt(c.engine[k].score, 6) : '—', c.reference[k] ? docLabel(c.reference[k].id) : '—', c.reference[k] ? fmt(c.reference[k].score, 6) : '—'])) : '<p class="note">Neither method finds a matching document.</p>';
      return `<section class="check"><div class="check-head"><span class="state ${c.pass ? 'ok' : 'bad'}">${c.error ? '! Not valid' : c.pass ? '✓ Agree' : '✗ Differ'}</span><span class="check-q">${esc(c.query)}</span><button type="button" class="linkbtn danger" data-vremove="${i}">Remove</button></div>${body}</section>`;
    }).join('') : '<p class="none">No searches to check. Add one above.</p>') +
    (isSample() ? `<div class="checks-summary"><h2>Published answers</h2>${'<a href="./outputs/rankings.csv" download>Download rankings</a>'}</div><p class="note" style="margin-top:12px">With the sample set loaded, the four assigned searches can also be compared with the course reference answers.</p>${table(['Search', 'Result'], queries.map((q, i) => { const a = search(model, q).results; return [q, a.length === expected[i].length && a.every((r, j) => r.id === expected[i][j][0] && Math.abs(r.score - expected[i][j][1]) < .00005) ? '✓ matches' : '✗ differs']; }))}` : '');
  main.querySelector('#val-form').addEventListener('submit', e => {
    e.preventDefault();
    const q = main.querySelector('#val-query').value.trim(), err = main.querySelector('#val-error');
    if (!q) return;
    const r = verifyQuery(model, q);
    if (r.error) { err.textContent = r.error; err.hidden = false; return; }
    valQueries = [q, ...valQueries.filter(x => x !== q)]; validationPage();
  });
  main.querySelector('[data-vreset]').addEventListener('click', () => { valQueries = null; validationPage(); });
  main.querySelectorAll('[data-vremove]').forEach(b => b.addEventListener('click', () => { valQueries.splice(Number(b.dataset.vremove), 1); validationPage(); }));
}
function methodPage() {
  const steps = [
    ['Positional Index', 'Lowercase and tokenize. Store all positions starting at 1. The hosted browser builds its own index; the local PySpark application builds the index with Spark.', 'term → document ID → positions'],
    ['TF, DF and TF weight', 'TF counts occurrences in a document; DF counts documents containing a term.', 'TF weight = 1 + log₁₀(TF) if TF > 0; otherwise 0'],
    ['IDF', 'N is the number of documents in the imported collection.', 'IDF = log₁₀(N / DF)'],
    ['TF-IDF', 'Multiply the two weights for each term.', 'TF-IDF = TF weight × IDF'],
    ['Length and Normalization', 'Use the full vocabulary for each document and query. A zero-length vector remains zero.', 'L(doc) = √Σ(TF-IDF)²\nNormalization = TF-IDF / L(doc)\nUse L(query) for the query.'],
    ['Query processing', 'One term uses its postings. Phrases require consecutive positions. Boolean AND intersects matching sets; AND NOT subtracts the second set. Only positive terms score AND NOT.', 'Phrase: p, p+1, p+2, …\nAND: A ∩ B\nAND NOT: A − B'],
    ['Similarity and ranking', 'Multiply normalized document and query weights for each term, sum, then sort descending.', 'Similarity = Σ (Normalization(doc) × Normalization(query))'],
    ['Spelling suggestion (extra)', 'Optimal string alignment (restricted Damerau–Levenshtein). An unknown term is compared with the current vocabulary; insertion, deletion, replacement and adjacent swap each cost 1. Choose minimum distance, then larger DF, then alphabetical order. Limit 1 edit for 3–5 letters, 2 for 6–40. Exact terms and Boolean operators are unchanged. Click the suggestion to search it; no automatic correction.', 'D(i,j) = min(D(i−1,j)+1, D(i,j−1)+1, D(i−1,j−1)+[aᵢ ≠ bⱼ])\nIf adjacent letters are swapped: also min with D(i−2,j−2)+1\nD(i,0)=i; D(0,j)=j']];
  main.innerHTML = heading('How it works', 'What happens between adding a document and seeing a ranked result.') + `<ol class="steps">${steps.map(([t, d, f]) => `<li><div><h2>${t}</h2><p>${d}</p><pre class="formula">${esc(f)}</pre></div></li>`).join('')}</ol>`;
}

const pages = {search: searchPage, documents: documentsPage, index: indexPage, statistics: () => matrixPage(false), vectors: () => matrixPage(true), validation: validationPage, method: methodPage};
let shown = null;
function render() {
  const h = location.hash.slice(1), p = Object.hasOwn(pages, h) ? h : (shown || (model ? 'search' : 'documents'));
  shown = p;
  document.title = `${labels[p]} · EduSearch`;
  document.querySelectorAll('[data-page]').forEach(a => a.dataset.page === p ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  try { pages[p](); }
  catch (e) { console.error(e); main.innerHTML = `<h1>Something went wrong</h1><p class="lead">This page failed to display (${esc(e.message)}). Your documents are safe.</p><p><button class="primary" onclick="location.reload()">Reload the page</button></p>`; }
}
const picker = document.querySelector('#global-picker'), dialog = document.querySelector('#paste-dialog');
document.querySelector('#folder-picker').addEventListener('change',e=>{addFiles([...e.target.files].filter(f=>f.name.toLowerCase().endsWith('.txt')));e.target.value='';});
picker.accept = ACCEPTED.map(e => '.' + e).join(',');
picker.addEventListener('change', () => { const l = [...picker.files]; picker.value = ''; if (l.length) addFiles(l); });
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]'), c = e.target.closest('[data-csv]'), r = e.target.closest('[data-remove]'), x = e.target.closest('.expand'), o = e.target.closest('[data-open]');
  if (a) ({pick: () => picker.click(), folder: () => document.querySelector("#folder-picker").click(), paste: () => { dialog.showModal(); document.querySelector('#p-name').focus(); }, sample: loadSample, clear: clearAll})[a.dataset.act]();
  else if (c && model) { const url = URL.createObjectURL(new Blob([csvFor(c.dataset.csv)], {type: 'text/csv;charset=utf-8'})); Object.assign(document.createElement('a'), {href: url, download: c.dataset.csv}).click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
  else if (r) removeDoc(Number(r.dataset.remove));
  else if (x) { const p = x.previousElementSibling; p.classList.toggle('open'); x.textContent = p.classList.contains('open') ? 'Show less' : 'Read more'; }
  else if (o) openDocId = o.dataset.open;
});
document.querySelector('#paste-form').addEventListener('submit', e => {
  e.preventDefault();
  const t = document.querySelector('#p-text'), n = document.querySelector('#p-name'), err = document.querySelector('#p-error');
  if (!tokenize(t.value).length) { err.textContent = 'Add some text first: the box has no words in it.'; err.hidden = false; t.focus(); return; }
  err.hidden = true; dialog.close(); addText(n.value, t.value); t.value = n.value = '';
});
document.querySelector('#p-cancel').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', e => { const r = dialog.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close(); });
const veil = document.querySelector('#dropveil'); let depth = 0;
const hasFiles = e => e.dataTransfer?.types?.includes('Files');
addEventListener('dragenter', e => { if (hasFiles(e)) { depth++; veil.classList.add('on'); document.querySelector('#adder')?.classList.add('over'); } });
addEventListener('dragleave', e => { if (hasFiles(e) && --depth <= 0) { depth = 0; veil.classList.remove('on'); document.querySelector('#adder')?.classList.remove('over'); } });
addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
addEventListener('drop', e => { if (!hasFiles(e)) return; e.preventDefault(); depth = 0; veil.classList.remove('on'); document.querySelector('#adder')?.classList.remove('over'); addFiles([...e.dataTransfer.files]); });
addEventListener('keydown', e => { if (e.key === '/' && !e.ctrlKey && !e.metaKey && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { const q = document.querySelector('#query'); if (q) { e.preventDefault(); q.focus(); q.select(); } } });
try { const res = await fetch(new URL('./data/model.json', import.meta.url)); if (res.ok) sample = await res.json(); } catch {}
const storedFiles = await loadFiles();
files = storedFiles ?? (sample?.documents ?? []).map(d => ({name: d.id + '.txt', text: d.text}));
try { await commit(); } catch { files = []; await commit(); }
render();
window.addEventListener('hashchange', () => { if (!location.hash.slice(1)) shown = null; const jump = !openDocId; render(); if (jump) window.scrollTo(0, 0); main.focus({preventScroll: true}); });
