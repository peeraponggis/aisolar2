/*
 * PeeXlorer — เซิร์ฟเวอร์ท้องถิ่น (Local Server)
 * รันเฉพาะในเครื่องนี้ (bind 127.0.0.1) เพื่อให้หน้าเว็บ PeeXlorer อ่าน/จัดการไฟล์จริงได้
 * ไม่เผยแพร่ ไม่เปิดออก LAN/อินเทอร์เน็ต — ปิดหน้าต่างนี้ = หยุดเซิร์ฟเวอร์
 * วิธีใช้: ดับเบิลคลิก PeeXlorer.bat (หรือ Desktop shortcut "PeeXlorer")
 * ตั้งค่าเพิ่ม (ไม่จำเป็น):  PEE_PORT=18765  PEE_NO_OPEN=1 (ไม่เปิดเบราว์เซอร์อัตโนมัติ)
 */
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');

const PORT0 = Number(process.env.PEE_PORT || 18765);
const HOST = '127.0.0.1';
const DIR = __dirname;
const HTML = path.join(DIR, 'PeeXlorer.html');
const ICO = path.join(DIR, 'PeeXlorer.ico');

// โฟลเดอร์สำคัญของระบบ — ห้ามลบ/ย้าย/เปลี่ยนชื่อ (ป้องกันพลาด)
const DENY_WRITE = [
  'c:\\windows', 'c:\\program files', 'c:\\program files (x86)', 'c:\\programdata',
  'c:\\system volume information', 'c:\\users\\default',
];
const SELF_FILES = [HTML, path.join(DIR, 'PeeXlorer-server.js'), path.join(DIR, 'PeeXlorer.bat')].map(p => p.toLowerCase());

const norm = p => path.resolve(String(p || '')).toLowerCase();
function recycleInfo(p) {
  const n = norm(p);
  const m = n.match(/^([a-z]:\\\$recycle\.bin)(?:\\(.*))?$/);
  if (!m) return null;
  const rest = m[2] || '';
  const parts = rest ? rest.split('\\') : [];
  return { root: m[1] + '\\', rest, parts, isRoot: parts.length === 0, isSid: parts.length === 1 };
}
function guardWrite(p) {
  const n = norm(p);
  for (const d of DENY_WRITE) if (n === d || n.startsWith(d + '\\')) throw new Error('ปฏิเสธ: เป็นโฟลเดอร์ระบบของ Windows (' + p + ')');
  if (SELF_FILES.includes(n)) throw new Error('ปฏิเสธ: เป็นไฟล์ตัวโปรแกรม PeeXlorer เอง');
  const rc = recycleInfo(n);
  if (rc) {
    if (rc.isRoot) throw new Error('ปฏิเสธ: โฟลเดอร์ถังรีไซเคิลลบ/ย้ายตรง ๆ ไม่ได้ — เปิดถังรีไซเคิลแล้วจัดการรายการข้างในแทน (ลบถาวร/กู้คืน)');
    if (rc.isSid) throw new Error('ปฏิเสธ: โฟลเดอร์ระบบย่อย (SID) ของถังรีไซเคิลแตะตรง ๆ ไม่ได้ — เปิดถังรีไซเคิลแล้วจัดการรายการข้างในแทน');
    throw new Error('ปฏิเสธ: รายการนี้อยู่ในถังรีไซเคิลแล้ว — ใช้ Restore (กู้คืน) หรือลบถาวรแทน');
  }
}
function guardPermanentInRecycle(p) {
  const rc = recycleInfo(p);
  if (!rc || rc.isRoot || rc.isSid) throw new Error('ลบถาวรได้เฉพาะรายการที่อยู่ข้างในถังรีไซเคิลเท่านั้น');
}
function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(new Error('JSON ไม่ถูกต้อง')); } });
    req.on('error', reject);
  });
}
async function exists(p) { try { await fsp.access(p); return true; } catch { return false; } }
function uniqueDest(dir, name) {
  const ext = path.extname(name);
  const base = ext ? name.slice(0, -ext.length) : name;
  let cand = path.join(dir, name);
  for (let i = 1; fs.existsSync(cand); i++) cand = path.join(dir, `${base} (สำเนา ${i})${ext}`);
  return cand;
}
async function copyEntry(src, dst) {
  const st = await fsp.stat(src);
  if (st.isDirectory()) {
    await fsp.cp(src, dst, { recursive: true, force: false });
  } else {
    await fsp.copyFile(src, dst);
    try { await fsp.utimes(dst, st.atime, st.mtime); } catch {}
  }
}
async function moveEntry(src, dst) {
  try { await fsp.rename(src, dst); }
  catch (e) {
    if (e.code !== 'EXDEV') throw e;
    await copyEntry(src, dst);
    await fsp.rm(src, { recursive: true, force: true });
  }
}
function recycle(p) {
  // ส่งลงถังรีไซเคิลของ Windows ผ่าน Microsoft.VisualBasic (ไม่ลบถาวร)
  const script = `
    Add-Type -AssemblyName Microsoft.VisualBasic
    $p = $env:PEE_TARGET
    if (Test-Path -LiteralPath $p -PathType Container) {
      [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($p, 'OnlyErrorDialogs', 'SendToRecycleBin')
    } else {
      [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p, 'OnlyErrorDialogs', 'SendToRecycleBin')
    }`;
  return new Promise((resolve, reject) => {
    const ch = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
      { env: { ...process.env, PEE_TARGET: p }, windowsHide: true });
    let err = '';
    ch.stderr.on('data', d => err += d);
    ch.on('error', reject);
    ch.on('close', code => code === 0 ? resolve() : reject(new Error('ส่งลงถังรีไซเคิลไม่สำเร็จ: ' + err.slice(0, 300))));
  });
}
function runPs(envObj, script) {
  return new Promise((resolve, reject) => {
    const ch = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
      { env: { ...process.env, ...envObj }, windowsHide: true });
    let err = '';
    ch.stderr.on('data', d => err += d);
    ch.on('error', reject);
    ch.on('close', code => code === 0 ? resolve() : reject(new Error('PowerShell ขัดข้อง (exit ' + code + '): ' + err.slice(0, 300))));
  });
}
function spawnDetached(exe, args, opts) {
  const ch = spawn(exe, args, { detached: true, stdio: 'ignore', ...opts });
  ch.unref();
  return ch;
}
function openWithDefault(p) {
  const ch = spawn('cmd.exe', ['/c', 'start', '', p], { detached: true, stdio: 'ignore' });
  ch.unref();
}
/* เปิดหน้าต่างแบบ "โปรแกรมเดี่ยว" ผ่านโหมด App ของ Edge/Chrome (--app=)
   = ไม่มีแถบที่อยู่/แถบแท็บ/บุ๊กมาร์กของเบราว์เซอร์ เบื้องหลังยังเป็นเอนจินเบราว์เซอร์
   ถ้าไม่พบ Edge/Chrome จึงถอยไปเปิดแท็บเบราว์เซอร์ปกติ */
