// check.mjs: checks your code the way a reviewer would.
//
// Run it in this folder:
//
//     node check.mjs
//
// Each line says PASS or FAIL, and a FAIL line says what came back instead. It reads your files fresh
// every time, so just run it again after a change. The checks read your HTML and CSS as text and call your
// JavaScript functions with values of their own, so they run without a browser. You do not need to change
// this file.

import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inspect, isDeepStrictEqual } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

const SECONDS = 5;                                // the most time one check may take
const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------- what the checks use
const CHECKS = [];

function check(name, fn) {
  CHECKS.push({ name, fn });
}

class Failed extends Error {}

function fail(message) {
  throw new Failed(message);
}

function show(value) {
  const text = inspect(value, { depth: 5, breakLength: Infinity, maxArrayLength: 40, maxStringLength: 200 });
  return text.length > 400 ? `${text.slice(0, 400)} (and more)` : text;
}

// expect(actual, wanted): the same value, compared all the way down (arrays and objects too).
function expect(actual, wanted, what = '') {
  if (!isDeepStrictEqual(actual, wanted)) {
    fail(`${what ? `${what}: ` : ''}got ${show(actual)}, expected ${show(wanted)}`);
  }
}

// ok(test, message): fail with the message when the test is false.
function ok(test, message) {
  if (!test) fail(message);
}

// near(actual, wanted): numbers equal to within a small tolerance (for sums of decimals).
function near(actual, wanted, what = '', tolerance = 1e-6) {
  if (typeof actual !== 'number' || !(Math.abs(actual - wanted) <= tolerance)) {
    fail(`${what ? `${what}: ` : ''}got ${show(actual)}, expected ${wanted}`);
  }
}

// throws(fn, what): the call must throw an Error; gives back its message.
function throws(fn, what) {
  try {
    fn();
  } catch (err) {
    if (err instanceof Failed || isTodo(err)) throw err;
    return String(err && err.message);
  }
  return fail(`${what}: expected an error, but it gave an answer instead`);
}

// randomFrom(0.5, 0.1): a stand-in for Math.random that gives these numbers in turn, then again.
function randomFrom(...values) {
  let i = 0;
  const random = () => {
    random.calls += 1;
    const v = values[i % values.length];
    i += 1;
    return v;
  };
  random.calls = 0;
  return random;
}

// fakeStorage(): a stand-in for localStorage. Like the real one, it keeps every value as text.
function fakeStorage(start = {}) {
  const data = new Map(Object.entries(start).map(([k, v]) => [k, String(v)]));
  return {
    data,
    get length() { return data.size; },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => (data.has(String(k)) ? data.get(String(k)) : null),
    setItem: (k, v) => { data.set(String(k), String(v)); },
    removeItem: (k) => { data.delete(String(k)); },
    clear: () => { data.clear(); },
  };
}

// load('./tasks.js'): your module, loaded fresh, or a message that says why it would not load.
async function load(file) {
  try {
    return await import(`${pathToFileURL(path.join(HERE, file)).href}?fresh=${Date.now()}`);
  } catch (err) {
    parentPort.postMessage({ type: 'fatal', text: `${file} could not be loaded, so no check ran.\n${describe(err)}` });
    setInterval(() => {}, 60000);              // wait here until the supervisor stops this thread
    return new Promise(() => {});
  }
}

function isTodo(err) {
  return err instanceof Error && /^TODO \d+/.test(err.message);
}

// Where an error happened in your files: "tasks.js line 42".
function whereIn(err) {
  for (const line of String(err && err.stack).split('\n')) {
    const m = line.match(/file:\/\/\/?(.+?):(\d+):\d+\)?$/);
    if (!m) continue;
    const name = path.basename(decodeURIComponent(m[1]).replace(/\?fresh=\d+$/, ''));
    if (name !== 'check.mjs') return `${name} line ${m[2]}`;
  }
  return '';
}

function describe(err) {
  if (err instanceof Failed) return err.message;
  if (isTodo(err)) return `not written yet: ${err.message}`;
  if (!(err instanceof Error)) return `your code threw ${show(err)}, not an Error`;
  const where = whereIn(err);
  let text = `${err.name}: ${err.message}${where ? ` (${where})` : ''}`;
  if (err.name === 'ReferenceError' && /\b(document|window|localStorage|requestAnimationFrame)\b/.test(err.message)) {
    text += '\nThe checks run without a page: keep code that uses the page in main.js';
  } else if (err.name === 'SyntaxError' && !where) {
    const at = String(err.stack).split('\n')[0];
    if (at.includes('file:')) text += `\nat ${at.replace(/^file:\/\/\/?/, '')}`;
  }
  return text;
}

