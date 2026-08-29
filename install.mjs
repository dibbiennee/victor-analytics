#!/usr/bin/env node
/**
 * Victor Analytics (nucleo) — installer automatico dello snippet di tracking.
 *
 * Rileva il tipo di progetto (HTML statico o Next.js) e inietta lo snippet
 * nei file giusti. Idempotente: se lo snippet c'è già, salta. Non deploya:
 * controlla col `git diff` e poi committi/deployi tu.
 *
 * USO (generico — nessun argomento richiesto):
 *   node install.mjs [cartella-progetto] [opzioni]
 *
 * Il data-site viene ricavato AUTOMATICAMENTE dal nome del progetto
 * (package.json "name", oppure nome cartella). Override con --site NOME.
 *
 * ESEMPI:
 *   # dentro la cartella del progetto (site automatico):
 *   node /percorso/nucleo/install.mjs
 *   # indicando la cartella:
 *   node /percorso/nucleo/install.mjs "/Users/tu/Desktop/patenteveloce"
 *   # forzando il data-site:
 *   node install.mjs . --site esamefacile
 *   # segnando una pagina come "conversione" (HTML statico):
 *   node install.mjs . --conversion grazie.html
 *   # anteprima senza scrivere:
 *   node install.mjs . --dry-run
 *
 * OPZIONI:
 *   --site <nome>         forza il data-site (default: dal nome progetto)
 *   --conversion <file>   (HTML) aggiunge data-conversion="1" su quella pagina
 *   --files a.html,b.html (HTML) inietta solo in questi file
 *   --all                 (HTML) inietta in TUTTI gli .html (anche preview/template)
 *   --dry-run             non scrive, mostra solo cosa farebbe
 */

import fs from "node:fs";
import path from "node:path";

const ENDPOINT = "https://victoranalytics-live.vercel.app";
// Riconosce lo snippet già presente con uno qualsiasi dei domini noti (per l'idempotenza)
const SNIPPET_HOSTS = ["victoranalytics-live.vercel.app/t.js", "victoranalytics.vercel.app/t.js", "nucleo-wine.vercel.app/t.js"];
function hasSnippet(s) { return SNIPPET_HOSTS.some((h) => s.includes(h)); }
const IGNORE_DIRS = new Set([
  "node_modules", ".git", ".next", ".vercel", "dist", "build", "out", ".cache", ".turbo",
]);
// File HTML che di solito NON sono pagine pubblicate (saltati di default, usa --all per includerli)
const SKIP_HTML = /(^|\/)(preview|mockup|ui-kit|template|test|example|esempio|demo)[^/]*\.html$/i;

// ---------- args ----------
const argv = process.argv.slice(2);
if (!argv.length || argv[0] === "-h" || argv[0] === "--help") {
  printHelp();
  process.exit(argv.length ? 0 : 1);
}
const opts = { dir: ".", site: null, conversion: [], files: null, all: false, dryRun: false };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === "--all") opts.all = true;
  else if (a === "--dry-run") opts.dryRun = true;
  else if (a === "--site") opts.site = req(argv[++i], "--site");
  else if (a === "--conversion") opts.conversion.push(req(argv[++i], "--conversion"));
  else if (a === "--files") opts.files = req(argv[++i], "--files").split(",").map((s) => s.trim()).filter(Boolean);
  else if (!a.startsWith("--")) opts.dir = a;
  else fail(`opzione sconosciuta: ${a}`);
}

const root = path.resolve(opts.dir);
if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) fail(`cartella inesistente: ${root}`);

// data-site: dato con --site, oppure ricavato dal nome del progetto
const siteAuto = opts.site == null;
const site = (opts.site ?? deriveSite(root)).toLowerCase();
if (!/^[a-z0-9_-]{1,64}$/.test(site)) {
  fail(`data-site ricavato non valido: "${site}". Passalo a mano con  --site NOME`);
}

console.log(`\n📡 Victor Analytics installer`);
console.log(`   site:    ${site}${siteAuto ? "   (auto dal nome progetto — override con --site)" : "   (--site)"}`);
console.log(`   target:  ${root}`);
if (opts.dryRun) console.log(`   mode:    DRY-RUN (nessuna scrittura)\n`);
else console.log("");

const kind = detectKind(root);
console.log(`🔎 Tipo progetto rilevato: ${kind}\n`);