function findWinrar() {
  const cands = [
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'WinRAR', 'WinRAR.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'WinRAR', 'WinRAR.exe'),
  ];
  return cands.find(c => fs.existsSync(c)) || null;
}
function findBrowser() {
  const base = process.env.LOCALAPPDATA || os.tmpdir();
  const candidates = [
    { exe: path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'), profile: 'edge-profile' },
    { exe: path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'), profile: 'edge-profile' },
    { exe: path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'), profile: 'chrome-profile' },
    { exe: path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'), profile: 'chrome-profile' },
  ];
  for (const c of candidates) if (fs.existsSync(c.exe)) return { ...c, profileDir: path.join(base, 'PeeXlorer', c.profile) };
  return null;
}
function openAppWindow(url, openPathOverride, side) {
  const openPath = openPathOverride || process.env.PEE_OPEN_PATH || '';
  const appUrl = url + '?app=1' + (openPath ? '&path=' + encodeURIComponent(openPath) : '') + (side ? '&side=' + encodeURIComponent(side) : '');
  const c = findBrowser();
  if (c) {
    try { fs.mkdirSync(c.profileDir, { recursive: true }); } catch {}
    const ch = spawn(c.exe, [`--app=${appUrl}`, '--start-maximized', `--user-data-dir=${c.profileDir}`], { detached: true, stdio: 'ignore' });
    ch.unref();
    console.log('Opened as app window with: ' + c.exe);
    return;
  }
  const ch = spawn('cmd.exe', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' });
  ch.unref();
  console.log('Edge/Chrome not found - opened in normal browser tab instead.');
}

const crypto = require('node:crypto');
const IMG_EXT = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'avif', 'tif', 'tiff', 'heic', 'ico']);
const VID_EXT = new Set(['mp4', 'mkv', 'mov', 'avi', 'webm', 'm4v', 'wmv', 'flv', 'mpg', 'mpeg', '3gp']);
const THUMB_DIR = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'PeeXlorer', 'thumbs');
async function hasSubdir(dir) {
  try {
    const dh = await fsp.opendir(dir);
    for await (const e of dh) {
      if (e.isDirectory()) return true; // break ออกจาก iterator = ปิด handle ให้เองอย่างปลอดภัย
    }
  } catch { return false; }
  return false;
}
async function listSubdirs(dirPath) {
  const dir = path.resolve(dirPath);
  const st = await fsp.stat(dir).catch(() => null);
  if (!st || !st.isDirectory()) throw new Error('ไม่พบโฟลเดอร์: ' + dir);
  const names = await fsp.readdir(dir);
  const out = [];
  for (const name of names) {
    const full = path.join(dir, name);
    let s = null;
    try { s = await fsp.stat(full); } catch { continue; }
    const isDir = s.isDirectory();
    let hasKids = false;
    if (isDir) { try { const dh = await fsp.opendir(full); for await (const _e of dh) { hasKids = true; break; } } catch {} }
    out.push({ name, path: full, dir: isDir, hasKids });
  }
  out.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name, 'th') : a.dir ? -1 : 1));
  return { path: dir, items: out };
}
function thumbPathFor(file, st) {
  const key = crypto.createHash('sha1').update(norm(file) + '|' + st.size + '|' + Math.round(st.mtimeMs)).digest('hex');
  return path.join(THUMB_DIR, key + '.jpg');
}
function runFfmpegThumb(file, isVideo, outTmp) {
  return new Promise((resolve, reject) => {
    const vf = 'scale=320:320:force_original_aspect_ratio=decrease';
    const args = isVideo
      ? ['-ss', '1', '-i', file, '-frames:v', '1', '-vf', vf, '-y', outTmp]
      : ['-i', file, '-frames:v', '1', '-vf', vf, '-y', outTmp];
    const ch = spawn(process.env.FFMPEG_PATH || 'ffmpeg', args, { windowsHide: true });
    let err = '';
    const timer = setTimeout(() => { ch.kill('SIGKILL'); reject(new Error('ทำรูปย่อหมดเวลา')); }, 20000);
    ch.stderr.on('data', d => { err += d; if (err.length > 2000) err = err.slice(-2000); });
    ch.on('error', e => { clearTimeout(timer); reject(e); });
    ch.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve(); else reject(new Error('ffmpeg ทำรูปย่อไม่สำเร็จ (exit ' + code + ')'));
    });
  });
}
async function getThumb(file) {
  const ext = path.extname(file).replace(/^\./, '').toLowerCase();
  const isImg = IMG_EXT.has(ext), isVid = VID_EXT.has(ext);
  if (!isImg && !isVid) { const e = new Error('ไฟล์นี้ไม่มีรูปย่อ'); e.status = 415; throw e; }
  const st = await fsp.stat(file).catch(() => null);
  if (!st || !st.isFile()) { const e = new Error('ไม่พบไฟล์: ' + file); e.status = 404; throw e; }
  await fsp.mkdir(THUMB_DIR, { recursive: true });
  const final = thumbPathFor(file, st);
  if (await exists(final)) return final;
  const tmp = final.replace(/\.jpg$/, '.tmp-' + process.pid + '.jpg');
  try {
    await runFfmpegThumb(file, isVid, tmp);
    await fsp.rename(tmp, final);
  } catch (e) {
    await fsp.rm(tmp, { force: true }).catch(() => {});
    if (!isVid) throw e;
    // วิดีโอสั้น/ไม่มีเฟรมที่วินาที 1: ลองเฟรมแรกแทน
    const tmp2 = final.replace(/\.jpg$/, '.tmp2-' + process.pid + '.jpg');
    try {
      await new Promise((resolve, reject) => {
        const ch = spawn(process.env.FFMPEG_PATH || 'ffmpeg', ['-i', file, '-frames:v', '1', '-vf', 'scale=320:320:force_original_aspect_ratio=decrease', '-y', tmp2], { windowsHide: true });
        const t = setTimeout(() => { ch.kill('SIGKILL'); reject(new Error('timeout')); }, 20000);
        ch.on('error', e2 => { clearTimeout(t); reject(e2); });
        ch.on('close', c => { clearTimeout(t); c === 0 ? resolve() : reject(new Error('ffmpeg exit ' + c)); });
      });
      await fsp.rename(tmp2, final);
    } catch (e2) {
      await fsp.rm(tmp2, { force: true }).catch(() => {});
      throw e;
    }
  }
  return final;
}
/* อ่านถังรีไซเคิลแบบ Explorer: อ่านไฟล์ $I (ชื่อเดิม/วันที่ลบ/ขนาด) คู่กับ $R (ข้อมูลจริง) ทุก SID */
async function listRecycle(rootPath) {
  const root = path.resolve(rootPath);
  if (path.basename(root).toLowerCase() !== '$recycle.bin') throw new Error('ไม่ใช่โฟลเดอร์ถังรีไซเคิล: ' + root);
  const items = [];
  let sidDirs = [];
  try { sidDirs = (await fsp.readdir(root, { withFileTypes: true })).filter(e => e.isDirectory()); } catch {}
  for (const sid of sidDirs) {
    const sidPath = path.join(root, sid.name);
    let names;
    try { names = await fsp.readdir(sidPath); } catch { continue; }
    for (const name of names) {
      if (!name.startsWith('$I')) continue;
      const infoPath = path.join(sidPath, name);
      let buf;
      try { buf = await fsp.readFile(infoPath); } catch { continue; }
      if (buf.length < 28) continue;
      let orig = '';
      let size = null, delMs = null;
      try {
        const ver = Number(buf.readBigUInt64LE(0));
        size = Number(buf.readBigUInt64LE(8));
        const ft = buf.readBigUInt64LE(16);
        delMs = ft > 0n ? Number(ft / 10000n - 11644473600n) : null;
        if (ver >= 2) {
          const plen = buf.readUInt32LE(24);
          orig = buf.toString('utf16le', 28, 28 + plen * 2);
        } else {
          orig = buf.toString('utf16le', 24).split('\0')[0];
        }
      } catch { continue; }
      orig = (orig || '').replace(/\0.*$/, '');
      if (!orig) continue;
      const rPath = path.join(sidPath, '$R' + name.slice(2));
      let rst = null;
      try { rst = await fsp.stat(rPath); } catch {}
      const isDir = rst ? rst.isDirectory() : false;
      items.push({
        name: path.basename(orig),
        ext: isDir ? '' : path.extname(orig).replace(/^\./, '').toLowerCase(),
        dir: isDir,
        size: rst && !rst.isDirectory() ? rst.size : (isDir ? null : size),
        mtime: delMs, delTime: delMs,
        path: rPath, infoPath, origPath: orig, pairExists: !!rst,
      });
    }
  }
  items.sort((a, b) => (b.delTime || 0) - (a.delTime || 0));
  let free = null, total = null;
  try {
    const sf = await fsp.statfs(path.parse(root).root);
    free = Number(sf.bavail) * Number(sf.bsize);
    total = Number(sf.blocks) * Number(sf.bsize);
  } catch {}
  return { path: root, items, free, total };
}
/* ค้นหาไฟล์ตามชื่อ (Find) — จำกัดผลลัพธ์ 200 รายการและจำนวนโฟลเดอร์ที่เดินผ่าน กันเครื่องค้าง */
async function findFiles(rootPath, q, recursive) {
  const root = path.resolve(rootPath);
  const needle = String(q || '').toLowerCase();
  const out = [];
  let visited = 0;
  const SKIP = new Set(['$recycle.bin', 'system volume information', 'node_modules', '.git']);
  async function walk(dir, depth) {
    if (out.length >= 200 || visited > 20000) return;
    let entries;
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (out.length >= 200 || visited > 20000) return;
      visited++;
      const full = path.join(dir, e.name);
      if (e.name.toLowerCase().includes(needle)) {
        let st = null;
        try { st = await fsp.stat(full); } catch {}
        const isDir = st ? st.isDirectory() : e.isDirectory();
        out.push({
          name: e.name, ext: isDir ? '' : path.extname(e.name).replace(/^\./, '').toLowerCase(),
          dir: isDir, size: st && !st.isDirectory() ? st.size : null,
          mtime: st ? st.mtimeMs : null, path: full,
        });
      }
      if (recursive && e.isDirectory() && depth < 12 && !SKIP.has(e.name.toLowerCase())) {
        await walk(full, depth + 1);
      }
    }
  }
  await walk(root, 0);
  out.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name, 'th') : a.dir ? -1 : 1));
  return { items: out, truncated: out.length >= 200 };
}
async function listDir(dirPath) {
  const dir = path.resolve(dirPath);
  const st = await fsp.stat(dir).catch(() => null);
  if (!st || !st.isDirectory()) throw new Error('ไม่พบโฟลเดอร์: ' + dir);
  const names = await fsp.readdir(dir);
  const items = [];
  for (const name of names) {
    const full = path.join(dir, name);
    let s = null;
    try { s = await fsp.stat(full); } catch { continue; }
    const isDir = s.isDirectory();
    items.push({
      name, ext: isDir ? '' : path.extname(name).replace(/^\./, '').toLowerCase(),
      dir: isDir, size: isDir ? null : s.size, mtime: s.mtimeMs, path: full,
    });
  }
  items.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name, 'th') : a.dir ? -1 : 1));
  let free = null, total = null;
  try {
    const root = path.parse(dir).root;
    const sf = await fsp.statfs(root);
    free = Number(sf.bavail) * Number(sf.bsize);
    total = Number(sf.blocks) * Number(sf.bsize);
  } catch {}
  return { path: dir, items, free, total };
}