// ---------------------------------------------------------------- reading your HTML and CSS files
// The checks read your files as text, the way a reviewer reads the source. They never open a browser, so
// what a page looks like is for you to test by hand (the test plan in the guide).

// fileText('index.html'): the text of a file in this folder, or a FAIL that says it is missing.
function fileText(file) {
  const full = path.join(HERE, file);
  if (!existsSync(full)) fail(`${file} is missing: it should be in this folder, next to check.mjs`);
  return readFileSync(full, 'utf8');
}

// fileExists('images/one.webp'), and fileSize('images/one.webp') in bytes.
function fileExists(file) {
  return existsSync(path.join(HERE, file));
}

function fileSize(file) {
  return statSync(path.join(HERE, file)).size;
}

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source',
  'track', 'wbr']);
const RAW_TAGS = new Set(['script', 'style', 'textarea', 'title']);
const TAG_RE = /<!--[\s\S]*?(?:-->|$)|<![^>]*>|<[/]([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*([/]?)>/g;
const ATTR_RE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '(c)', middot: '-' };

function decode(textIn) {
  return textIn.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, name) => {
    if (name[0] === '#') {
      const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return Number.isFinite(code) ? String.fromCodePoint(code) : all;
    }
    return ENTITIES[name.toLowerCase()] ?? all;
  });
}

// page('index.html'): the page as a tree. Each element is { tag, attrs, children, parent, line, file }, and
// the text between tags is kept as { text } children. find(), first() and text() below work on it.
// parseHtml(text, name) does the same for HTML that is not in a file, such as what a component draws.
function page(file) {
  return parseHtml(fileText(file), file);
}

function parseHtml(source, file) {
  const starts = [0];
  for (let i = source.indexOf('\n'); i !== -1; i = source.indexOf('\n', i + 1)) starts.push(i + 1);
  const lineOf = (index) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= index) lo = mid; else hi = mid - 1;
    }
    return lo + 1;
  };
  const root = { tag: '#document', attrs: {}, children: [], parent: null, line: 1, file };
  let node = root;
  let last = 0;
  const re = new RegExp(TAG_RE.source, 'g');
  for (let m = re.exec(source); m; m = re.exec(source)) {
    if (m.index > last) node.children.push({ text: decode(source.slice(last, m.index)) });
    last = re.lastIndex;
    if (m[1]) {
      const name = m[1].toLowerCase();
      for (let n = node; n && n !== root; n = n.parent) {
        if (n.tag === name) {
          node = n.parent;
          break;
        }
      }
    } else if (m[2]) {
      const name = m[2].toLowerCase();
      const attrs = {};
      for (const a of m[3].matchAll(ATTR_RE)) attrs[a[1].toLowerCase()] = decode(a[2] ?? a[3] ?? a[4] ?? '');
      const el = { tag: name, attrs, children: [], parent: node, line: lineOf(m.index), file };
      node.children.push(el);
      if (RAW_TAGS.has(name)) {
        const close = source.toLowerCase().indexOf(`</${name}`, last);
        const end = close === -1 ? source.length : close;
        el.children.push({ text: name === 'title' || name === 'textarea' ? decode(source.slice(last, end)) : source.slice(last, end) });
        last = close === -1 ? source.length : source.indexOf('>', close) + 1;
        re.lastIndex = last;
      } else if (!VOID_TAGS.has(name) && !m[4]) {
        node = el;
      }
    }
  }
  if (last < source.length) node.children.push({ text: decode(source.slice(last)) });
  return root;
}

