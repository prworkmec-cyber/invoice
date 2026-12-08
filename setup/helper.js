// WORKMEC scanner helper. Lets the Invoice Scan web page use the scanner of this PC.
// Listens on this PC only (127.0.0.1) and answers only the WORKMEC page.
'use strict';
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { execFile, spawn } = require('child_process');
const PORT = 47811, SITE = process.env.HELPER_TEST_SITE || 'https://prworkmec-cyber.github.io';
const HOSTS = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];
const CSCRIPT = process.env.HELPER_TEST_CSCRIPT || path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cscript.exe');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'invoice-scan-'));
const pages = new Map();
let busy = false, count = 0;

const TEXT = {
  '80210001': 'The scanner reported a problem. Switch it off and on, then try again.',
  '80210002': 'Paper jam in the scanner.', '80210003': 'No paper in the feeder.', '80210004': 'Paper problem in the scanner.',
  '80210005': 'The scanner is offline. Check that it is on and connected.', '80210006': 'The scanner is busy. Try again in a moment.',
  '80210007': 'The scanner is warming up. Try again in a moment.', '8021000A': 'Lost contact with the scanner. Check the cable or Wi-Fi.',
  '8021000D': 'Another program is using the scanner.', '80210015': 'Scanner not found. Press Refresh and select it again.',
  '80210016': 'The scanner cover is open.', '80190199': 'The scanner refused the job. Check that the paper is in the feeder, or choose Glass.', NOFEEDER: 'This scanner has no paper feeder that can be used. Choose Glass.'
};
function wia(args) {
  return new Promise(done => execFile(CSCRIPT, ['//Nologo', '//E:JScript', path.join(__dirname, 'wia.js'), ...args], { timeout: 600000, windowsHide: true }, (err, stdout) => {
    const rows = String(stdout).split(/\r?\n/).map(l => l.split('|')).filter(r => r.length === 3).map(r => [r[0], decodeURIComponent(r[1]), decodeURIComponent(r[2])]);
    const bad = rows.find(r => r[0] === 'ERROR');
    let error = '';
    if (bad) error = TEXT[bad[1]] || `Scanner error ${bad[1]} ${bad[2]}`.trim();
    else if (!rows.some(r => r[0] === 'END') ) error = 'Windows could not run the scan. ' + String(stdout || (err && err.message) || '').trim().slice(0, 200);
    if (bad && bad[1] === 'NOFEEDER') error = TEXT.NOFEEDER;
    done({ rows, error });
  }));
}
function body(req) {
  return new Promise((ok, no) => { let s = ''; req.on('data', d => { s += d; if (s.length > 5000) { no(new Error('too long')); req.destroy(); } }); req.on('end', () => { try { ok(JSON.parse(s)); } catch (e) { no(e); } }); });
}
// The desktop icon runs "helper.js --open": start the helper if needed, then show the app.
const PAGE = 'https://prworkmec-cyber.github.io/invoice/';
function openApp() {
  if (!process.argv.includes('--open')) return;
  const e = process.env, tries = [];
  for (const b of ['Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe'])
    for (const d of [e.ProgramFiles, e['ProgramFiles(x86)'], e.LOCALAPPDATA]) if (d) tries.push(path.join(d, b));
  const exe = e.HELPER_TEST_BROWSER || tries.find(f => fs.existsSync(f));
  const p = exe ? spawn(exe, ['--app=' + PAGE], { detached: true, stdio: 'ignore' }) : spawn('explorer.exe', [PAGE], { detached: true, stdio: 'ignore' });
  p.on('error', () => console.log('Please open ' + PAGE + ' in Chrome.')); p.unref();
}
const log = t => console.log(new Date().toLocaleTimeString() + '  ' + t);

http.createServer(async (req, res) => {
  const send = (c, o) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.headers.origin !== SITE || !HOSTS.includes(req.headers.host)) { res.writeHead(403); res.end(); return; }
  res.setHeader('Access-Control-Allow-Origin', SITE); res.setHeader('Vary', 'Origin'); res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Private-Network': 'true' }); res.end(); return;
  }
  try {
    if (req.method === 'GET' && req.url === '/scanners') {
      const r = await wia(['list']);
      const scanners = r.rows.filter(x => x[0] === 'SCANNER').map(x => ({ id: x[1], name: x[2] }));
      log(r.error || `Scanners found: ${scanners.map(s => s.name).join(', ') || 'none'}`);
      return send(200, { scanners, error: r.error });
    }
    if (req.method === 'POST' && req.url === '/scan') {
      const o = await body(req);
      if (typeof o.id !== 'string' || !o.id || o.id.includes('"') || !['Auto', 'Feeder', 'Glass'].includes(o.source)) return send(400, { pages: [], error: 'Bad request' });
      if (busy) return send(200, { pages: [], error: 'A scan is already running.' });
      busy = true;
      try {
        log('Scanning...');
        const dir = fs.mkdtempSync(path.join(TMP, 's'));
        const r = await wia(['scan', o.id, o.source, dir]);
        const list = r.rows.filter(x => x[0] === 'PAGE').map(x => { const k = String(++count); pages.set(k, x[1]); return k; });
        log(`${list.length} page(s). ${r.error}`);
        return send(200, { pages: list, error: r.error });
      } finally { busy = false; }
    }
    const m = /^\/page\/(\d+)$/.exec(req.url);
    if (req.method === 'GET' && m && pages.has(m[1])) {
      const file = pages.get(m[1]), data = fs.readFileSync(file);
      pages.delete(m[1]); fs.rmSync(file, { force: true });          // handed over once, then deleted
      res.writeHead(200, { 'Content-Type': 'image/jpeg' }); res.end(data); return;
    }
    send(404, { error: 'Not found' });
  } catch (e) { log(e.message); send(500, { pages: [], error: 'Helper problem: ' + e.message }); }
}).on('error', e => {
  console.log(e.code === 'EADDRINUSE' ? 'The scanner helper is already running. You can close this window.' : e.message);
  if (e.code === 'EADDRINUSE') openApp();
  setTimeout(() => process.exit(e.code === 'EADDRINUSE' ? 0 : 1), 500);
}).listen(PORT, '127.0.0.1', () => { console.log('WORKMEC scanner helper is running. Keep this window open (you can minimise it).'); openApp(); });
process.on('exit', () => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) { } });
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => process.exit(0));