/* ตำแหน่งโฟลเดอร์หลักจริงของ Windows (รวมกรณี OneDrive ย้าย Desktop/Documents/Pictures) */
let knownCache = null;
function knownFolders() {
  if (knownCache) return Promise.resolve(knownCache);
  const script = "$s=New-Object -ComObject Shell.Application; foreach($n in 'Desktop','Documents','Pictures','Music','Videos','Downloads'){ try{ $p=$s.NameSpace('shell:'+$n).Self.Path; if($p){ [Console]::Out.WriteLine($n+'|'+$p) } }catch{} }";
  return new Promise(resolve => {
    const ch = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-OutputEncoding', 'UTF8', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8;' + script], { windowsHide: true });
    let out = '';
    const t = setTimeout(() => { try { ch.kill(); } catch {} resolve({}); }, 6000);
    ch.stdout.setEncoding('utf8'); ch.stdout.on('data', d => out += d);
    ch.on('error', () => { clearTimeout(t); resolve({}); });
    ch.on('close', () => {
      clearTimeout(t);
      const m = {};
      out.split(/\r?\n/).forEach(l => { const i = l.indexOf('|'); if (i > 0) m[l.slice(0, i)] = l.slice(i + 1).trim(); });
      if (Object.keys(m).length) knownCache = m;
      resolve(m);
    });
  });
}
async function roots() {
  const home = os.homedir();
  // โฟลเดอร์หลักของ Windows Explorer ในเครื่องนี้ (เรียง+ไอคอนตามภาพที่ลุงพีส่ง)
  const quickDefs = [
    ['Desktop', '🖥️'], ['Documents', '📄'], ['Pictures', '🖼️'],
    ['Music', '🎵'], ['Videos', '🎬'], ['Downloads', '⬇️'],
  ];
  const quick = [];
  const known = await knownFolders();
  for (const [name, icon] of quickDefs) {
    const p = known[name] || path.join(home, name);
    if (await exists(p)) quick.push({ name, icon, path: p });
  }
  if (await exists(home)) quick.push({ name: 'Home (' + path.basename(home) + ')', icon: '🏠', path: home });
  const drives = [];
  for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
    const root = letter + ':\\';
    if (await exists(root)) {
      let subs = [];
      try {
        const names = await fsp.readdir(root);
        for (const n of names) {
          if (subs.length >= 60) break;
          const full = path.join(root, n);
          try { if ((await fsp.stat(full)).isDirectory()) subs.push({ name: n, path: full }); } catch {}
        }
      } catch {}
      let free = null;
      try { const sf = await fsp.statfs(root); free = Number(sf.bavail) * Number(sf.bsize); } catch {}
      drives.push({ name: root, icon: '💾', path: root, free, subs });
    }
  }
  return { app: 'PeeXlorer', version: '1.5.6', home, quick, drives };
}