function parseSelector(selector) {
  const steps = [];
  let comb = ' ';
  for (const token of selector.trim().replace(/\s*>\s*/g, ' > ').split(/\s+/)) {
    if (token === '>') {
      comb = '>';
      continue;
    }
    const m = /^([a-zA-Z][\w-]*|\*)?((?:#[\w-]+|\.[\w-]+|\[[^\]]+\])*)$/.exec(token);
    if (!m) throw new Error(`check.mjs cannot read the selector "${selector}"`);
    const simple = { tag: m[1] && m[1] !== '*' ? m[1].toLowerCase() : null, id: null, classes: [], attrs: [] };
    for (const part of m[2].match(/#[\w-]+|\.[\w-]+|\[[^\]]+\]/g) || []) {
      if (part[0] === '#') simple.id = part.slice(1);
      else if (part[0] === '.') simple.classes.push(part.slice(1));
      else {
        const a = /^\[\s*([\w:-]+)\s*(?:([~^$*|]?=)\s*["']?([^"'\]]*)["']?\s*)?\]$/.exec(part);
        simple.attrs.push({ name: a[1].toLowerCase(), op: a[2] || null, value: a[3] ?? null });
      }
    }
    steps.push({ simple, comb });
    comb = ' ';
  }
  return steps;
}

function matchesSimple(el, s) {
  if (!el.tag || el.tag === '#document') return false;
  if (s.tag && el.tag !== s.tag) return false;
  if (s.id && el.attrs.id !== s.id) return false;
  const classes = (el.attrs.class || '').split(/\s+/);
  if (s.classes.some((c) => !classes.includes(c))) return false;
  return s.attrs.every(({ name, op, value }) => {
    if (!(name in el.attrs)) return false;
    const v = el.attrs[name];
    if (op === '=') return v === value;
    if (op === '^=') return v.startsWith(value);
    if (op === '$=') return v.endsWith(value);
    if (op === '*=') return v.includes(value);
    if (op === '~=') return v.split(/\s+/).includes(value);
    return true;
  });
}

function matchesAt(el, steps, i) {
  if (!matchesSimple(el, steps[i].simple)) return false;
  if (i === 0) return true;
  if (steps[i].comb === '>') return Boolean(el.parent) && matchesAt(el.parent, steps, i - 1);
  for (let p = el.parent; p; p = p.parent) if (matchesAt(p, steps, i - 1)) return true;
  return false;
}

function allElements(root) {
  const out = [];
  const walk = (n) => {
    for (const c of n.children || []) {
      if (c.tag) {
        out.push(c);
        walk(c);
      }
    }
  };
  walk(root);
  return out;
}

// find(root, 'section > h2'): every element inside root that matches, in page order. A selector is tags,
// #ids, .classes and [attributes] (also [attr="value"], ^= $= *= ~=), joined by spaces or >.
function find(root, selector) {
  const steps = parseSelector(selector);
  return allElements(root).filter((el) => matchesAt(el, steps, steps.length - 1));
}

// first(root, 'h1'): the first match, or null.
function first(root, selector) {
  return find(root, selector)[0] ?? null;
}

function rawText(n) {
  if (n.text !== undefined) return n.text;
  if (n.tag === 'script' || n.tag === 'style' || n.tag === 'template') return '';
  if (n.tag === 'br') return ' ';
  if (n.tag === 'img') return ` ${n.attrs.alt ?? ''} `;
  return n.children.map(rawText).join('');
}

// text(el): the words inside an element (with the alt text of images), runs of spaces made one.
function text(el) {
  return el ? rawText(el).replace(/\s+/g, ' ').trim() : '';
}

// at(el): "index.html line 12", for messages.
function at(el) {
  return `${el.file} line ${el.line}`;
}

// tagOf(el): a short picture of an element for messages, such as <img src="photo.webp">.
function tagOf(el) {
  const keys = ['id', 'class', 'href', 'src', 'name', 'type', 'for'].filter((k) => k in el.attrs);
  return `<${el.tag}${keys.map((k) => ` ${k}="${el.attrs[k]}"`).join('')}>`;
}

// css('style.css'): the rules of a style sheet, in order: { selectors, decls, media, line, file }. A rule
// inside @media keeps its condition in media (null outside); @keyframes and @font-face are left out.
// decls maps each property (lower case) to its last value, as written.
function css(file) {
  const source = fileText(file).replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
  const rules = [];
  let i = 0;
  const lineAt = (pos) => source.slice(0, pos).split('\n').length;
  const skipBlock = () => {
    let depth = 1;
    while (i < source.length && depth > 0) {
      if (source[i] === '{') depth += 1;
      else if (source[i] === '}') depth -= 1;
      i += 1;
    }
  };
  const readBlock = (media) => {
    while (i < source.length) {
      const open = source.indexOf('{', i);
      const close = source.indexOf('}', i);
      const semi = source.indexOf(';', i);
      if (close !== -1 && (open === -1 || close < open)) {
        i = close + 1;
        return;
      }
      if (open === -1) {
        i = source.length;
        return;
      }
      if (semi !== -1 && semi < open && source.slice(i, semi).trim().startsWith('@')) {
        i = semi + 1;
        continue;
      }
      const prelude = source.slice(i, open).trim();
      const line = lineAt(open);
      i = open + 1;
      if (/^@media/i.test(prelude)) {
        const inner = prelude.replace(/^@media\s*/i, '');
        readBlock(media ? `${media} and ${inner}` : inner);
        continue;
      }
      if (/^@(supports|layer|container)/i.test(prelude)) {
        readBlock(media);
        continue;
      }
      if (prelude.startsWith('@')) {
        skipBlock();
        continue;
      }
      const end = source.indexOf('}', i);
      const body = source.slice(i, end === -1 ? source.length : end);
      i = end === -1 ? source.length : end + 1;
      const decls = {};
      for (const part of body.split(';')) {
        const c = part.indexOf(':');
        if (c > 0) decls[part.slice(0, c).trim().toLowerCase()] = part.slice(c + 1).trim().replace(/\s+/g, ' ');
      }
      const selectors = prelude.split(',').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean);
      rules.push({ selectors, decls, media, line, file });
    }
  };
  readBlock(null);
  return rules;
}

// rulesFor(rules, '.card'): the rules whose selector list has exactly this selector.
function rulesFor(rules, selector) {
  const wanted = selector.trim().replace(/\s+/g, ' ');
  return rules.filter((r) => r.selectors.includes(wanted));
}

// prop(rules, '.card', 'display'): the last value given to a property for a selector, outside media
// queries; prop(rules, '.card', 'display', 'min-width') looks only inside media queries whose condition
// includes that text. null when it is never set.
function prop(rules, selector, property, mediaText = null) {
  let value = null;
  for (const r of rulesFor(rules, selector)) {
    const inMedia = mediaText === null ? r.media === null : r.media !== null && r.media.includes(mediaText);
    if (inMedia && property in r.decls) value = r.decls[property];
  }
  return value;
}

// ---------------------------------------------------------------- the supervisor (the first thread)
// The checks run in a second thread, so a loop that never ends can be stopped after SECONDS and the
// checks after it still run.
function runFrom(from) {
  return new Promise((resolve) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { from }, stdout: true, stderr: true });
    let total = 0;
    let passed = 0;
    let current = null;
    let logs = [];
    let timer = null;
    let settled = false;
    const finish = (stoppedAt) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate();
      resolve({ total, passed, stoppedAt });
    };
    const report = (good, name, detail) => {
      console.log(`  ${good ? 'PASS' : 'FAIL'}  ${name}`);
      if (detail) for (const line of detail.split('\n')) console.log(`        ${line}`);
      for (const line of logs.slice(0, 5)) console.log(`        console.log in your code: ${line}`);
      if (logs.length > 5) console.log(`        (and ${logs.length - 5} more console.log lines)`);
      logs = [];
    };
    worker.stdout.on('data', (d) => process.stdout.write(d));
    worker.stderr.on('data', (d) => process.stdout.write(d));
    worker.on('message', (m) => {
      if (m.type === 'total') total = m.n;
      if (m.type === 'done') finish(null);         // every check ran: stop the thread, even if a tool it used is open
      if (m.type === 'log') logs.push(m.text);
      if (m.type === 'fatal') {
        console.log(m.text);
        finish(null);
      }
      if (m.type === 'start') {
        current = m;
        clearTimeout(timer);
        timer = setTimeout(() => {
          report(false, m.name, `still running after ${SECONDS} seconds: look for a loop that never ends`);
          finish(m.i);
        }, SECONDS * 1000);
      }
      if (m.type === 'result') {
        clearTimeout(timer);
        current = null;
        if (m.ok) passed += 1;
        report(m.ok, m.name, m.detail);
      }
    });
    worker.on('error', (err) => {
      if (settled) return;
      if (current) {
        report(false, current.name, describe(err));
        finish(current.i);
      } else {
        console.log(describe(err));
        finish(null);
      }
    });
    worker.on('exit', () => {
      if (current && !settled) {
        report(false, current.name, 'it waited for something that never happened (a Promise that never settles?)');
        finish(current.i);
      } else {
        finish(null);
      }
    });
  });
}

