import {tokenize, parseQuery, search} from './engine.mjs';

const wtf = n => n ? 1 + Math.log10(n) : 0;

export function independentSearch(documents, query) {
  const {mode, phrases} = parseQuery(query);
  const docs = documents.map(d => ({id: d.id, tokens: tokenize(d.text)}));
  const N = docs.length;
  const contains = (toks, phrase) => {
    const p = tokenize(phrase);
    if (!p.length) return false;
    for (let i = 0; i + p.length <= toks.length; i++) if (p.every((t, k) => toks[i + k] === t)) return true;
    return false;
  };
  const A = docs.map(d => contains(d.tokens, phrases[0]));
  const B = phrases[1] ? docs.map(d => contains(d.tokens, phrases[1])) : docs.map(() => false);
  const ok = {PHRASE: (a) => a, AND: (a, b) => a && b, OR: (a, b) => a || b, NOT: (a, b) => a && !b,
              XOR: (a, b) => a !== b, XNOR: (a, b) => a === b, NAND: (a, b) => !(a && b), NOR: (a, b) => !a && !b}[mode];
  const df = new Map();
  docs.forEach(d => new Set(d.tokens).forEach(t => df.set(t, (df.get(t) || 0) + 1)));
  const idf = t => df.has(t) ? Math.log10(N / df.get(t)) : 0;
  const counts = toks => toks.reduce((m, t) => m.set(t, (m.get(t) || 0) + 1), new Map());
  const scoring = ['NOT', 'PHRASE'].includes(mode) ? [phrases[0]] : phrases;
  const q = counts(tokenize(scoring.join(' ')));
  const qw = [...q].map(([t, c]) => [t, wtf(c) * idf(t)]);
  const qLen = Math.sqrt(qw.reduce((s, [, w]) => s + w * w, 0));
  const rows = [];
  docs.forEach((d, i) => {
    if (!ok(A[i], B[i])) return;
    const c = counts(d.tokens);
    const dLen = Math.sqrt([...c].reduce((s, [t, n]) => s + (wtf(n) * idf(t)) ** 2, 0));
    let score = 0;
    if (qLen && dLen) for (const [t, w] of qw) score += (w / qLen) * ((wtf(c.get(t) || 0) * idf(t)) / dLen);
    rows.push({id: d.id, score: Math.max(0, Math.min(1, score))});
  });
  return rows.sort((a, b) => b.score - a.score || Number(a.id.slice(1)) - Number(b.id.slice(1)));
}

export function verifyQuery(model, query) {
  try {
    const engine = search(model, query).results.map(r => ({id: r.id, score: r.score}));
    const reference = independentSearch(model.documents, query);
    const same = engine.length === reference.length && engine.every((r, i) => r.id === reference[i].id && Math.abs(r.score - reference[i].score) < 1e-9);
    return {query, pass: same, engine, reference};
  } catch (e) {
    return {query, error: e.message};
  }
}