let changed = [];
if (kind === "next") changed = integrateNext(root);
else if (kind === "static") changed = integrateStatic(root);
else {
  fail(
    "Impossibile rilevare il tipo di progetto (né Next.js né file .html in alto).\n" +
    "   Integra a mano con la riga:\n" +
    `   <script src="${ENDPOINT}/t.js" data-site="${site}" defer></script>`
  );
}

// ---------- report ----------
console.log("");
if (!changed.length) {
  console.log("ℹ️  Nessuna modifica: lo snippet risulta già presente (o nessun file idoneo).");
} else {
  console.log(`✅ ${opts.dryRun ? "Da modificare" : "Modificati"} ${changed.length} file:`);
  for (const c of changed) console.log(`   • ${path.relative(root, c.file)}  — ${c.note}`);
  console.log("");
  console.log("👉 Prossimi passi:");
  console.log(`   1. git -C "${root}" diff        # controlla le modifiche`);
  console.log(`   2. git -C "${root}" add -A && git -C "${root}" commit -m "Integra Victor Analytics"`);
  console.log(`   3. deploy del progetto (es. vercel --prod)`);
}
if (kind === "next") {
  console.log("");
  console.log("⚠️  CONVERSIONE (Next.js): la pagina di 'grazie/successo' varia per progetto,");
  console.log("   quindi NON è stata toccata. Aggiungi a mano sulla pagina di acquisto riuscito,");
  console.log("   dentro un useEffect:");
  console.log(convNextSnippet(site));
}
console.log("");

// =================== funzioni ===================

function deriveSite(dir) {
  let base = "";
  const pkgPath = path.join(dir, "package.json");
  if (fs.existsSync(pkgPath)) {
    try { base = String(JSON.parse(fs.readFileSync(pkgPath, "utf8")).name || "").replace(/^@[^/]+\//, ""); } catch { /* ignore */ }
  }
  if (!base) base = path.basename(dir);
  return base
    .toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, "-")                          // non-alfanumerico -> trattino
    .replace(/^-+|-+$/g, "")                              // togli trattini ai bordi
    .replace(/-(site|app|web|www|landing|frontend)$/, ""); // togli suffissi comuni (es. -site, -app)
}

function detectKind(dir) {
  const pkgPath = path.join(dir, "package.json");
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
      if (deps.next) return "next";
    } catch { /* ignore */ }
  }
  // statico: c'è almeno un .html (cerco fino a 2 livelli)
  if (findHtml(dir, 2).length) return "static";
  return "unknown";
}

function integrateStatic(dir) {
  const tag = (conv) =>
    `    <script src="${ENDPOINT}/t.js" data-site="${site}"${conv ? ' data-conversion="1"' : ""} defer></script>`;

  let targets;
  if (opts.files) {
    targets = opts.files.map((f) => path.resolve(dir, f)).filter((f) => {
      if (!fs.existsSync(f)) { console.log(`   ⚠️  file non trovato, salto: ${f}`); return false; }
      return true;
    });
  } else {
    targets = findHtml(dir, 6);
    if (!opts.all) {
      const before = targets.length;
      targets = targets.filter((f) => !SKIP_HTML.test(f.replace(/\\/g, "/")));
      const skipped = before - targets.length;
      if (skipped) console.log(`   (saltati ${skipped} file preview/template — usa --all per includerli)`);
    }
  }

  const convAbs = new Set(opts.conversion.map((c) => path.resolve(dir, c)));
  const changed = [];

  for (const file of targets) {
    let html;
    try { html = fs.readFileSync(file, "utf8"); } catch { continue; }
    if (hasSnippet(html)) continue; // idempotente
    const closeHead = html.search(/<\/head>/i);
    if (closeHead === -1) { console.log(`   ⚠️  niente </head>, salto: ${path.relative(dir, file)}`); continue; }
    const conv = convAbs.has(file);
    const line = tag(conv) + "\n";
    const out = html.slice(0, closeHead) + line + html.slice(closeHead);
    if (!opts.dryRun) fs.writeFileSync(file, out);
    changed.push({ file, note: conv ? "snippet + conversione" : "snippet" });
  }
  return changed;
}