if (isMainThread) {
  console.log('Checking your code\n');
  let from = 0;
  let total = 0;
  let passed = 0;
  for (;;) {
    const r = await runFrom(from);
    total = Math.max(total, r.total);
    passed += r.passed;
    if (r.stoppedAt === null) break;
    from = r.stoppedAt + 1;
  }
  if (total > 0) console.log(`\n${passed} of ${total} checks passed.`);
  process.exit(total > 0 && passed === total ? 0 : 1);
}

// ---------------------------------------------------------------- the checks (the second thread)
for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
  console[level] = (...args) => parentPort.postMessage({
    type: 'log', text: args.map((a) => (typeof a === 'string' ? a : show(a))).join(' ').slice(0, 300),
  });
}

// Clear Form: the page (index.html), the rules (validate.js) and the page script (main.js).
const html = () => page('index.html');

const FIELD_LIST = ['name', 'email', 'subject', 'message'];
const CONTROL_TAG = { name: 'input', email: 'input', subject: 'select', message: 'textarea' };
const DESCRIBED_BY = {
  name: ['name-error'],
  email: ['email-hint', 'email-error'],
  subject: ['subject-error'],
  message: ['message-hint', 'message-count', 'message-error'],
};

// main.js without its comments, so a TODO comment that names a call does not count as one.
const script = () => fileText('main.js').replace(/[/][*][\s\S]*?[*][/]/g, '').replace(/^\s*[/][/].*$/gm, '');