/* Single-window lifecycle: หน้าโปรแกรมส่ง heartbeat ทุก 3 วิ — ปิดหน้าต่างทุกบานแล้วเซิร์ฟเวอร์ปิดตาม
   เปิดโปรแกรมซ้ำจะสั่งโฟกัสหน้าต่างเดิม (และพาไป path ที่ขอ) แทนการเปิดหน้าต่างใหม่ */
const sessions = new Map(); // id -> lastSeen ms
let everClient = false;
let lastActivity = Date.now(); // คำขอ API ล่าสุด — ใช้กันปิดตัวเองพลาดตอนหน้าต่างอยู่เบื้องหลัง (timer ถูกหน่วง)
let focusRequest = { at: 0, path: '', side: 'L' };
let exitTimer = null;
function scheduleExitIfIdle(force) {
  if (!everClient || sessions.size > 0) return;
  if (exitTimer) return;
  const idleMs = Date.now() - lastActivity;
  // force = ปิดหน้าต่างชัดเจน (bye) ออกทันที · ปกติรอให้ไม่มีกิจกรรมนานจริง (120 วิ) ก่อนกันปิดพลาดจากหน้าต่างเบื้องหลัง
  const wait = force ? 1200 : Math.max(1200, 120000 - idleMs);
  exitTimer = setTimeout(() => {
    exitTimer = null;
    if (sessions.size === 0 && (force || Date.now() - lastActivity > 120000)) {
      console.log('All PeeXlorer windows closed - server shutting down.');
      process.exit(0);
    }
  }, wait);
}
const startedAt = Date.now();
function pruneSessions(now) {
  if (!everClient && now - startedAt > 90000 && !process.env.PEE_KEEP) { console.log('No window connected - exiting.'); process.exit(0); }
  for (const [id, t] of sessions) if (now - t > 120000) sessions.delete(id); // หน้าต่างเบื้องหลังถูกหน่วง timer ได้ถึง ~1 นาที
  if (everClient && sessions.size === 0) scheduleExitIfIdle(false);
}
setInterval(() => pruneSessions(Date.now()), 3000).unref();