function integrateNext(dir) {
  // Idempotenza a livello di progetto: se lo snippet è già in QUALSIASI file
  // (es. in un layout di route-group come app/(main)/layout.tsx) non duplicare.
  if (snippetPresentAnywhere(dir)) {
    console.log("   (snippet già presente in un file dell'app — niente da fare)");
    return [];
  }
  const layout = findRootLayout(dir);
  if (!layout) {
    fail(
      "Next.js rilevato ma nessun layout root trovato (app/layout.tsx).\n" +
      "   Aggiungi a mano nel layout principale:\n" +
      `   import Script from "next/script";\n` +
      `   <Script src="${ENDPOINT}/t.js" data-site="${site}" strategy="afterInteractive" />`
    );
  }
  let src = fs.readFileSync(layout, "utf8");
  if (hasSnippet(src)) return [];

  // 1) import Script
  if (!/from\s+["']next\/script["']/.test(src)) {
    const m = src.match(/^[ \t]*import[^\n]*\n/m);
    const imp = `import Script from "next/script";\n`;
    src = m ? src.slice(0, m.index + m[0].length) + imp + src.slice(m.index + m[0].length) : imp + src;
  }

  // 2) <Script .../> subito dopo <body...>
  const tag = `        <Script src="${ENDPOINT}/t.js" data-site="${site}" strategy="afterInteractive" />\n`;
  const bodyOpen = src.match(/<body[^>]*>/);
  if (!bodyOpen) {
    fail(
      `Trovato ${path.relative(dir, layout)} ma senza <body>. Aggiungi a mano:\n` +
      `   <Script src="${ENDPOINT}/t.js" data-site="${site}" strategy="afterInteractive" />`
    );
  }
  const at = bodyOpen.index + bodyOpen[0].length;
  src = src.slice(0, at) + "\n" + tag + src.slice(at);

  if (!opts.dryRun) fs.writeFileSync(layout, src);
  return [{ file: layout, note: "import Script + <Script> nel <body>" }];
}

function findRootLayout(dir) {
  const candidates = [];
  walk(dir, 5, (f) => {
    const rel = path.relative(dir, f).replace(/\\/g, "/");
    if (/(^|\/)app\/.*layout\.(tsx|jsx|ts|js)$/.test(rel) || /(^|\/)app\/layout\.(tsx|jsx|ts|js)$/.test(rel)) {
      candidates.push(f);
    }
  });
  if (!candidates.length) return null;
  // root layout = quello col path più corto (meno segmenti)
  candidates.sort((a, b) => a.split(path.sep).length - b.split(path.sep).length || a.length - b.length);
  return candidates[0];
}

function snippetPresentAnywhere(dir) {
  let found = false;
  walk(dir, 6, (f) => {
    if (found) return;
    if (/\.(tsx|jsx|ts|js|mjs|cjs|html|astro|vue|svelte)$/i.test(f)) {
      try { if (hasSnippet(fs.readFileSync(f, "utf8"))) found = true; } catch { /* ignore */ }
    }
  });
  return found;
}

function findHtml(dir, maxDepth) {
  const out = [];
  walk(dir, maxDepth, (f) => { if (f.toLowerCase().endsWith(".html")) out.push(f); });
  return out;
}

function walk(dir, maxDepth, onFile, depth = 0) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (e.name.startsWith(".") && e.isDirectory() && !IGNORE_DIRS.has(e.name)) { /* allow .well-known etc but skip dotdirs */ }
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (IGNORE_DIRS.has(e.name) || e.name.startsWith(".")) continue;
      if (depth < maxDepth) walk(full, maxDepth, onFile, depth + 1);
    } else if (e.isFile()) {
      onFile(full);
    }
  }
}

function convNextSnippet(site) {
  return [
    "",
    "   useEffect(() => {",
    `     const body = JSON.stringify({ site: "${site}", event: "conversion", page: location.pathname });`,
    "     try {",
    "       if (navigator.sendBeacon)",
    `         navigator.sendBeacon("${ENDPOINT}/api/track", new Blob([body], { type: "text/plain" }));`,
    "       else",
    `         fetch("${ENDPOINT}/api/track", { method: "POST", headers: { "Content-Type": "text/plain" }, body, keepalive: true }).catch(() => {});`,
    "     } catch {}",
    "   }, []);",
  ].join("\n");
}

function printHelp() {
  console.log(fs.readFileSync(new URL(import.meta.url)).toString().split("\n").slice(1, 42).join("\n").replace(/^\/\*\*?|\*\/$/g, "").replace(/^ \* ?/gm, ""));
}
function req(v, name) { if (v == null) fail(`manca il valore per ${name}`); return v; }
function fail(msg) { console.error(`\n❌ ${msg}\n`); process.exit(1); }