// The code inside one function of main.js, from its { to the matching }.
function body(name) {
  const code = script();
  const startAt = code.search(new RegExp(`function\\s+${name}\\s*\\(`));
  if (startAt === -1) fail(`main.js has no function ${name}() any more: keep the names the TODOs use`);
  const open = code.indexOf('{', startAt);
  let depth = 0;
  for (let i = open; i < code.length; i += 1) {
    if (code[i] === '{') depth += 1;
    if (code[i] === '}') depth -= 1;
    if (depth === 0) return code.slice(open + 1, i);
  }
  return code.slice(open + 1);
}

// ---------------------------------------------------------------- the page (given, and TODO 1)
check('the head is complete, and the summary, the thank-you panel and #announce are in the page', () => {
  const doc = html();
  ok(first(doc, 'html[lang]') && first(doc, 'meta[name="viewport"]') && first(doc, 'title')
    && first(doc, 'meta[name="description"]'), 'a line of the head is missing');
  ok(first(doc, 'script[type="module"][src="main.js"]'), 'no <script type="module" src="main.js">');
  ok(first(doc, '#error-summary[tabindex="-1"]') && first(doc, '#error-list') && first(doc, '#error-summary-title'),
    'the summary (#error-summary with tabindex="-1", #error-summary-title and #error-list) is missing');
  ok(first(doc, '#sent[tabindex="-1"]') && first(doc, '#sent-text') && first(doc, '#write-again'),
    'the thank-you panel (#sent with tabindex="-1", #sent-text and #write-again) is missing');
  ok(first(doc, '#announce[aria-live="polite"]'), 'no <p id="announce" aria-live="polite">: screen readers need it');
});

check('the form: id="contact", novalidate, and a Send button of type submit', () => {
  const doc = html();
  const form = first(doc, 'form#contact');
  if (!form) fail('no <form id="contact"> yet (TODO 1)');
  ok('novalidate' in form.attrs, `${at(form)}: add novalidate, so main.js shows the messages instead of the browser`);
  const button = first(form, 'button[type="submit"]');
  ok(button && text(button) !== '', 'the form needs a <button type="submit">Send message</button> (TODO 1)');
});

check('each field has a label joined to it by for and id, and a name for the form data', () => {
  const doc = html();
  for (const field of FIELD_LIST) {
    const control = first(doc, `#${field}`);
    if (!control) fail(`no control with id="${field}" yet (TODO 1)`);
    ok(control.tag === CONTROL_TAG[field], `${at(control)}: #${field} should be a <${CONTROL_TAG[field]}>`);
    ok(control.attrs.name === field, `${at(control)}: give #${field} name="${field}" as well; FormData reads it`);
    const label = find(doc, 'label').find((l) => l.attrs.for === field);
    ok(label && text(label) !== '', `no <label for="${field}"> with words in it (TODO 1)`);
  }
});

