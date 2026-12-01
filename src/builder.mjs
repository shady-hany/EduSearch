import {tokenize} from './engine.mjs';

const weightedTf = n => n ? 1 + Math.log10(n) : 0;

export function buildModel(files) {
  const docs = files.map((f, i) => ({id: 'd' + (i + 1), name: f.name, text: f.text, tokens: tokenize(f.text)}))
                    .filter(d => d.tokens.length);
  if (!docs.length) throw Error('None of the files contained any readable text.');
  docs.forEach((d, i) => { d.id = 'd' + (i + 1); });
  const index = Object.create(null);
  docs.forEach(d => d.tokens.forEach((t, p) => {
    ((index[t] ??= {})[d.id] ??= []).push(p + 1);
  }));
  const terms = Object.keys(index).sort();
  const N = docs.length;
  const tf = {}, wtf = {}, df = {}, idf = {}, tfidf = {}, normalized = {};
  for (const t of terms) {
    tf[t] = docs.map(d => (index[t][d.id] || []).length);
    df[t] = Object.keys(index[t]).length;
    idf[t] = Math.log10(N / df[t]);
    wtf[t] = tf[t].map(weightedTf);
    tfidf[t] = wtf[t].map(v => v * idf[t]);
  }
  const lengths = docs.map((_, i) => Math.sqrt(terms.reduce((s, t) => s + tfidf[t][i] ** 2, 0)));
  for (const t of terms) normalized[t] = tfidf[t].map((v, i) => lengths[i] ? v / lengths[i] : 0);
  return {
    documents: docs.map(d => ({id: d.id, name: d.name, text: d.text, wordCount: d.tokens.length})),
    terms, index: {...index}, tf, weightedTf: wtf, df, idf, tfidf, lengths, normalized, engine: 'browser'
  };
}

export const ACCEPTED = ['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'html', 'htm', 'log', 'xml'];

export async function readFileText(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  let text = await file.text();
  if (ext === 'html' || ext === 'htm') {
    const doc = new DOMParser().parseFromString(text, 'text/html');
    doc.querySelectorAll('script,style').forEach(n => n.remove());
    text = doc.body?.textContent || '';
  }
  return text;
}
const DB = 'edusearch', STORE = 'kv';
const open = () => new Promise((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE);
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
export async function saveFiles(files) {
  try {
    const db = await open();
    await new Promise((res, rej) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(files, 'files'); tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
    return true;
  } catch { return false; }
}
export function uniqueName(existing, name) {
  if (!existing.includes(name)) return name;
  const dot = name.lastIndexOf('.'), base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
  for (let n = 2; ; n++) { const c = `${base} (${n})${ext}`; if (!existing.includes(c)) return c; }
}
export async function loadFiles() {
  try {
    const db = await open();
    return await new Promise((res, rej) => { const q = db.transaction(STORE).objectStore(STORE).get('files'); q.onsuccess = () => res(q.result ?? null); q.onerror = () => rej(q.error); });
  } catch { return null; }
}