const server = http.createServer(async (req, res) => {
  lastActivity = Date.now();
  try {
    const u = new URL(req.url, 'http://' + HOST);
    const route = u.pathname;
    if (req.method === 'GET' && (route === '/' || route === '/PeeXlorer.html')) {
      const html = await fsp.readFile(HTML);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(html);
    }
    const STATIC = {
      '/PeeXlorer.ico': [ICO, 'image/x-icon'],
      '/PeeXlorer.webmanifest': [path.join(DIR, 'PeeXlorer.webmanifest'), 'application/manifest+json'],
      '/PeeXlorer-sw.js': [path.join(DIR, 'PeeXlorer-sw.js'), 'text/javascript; charset=utf-8'],
      '/icon-192.png': [path.join(DIR, 'icon-192.png'), 'image/png'],
      '/icon-512.png': [path.join(DIR, 'icon-512.png'), 'image/png'],
    };
    if (req.method === 'GET' && STATIC[route]) {
      const [file, type] = STATIC[route];
      if (!(await exists(file))) return sendJson(res, 404, { error: 'ไม่พบไฟล์: ' + route });
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      return res.end(await fsp.readFile(file));
    }
    if (req.method === 'GET' && route === '/api/roots') return sendJson(res, 200, await roots());
    if (req.method === 'GET' && route === '/api/clients') return sendJson(res, 200, { clients: sessions.size });
    if (req.method === 'GET' && route === '/api/focus-check') {
      const since = Number(u.searchParams.get('since') || 0);
      return sendJson(res, 200, focusRequest.at > since ? { focus: focusRequest } : { focus: null });
    }
    if (req.method === 'GET' && route === '/api/stat') {
      const p = path.resolve(u.searchParams.get('path') || '');
      const st = await fsp.stat(p).catch(() => null);
      if (!st) return sendJson(res, 200, { exists: false, path: p });
      return sendJson(res, 200, {
        exists: true, dir: st.isDirectory(), name: path.basename(p), parent: path.dirname(p), path: p,
        size: st.isDirectory() ? null : st.size, mtime: st.mtimeMs, atime: st.atimeMs, birthtime: st.birthtimeMs,
        ext: path.extname(p).replace(/^\./, '').toLowerCase(), winrar: findWinrar(),
      });
    }
    if (req.method === 'GET' && route === '/api/list') {
      const p = u.searchParams.get('path') || '';
      if (!p) return sendJson(res, 400, { error: 'ไม่ได้ระบุ path' });
      return sendJson(res, 200, await listDir(p));
    }
    if (req.method === 'GET' && route === '/api/find') {
      const p = u.searchParams.get('path') || '';
      const q = u.searchParams.get('q') || '';
      if (!p || !q) return sendJson(res, 400, { error: 'ระบุโฟลเดอร์และคำค้นก่อน' });
      return sendJson(res, 200, await findFiles(p, q, u.searchParams.get('recursive') !== '0'));
    }
    if (req.method === 'GET' && route === '/api/recycle-list') {
      const p = u.searchParams.get('path') || '';
      if (!p) return sendJson(res, 400, { error: 'ไม่ได้ระบุ path' });
      return sendJson(res, 200, await listRecycle(p));
    }
    if (req.method === 'GET' && route === '/api/subdirs') {
      const p = u.searchParams.get('path') || '';
      if (!p) return sendJson(res, 400, { error: 'ไม่ได้ระบุ path' });
      return sendJson(res, 200, await listSubdirs(p));
    }
    if (req.method === 'GET' && route === '/api/thumb') {
      const p = u.searchParams.get('path') || '';
      if (!p) return sendJson(res, 400, { error: 'ไม่ได้ระบุ path' });
      try {
        const thumb = await getThumb(path.resolve(p));
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400, immutable' });
        return res.end(await fsp.readFile(thumb));
      } catch (e) {
        return sendJson(res, e.status || 500, { error: String(e && e.message || e) });
      }
    }
    if (req.method === 'POST') {
      const b = await readBody(req);
      if (route === '/api/heartbeat') {
        const id = String(b.id || '');
        if (id) { sessions.set(id, Date.now()); everClient = true; if (exitTimer) { clearTimeout(exitTimer); exitTimer = null; } }
        return sendJson(res, 200, { ok: true, clients: sessions.size });
      }
      if (route === '/api/bye') {
        sessions.delete(String(b.id || ''));
        scheduleExitIfIdle(true);
        return sendJson(res, 200, { ok: true });
      }
      if (route === '/api/request-focus') {
        focusRequest = { at: Date.now(), path: String(b.path || ''), side: String(b.side || 'L').toUpperCase() === 'R' ? 'R' : 'L' };
        return sendJson(res, 200, { ok: true, clients: sessions.size });
      }
      if (route === '/api/copy' || route === '/api/move') {
        const src = path.resolve(String(b.src || ''));
        const dstDir = path.resolve(String(b.dstDir || ''));
        if (!(await exists(src))) return sendJson(res, 404, { error: 'ไม่พบต้นทาง: ' + src });
        if (!(await exists(dstDir))) return sendJson(res, 404, { error: 'ไม่พบโฟลเดอร์ปลายทาง: ' + dstDir });
        if (route === '/api/move') guardWrite(src);
        if (norm(src) === norm(dstDir)) return sendJson(res, 400, { error: 'ปลายทางเป็นโฟลเดอร์เดียวกันกับต้นทาง' });
        if (route === '/api/copy' && norm(dstDir).startsWith(norm(src) + '\\')) return sendJson(res, 400, { error: 'คัดลอกโฟลเดอร์ไปไว้ข้างในตัวเองไม่ได้' });
        const dst = uniqueDest(dstDir, path.basename(src));
        if (route === '/api/copy') await copyEntry(src, dst); else await moveEntry(src, dst);
        return sendJson(res, 200, { ok: true, name: path.basename(dst), path: dst });
      }
      if (route === '/api/delete') {
        const p = path.resolve(String(b.path || ''));
        if (b.permanent) {
          // ลบถาวร: ใช้เฉพาะรายการข้างในถังรีไซเคิล (ลบลงถังซ้ำไม่ได้) — ลบคู่อีกฝั่ง $I/$R ให้ด้วย
          guardPermanentInRecycle(p);
          await fsp.rm(p, { recursive: true, force: true });
          const base = path.basename(p);
          if (base.startsWith('$R') || base.startsWith('$I')) {
            const pair = path.join(path.dirname(p), (base.startsWith('$R') ? '$I' : '$R') + base.slice(2));
            await fsp.rm(pair, { force: true }).catch(() => {});
          }
          return sendJson(res, 200, { ok: true, permanent: true });
        }
        guardWrite(p);
        if (!(await exists(p))) return sendJson(res, 404, { error: 'ไม่พบรายการ: ' + p });
        await recycle(p);
        return sendJson(res, 200, { ok: true });
      }
      if (route === '/api/recycle-restore') {
        const binPath = path.resolve(String(b.binPath || ''));
        const infoPath = path.resolve(String(b.infoPath || ''));
        const origPath = path.resolve(String(b.origPath || ''));
        guardPermanentInRecycle(binPath);
        guardPermanentInRecycle(infoPath);
        if (!(await exists(binPath))) return sendJson(res, 404, { error: 'กู้คืนไม่ได้: ไม่พบไฟล์ข้อมูลในถังรีไซเคิล ($R) — ข้อมูลรายการนี้หายไปแล้ว เหลือเฉพาะข้อมูลบันทึก ($I)' });
        await fsp.mkdir(path.dirname(origPath), { recursive: true });
        const dest = uniqueDest(path.dirname(origPath), path.basename(origPath));
        await moveEntry(binPath, dest);
        await fsp.rm(infoPath, { force: true }).catch(() => {});
        return sendJson(res, 200, { ok: true, name: path.basename(dest), path: dest });
      }
      if (route === '/api/recycle-empty') {
        const root = path.resolve(String(b.root || ''));
        if (path.basename(root).toLowerCase() !== '$recycle.bin') return sendJson(res, 400, { error: 'ไม่ใช่โฟลเดอร์ถังรีไซเคิล: ' + root });
        let removed = 0;
        let sidDirs = [];
        try { sidDirs = (await fsp.readdir(root, { withFileTypes: true })).filter(e => e.isDirectory()); } catch {}
        for (const sid of sidDirs) {
          const sidPath = path.join(root, sid.name);
          let names;
          try { names = await fsp.readdir(sidPath); } catch { continue; }
          for (const n of names) {
            try { await fsp.rm(path.join(sidPath, n), { recursive: true, force: true }); removed++; } catch {}
          }
        }
        return sendJson(res, 200, { ok: true, removed });
      }
      if (route === '/api/rename') {
        const p = path.resolve(String(b.path || ''));
        const newName = String(b.newName || '').trim();
        guardWrite(p);
        if (!newName || /[\\/:*?"<>|]/.test(newName) || newName === '.' || newName === '..') return sendJson(res, 400, { error: 'ชื่อใหม่ไม่ถูกต้อง (ห้ามมี \\ / : * ? " < > |)' });
        const dst = path.join(path.dirname(p), newName);
        if (norm(dst) !== norm(p) && await exists(dst)) return sendJson(res, 409, { error: 'มีชื่อนี้อยู่แล้วในโฟลเดอร์เดียวกัน: ' + newName });
        await fsp.rename(p, dst);
        return sendJson(res, 200, { ok: true, name: newName, path: dst });
      }
      if (route === '/api/mkdir') {
        const dir = path.resolve(String(b.dir || ''));
        const name = String(b.name || '').trim();
        if (!name || /[\\/:*?"<>|]/.test(name)) return sendJson(res, 400, { error: 'ชื่อโฟลเดอร์ไม่ถูกต้อง' });
        const dst = path.join(dir, name);
        if (await exists(dst)) return sendJson(res, 409, { error: 'มีชื่อนี้อยู่แล้ว: ' + name });
        await fsp.mkdir(dst);
        return sendJson(res, 200, { ok: true, name, path: dst });
      }
      if (route === '/api/open') {
        const p = path.resolve(String(b.path || ''));
        if (!(await exists(p))) return sendJson(res, 404, { error: 'ไม่พบรายการ: ' + p });
        openWithDefault(p);
        return sendJson(res, 200, { ok: true });
      }
      if (route === '/api/open-app') {
        const p = path.resolve(String(b.path || ''));
        if (!(await exists(p))) return sendJson(res, 404, { error: 'ไม่พบรายการ: ' + p });
        openAppWindow(`http://${HOST}:${port}/`, p, String(b.side || 'L').toUpperCase() === 'R' ? 'R' : 'L');
        return sendJson(res, 200, { ok: true });
      }
      if (route === '/api/pin-start') {
        const p = path.resolve(String(b.path || ''));
        if (!(await exists(p))) return sendJson(res, 404, { error: 'ไม่พบรายการ: ' + p });
        const script = [
          "$programs = [Environment]::GetFolderPath('Programs')",
          "$destDir = Join-Path $programs 'PeeXlorer'",
          "New-Item -ItemType Directory -Force $destDir | Out-Null",
          "$name = (Split-Path $env:PEE_TARGET -Leaf) -replace '[\\\\/:*?\"<>|]', '_'",
          "$lnk = Join-Path $destDir ($name + '.lnk')",
          "$sh = New-Object -ComObject WScript.Shell",
          "$s = $sh.CreateShortcut($lnk)",
          "$s.TargetPath = 'powershell.exe'",
          "$s.Arguments = '-ExecutionPolicy Bypass -File \"' + $env:PEE_HELPER + '\" -Path \"' + $env:PEE_TARGET + '\"'",
          "$s.WorkingDirectory = $env:PEE_DIR",
          "if (Test-Path $env:PEE_ICO) { $s.IconLocation = $env:PEE_ICO + ',0' }",
          "$s.Description = 'PeeXlorer - open location'",
          "$s.Save()",
        ].join('\n');
        await runPs({ PEE_TARGET: p, PEE_HELPER: path.join(DIR, 'open-with-peexlorer.ps1'), PEE_DIR: DIR, PEE_ICO: ICO }, script);
        return sendJson(res, 200, { ok: true });
      }
      if (route === '/api/open-terminal') {
        const p = path.resolve(String(b.path || ''));
        const st = await fsp.stat(p).catch(() => null);
        if (!st) return sendJson(res, 404, { error: 'ไม่พบรายการ: ' + p });
        const dir = st.isDirectory() ? p : path.dirname(p);
        const wt = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WindowsApps', 'wt.exe');
        if (await exists(wt)) spawnDetached(wt, ['-d', dir]);
        else spawnDetached('powershell.exe', [], { cwd: dir, windowsHide: false });
        return sendJson(res, 200, { ok: true });
      }
      if (route === '/api/compress') {
        const paths = (Array.isArray(b.paths) ? b.paths : []).map(x => path.resolve(String(x))).filter(Boolean);
        for (const p of paths) if (!(await exists(p))) return sendJson(res, 404, { error: 'ไม่พบรายการ: ' + p });
        if (!paths.length) return sendJson(res, 400, { error: 'ไม่ได้เลือกรายการ' });
        const parent = path.dirname(paths[0]);
        const baseName = paths.length === 1 ? path.basename(paths[0]).replace(/\.[^.]*$/, '') || 'Archive' : 'Archive';
        const dest = uniqueDest(parent, baseName + '.zip');
        const script = "$paths = $env:PEE_PATHS | ConvertFrom-Json; Compress-Archive -LiteralPath $paths -DestinationPath $env:PEE_DEST";
        await runPs({ PEE_PATHS: JSON.stringify(paths), PEE_DEST: dest }, script);
        return sendJson(res, 200, { ok: true, name: path.basename(dest), path: dest });
      }
      if (route === '/api/winrar') {
        const winrarExe = findWinrar();
        if (!winrarExe) return sendJson(res, 404, { error: 'ไม่พบโปรแกรม WinRAR ในเครื่องนี้' });
        const paths = (Array.isArray(b.paths) ? b.paths : []).map(x => path.resolve(String(x))).filter(Boolean);
        for (const p of paths) if (!(await exists(p))) return sendJson(res, 404, { error: 'ไม่พบรายการ: ' + p });
        if (!paths.length) return sendJson(res, 400, { error: 'ไม่ได้เลือกรายการ' });
        if (String(b.action) === 'add') {
          const rarExe = path.join(path.dirname(winrarExe), 'Rar.exe');
          if (!(await exists(rarExe))) return sendJson(res, 404, { error: 'ไม่พบ Rar.exe (ตัวบีบอัดของ WinRAR)' });
          const parent = path.dirname(paths[0]);
          const baseName = paths.length === 1 ? path.basename(paths[0]).replace(/\.[^.]*$/, '') || 'Archive' : 'Archive';
          const dest = uniqueDest(parent, baseName + '.rar');
          const names = paths.map(p => path.basename(p));
          await new Promise((resolve, reject) => {
            const ch = spawn(rarExe, ['a', '-ep1', dest, ...names], { cwd: parent, windowsHide: true });
            let err = '';
            ch.stderr.on('data', d => err += d);
            ch.on('error', reject);
            ch.on('close', c => c === 0 ? resolve() : reject(new Error('WinRAR บีบอัดไม่สำเร็จ (exit ' + c + ')')));
          });
          return sendJson(res, 200, { ok: true, name: path.basename(dest), path: dest });
        }
        spawnDetached(winrarExe, paths);
        return sendJson(res, 200, { ok: true });
      }
      return sendJson(res, 404, { error: 'ไม่รู้จักเส้นทาง: ' + route });
    }
    return sendJson(res, 404, { error: 'ไม่รู้จักเส้นทาง: ' + route });
  } catch (e) {
    return sendJson(res, 500, { error: String(e && e.message || e) });
  }
});

let port = PORT0;
function tryListen(p) {
  port = p;
  server.listen(p, HOST, () => {
    const url = `http://${HOST}:${port}/`;
    console.log('='.repeat(58));
    console.log(' PeeXlorer - Local Server (this machine only)');
    console.log(' Open PeeXlorer at: ' + url);
    console.log(' Close this window (or Ctrl+C) to stop.');
    console.log('='.repeat(58));
    if (!process.env.PEE_NO_OPEN) {
      // รอสั้น ๆ ให้หน้าต่างเดิมที่อาจยังเปิดอยู่ (เซิร์ฟเวอร์เพิ่งรีสตาร์ท) reconnect กลับมาก่อน
      // ถ้ามีหน้าต่าง reconnect ทันใน 4 วิ จะใช้หน้าต่างเดิมแทนการเปิดหน้าต่างใหม่ซ้ำ
      setTimeout(() => {
        if (sessions.size === 0) openAppWindow(url);
        else console.log('Existing PeeXlorer window reconnected - reusing it (no new window).');
      }, 4000);
    }
  });
}
server.on('error', e => {
  if (e.code === 'EADDRINUSE' && port < PORT0 + 20) {
    console.log(`Port ${port} is in use, trying ${port + 1} ...`);
    tryListen(port + 1);
  } else {
    console.error('Start server failed:', e.message);
    process.exit(1);
  }
});
tryListen(PORT0);