check('the name and email boxes have the right type and autocomplete', () => {
  const doc = html();
  const name = first(doc, 'input#name');
  const email = first(doc, 'input#email');
  if (!name || !email) fail('the name and email inputs are not in the page yet (TODO 1)');
  ok((name.attrs.type ?? 'text') === 'text', `${at(name)}: #name should be type="text"`);
  ok(name.attrs.autocomplete === 'name', `${at(name)}: add autocomplete="name", so the browser can fill it in`);
  ok(email.attrs.type === 'email', `${at(email)}: #email should be type="email": phones then show the @ key`);
  ok(email.attrs.autocomplete === 'email', `${at(email)}: add autocomplete="email"`);
});

check('every control is required', () => {
  const doc = html();
  for (const field of FIELD_LIST) {
    const control = first(doc, `#${field}`);
    if (!control) fail(`no control with id="${field}" yet (TODO 1)`);
    ok('required' in control.attrs, `${at(control)}: add required to #${field}; screen readers then say so`);
  }
});

check('aria-describedby joins each control to its error, and to its hint and counter', () => {
  const doc = html();
  for (const field of FIELD_LIST) {
    const control = first(doc, `#${field}`);
    if (!control) fail(`no control with id="${field}" yet (TODO 1)`);
    const ids = (control.attrs['aria-describedby'] || '').split(/\s+/).filter(Boolean);
    for (const id of DESCRIBED_BY[field]) {
      ok(ids.includes(id), `${at(control)}: aria-describedby of #${field} should include ${id}`);
      ok(first(doc, `#${id}`), `aria-describedby of #${field} names ${id}, but no element has id="${id}"`);
    }
    ok(first(doc, `p#${field}-error.error`), `no <p id="${field}-error" class="error"> for the message (TODO 1)`);
  }
});

check('the subject list starts with an empty choice, then repair, booking, shop and other', () => {
  const select = first(html(), 'select#subject');
  if (!select) fail('no <select id="subject"> yet (TODO 1)');
  expect(find(select, 'option').map((o) => o.attrs.value), ['', 'repair', 'booking', 'shop', 'other'],
    'the values of its options');
});

check('fields in the order name, email, subject, message, each in a div.field with its label', () => {
  const doc = html();
  const lines = [];
  for (const field of FIELD_LIST) {
    const control = first(doc, `#${field}`);
    if (!control) fail(`no control with id="${field}" yet (TODO 1)`);
    const box = control.parent;
    ok(box.tag === 'div' && (box.attrs.class || '').split(/\s+/).includes('field'),
      `${at(control)}: put #${field} in a <div class="field">, with its label`);
    ok(find(box, 'label').some((l) => l.attrs.for === field), `${at(box)}: the label of #${field} should be in the same div`);
    lines.push(control.line);
  }
  expect(lines.every((line, i) => i === 0 || line > lines[i - 1]), true, 'the four fields in the page order');
});

check('the keyboard order follows the page: no tabindex above 0, and a skip link to main', () => {
  const doc = html();
  for (const el of find(doc, '[tabindex]')) {
    ok(Number(el.attrs.tabindex) <= 0, `${at(el)}: tabindex="${el.attrs.tabindex}" changes the Tab order; use 0 or -1`);
  }
  ok(first(doc, 'a[href="#main"]') && first(doc, 'main#main'), 'the skip link (href="#main") or <main id="main"> is missing');
});

// ---------------------------------------------------------------- the rules (TODOs 2 to 4)
check('checkName: empty, too short, too long and fine, after taking off the spaces', async () => {
  const { checkName } = await load('./validate.js');
  expect(checkName(''), 'Enter your name', "checkName('')");
  expect(checkName('   '), 'Enter your name', "checkName('   ')");
  expect(checkName(' K '), 'Your name needs at least 2 characters', "checkName(' K ')");
  expect(checkName('Li'), '', "checkName('Li')");
  expect(checkName('  Kavya Nair  '), '', "checkName('  Kavya Nair  ')");
  expect(checkName('a'.repeat(80)), '', 'a name of 80 characters');
  expect(checkName('a'.repeat(81)), 'Your name can have at most 80 characters', 'a name of 81 characters');
});

check('checkEmail: empty, and the shape name@example.com', async () => {
  const { checkEmail } = await load('./validate.js');
  const shape = 'Enter an email address like name@example.com';
  expect(checkEmail(''), 'Enter your email address', "checkEmail('')");
  expect(checkEmail('  '), 'Enter your email address', "checkEmail('  ')");
  for (const bad of ['kavya@', 'kavya@example', 'kavya example.com', 'kavya@@example.com', 'kavya@example..com',
    '@example.com', 'kavya@.example.com']) {
    expect(checkEmail(bad), shape, `checkEmail('${bad}')`);
  }
  for (const good of ['kavya@example.com', 'kavya.nair@example.com', ' kavya@mail.example.co.in ']) {
    expect(checkEmail(good), '', `checkEmail('${good}')`);
  }
});

check('checkSubject accepts the four subjects and nothing else', async () => {
  const { checkSubject } = await load('./validate.js');
  for (const subject of ['repair', 'booking', 'shop', 'other']) expect(checkSubject(subject), '', `checkSubject('${subject}')`);
  for (const bad of ['', 'Repair', 'refund', undefined]) {
    expect(checkSubject(bad), 'Choose what your message is about', `checkSubject(${bad === undefined ? 'undefined' : `'${bad}'`})`);
  }
});

check('checkMessage counts after the trim: empty, too short, too long and fine', async () => {
  const { checkMessage } = await load('./validate.js');
  expect(checkMessage(''), 'Write your message', "checkMessage('')");
  expect(checkMessage('Too short'), 'Write at least 20 characters (you have 9)', "checkMessage('Too short')");
  expect(checkMessage(`${' '.repeat(30)}x`), 'Write at least 20 characters (you have 1)', 'thirty spaces and an x');
  expect(checkMessage('a'.repeat(20)), '', '20 characters');
  expect(checkMessage(`  ${'a'.repeat(1000)}  `), '', '1000 characters with spaces at both ends');
  expect(checkMessage('a'.repeat(1001)), 'Make it 1000 characters or fewer (you have 1001)', '1001 characters');
});

check('checkForm gives a message for each field with a problem, in the order of the fields', async () => {
  const { checkForm } = await load('./validate.js');
  const good = { name: 'Kavya Nair', email: 'kavya@example.com', subject: 'repair', message: 'The back brake squeaks when I stop.' };
  expect(checkForm(good), {}, 'a form with no problem');
  const two = checkForm({ ...good, name: ' ', subject: '' });
  expect(two, { name: 'Enter your name', subject: 'Choose what your message is about' }, 'no name and no subject');
  const all = checkForm({ message: 'Hi', subject: 'x', email: 'kavya@', name: '' });
  expect(Object.keys(all), ['name', 'email', 'subject', 'message'], 'the order of the problems, given the fields back to front');
});

check('summaryText: no problem, one problem, and more', async () => {
  const { summaryText } = await load('./validate.js');
  expect(summaryText({}), '', 'summaryText({})');
  expect(summaryText({ name: 'Enter your name' }), 'There is 1 problem with the form', 'one problem');
  expect(summaryText({ name: 'a', email: 'b', message: 'c' }), 'There are 3 problems with the form', 'three problems');
});

check('charactersLeft: left, one left, none left, and too many', async () => {
  const { charactersLeft } = await load('./validate.js');
  expect(charactersLeft('', 1000), '1000 characters left', "charactersLeft('', 1000)");
  expect(charactersLeft('a'.repeat(999), 1000), '1 character left', '999 of 1000');
  expect(charactersLeft('a'.repeat(1000), 1000), '0 characters left', '1000 of 1000');
  expect(charactersLeft('a'.repeat(1001), 1000), '1 character too many', '1001 of 1000');
  expect(charactersLeft('a'.repeat(1012), 1000), '12 characters too many', '1012 of 1000');
  expect(charactersLeft('  hello  ', 10), '5 characters left', "charactersLeft('  hello  ', 10)");
});

// ---------------------------------------------------------------- the page script (TODOs 5 to 7)
check('main.js never puts text in with innerHTML, outerHTML or insertAdjacentHTML', () => {
  fileText('main.js').split('\n').forEach((line, i) => {
    if (/^\s*[/][/]/.test(line)) return;
    if (/[.](innerHTML|outerHTML)\s*[+]?=(?!=)/.test(line) && !/innerHTML\s*=\s*(''|"")\s*;?\s*$/.test(line)) {
      fail(`main.js line ${i + 1}: use textContent; innerHTML would run any HTML in the text`);
    }
    if (/insertAdjacentHTML|document[.]write/.test(line)) fail(`main.js line ${i + 1}: build elements with createElement instead`);
  });
});

check('markField puts the message in its paragraph and sets or removes aria-invalid', () => {
  const code = body('markField');
  ok(!/TODO 5/.test(code), 'markField() is not written yet (TODO 5)');
  ok(/-error/.test(code) && /textContent/.test(code), "markField() should put the message in `#${field}-error` with textContent (TODO 5)");
  ok(/aria-invalid/.test(code), 'markField() should set aria-invalid="true" on the control when there is a message (TODO 5)');
  ok(/removeAttribute\(\s*['"]aria-invalid/.test(code) || /['"]false['"]/.test(code),
    "markField() should remove aria-invalid when the message is '' (TODO 5)");
});

check('each field is checked when the visitor leaves it, and again as they type once it is wrong', () => {
  const code = body('setupLiveChecks');
  ok(/['"](blur|focusout)['"]/.test(code), "setupLiveChecks() should listen for 'blur' on each control (TODO 6)");
  ok(/['"]input['"]/.test(code), "setupLiveChecks() should listen for 'input' on each control (TODO 6)");
  ok(/CHECKS\s*\[/.test(code), 'check a field with CHECKS[field](control.value) (TODO 6)');
  ok(/markField\s*\(/.test(code), 'show each result with markField() (TODO 6)');
  ok(/announce\s*\(/.test(code), 'announce() a new message, so a screen reader reads it out (TODO 6)');
  ok(/updateCount/.test(code), "call updateCount on the message box's input event (TODO 6)");
});

check('the counter uses charactersLeft and MESSAGE_MAX, and marks a message that is too long', () => {
  const code = body('updateCount');
  ok(!/TODO 6/.test(code), 'updateCount() is not written yet (TODO 6)');
  ok(/charactersLeft\s*\(/.test(code) && /MESSAGE_MAX/.test(code), 'the counter should show charactersLeft(value, MESSAGE_MAX) (TODO 6)');
  ok(/over/.test(code), 'set data-over on the counter, so too much text shows in red (TODO 6)');
});

check('Send with problems: preventDefault, checkForm, markField, then the summary gets the focus', () => {
  const code = body('setupSubmit');
  ok(/preventDefault\s*\(/.test(code), 'the submit listener should call event.preventDefault() first (TODO 7)');
  ok(/checkForm\s*\(/.test(code), 'Send should check the whole form with checkForm(readValues()) (TODO 7)');
  ok(/markField\s*\(/.test(code), 'Send should show the result of every field with markField() (TODO 7)');
  ok(/summaryText\s*\(/.test(code) && /error-summary/.test(code), 'Send should fill #error-summary-title with summaryText(errors) (TODO 7)');
  ok(/[.]focus\s*\(/.test(code), 'give the summary the focus with .focus(), so a screen reader reads it (TODO 7)');
});

check('the summary lists each problem as a link to its field, built with createElement', () => {
  const code = body('setupSubmit');
  ok(/createElement\(\s*['"]a['"]\s*\)/.test(code) && /createElement\(\s*['"]li['"]\s*\)/.test(code),
    "make each problem an li with an a in it, with document.createElement('li') and ('a') (TODO 7)");
  ok(/[.]href\s*=|setAttribute\(\s*['"]href/.test(code), "give each link the href `#${field}` (TODO 7)");
  ok(/error-list/.test(code), 'put the links in #error-list (TODO 7)');
});

check('Send with no problem: the thank-you panel shows and gets the focus, and the form is emptied', () => {
  const code = body('setupSubmit');
  ok(/sent-text/.test(code) && /['"#]sent['"]/.test(code), 'with no problem, fill #sent-text and show #sent (TODO 7)');
  ok(/reset\s*\(/.test(code), 'empty the form with form.reset() after a send (TODO 7)');
  ok((code.match(/[.]focus\s*\(/g) || []).length >= 2, 'give #sent the focus as well, so a screen reader reads the thanks (TODO 7)');
});

parentPort.postMessage({ type: 'total', n: CHECKS.length });
for (let i = workerData.from; i < CHECKS.length; i += 1) {
  const { name, fn } = CHECKS[i];
  parentPort.postMessage({ type: 'start', i, name });
  let detail = null;
  try {
    await fn();
  } catch (err) {
    detail = describe(err);
  }
  parentPort.postMessage({ type: 'result', i, name, ok: detail === null, detail });
}
parentPort.postMessage({ type: 'done' });
