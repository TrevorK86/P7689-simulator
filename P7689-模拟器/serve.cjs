const http = require("http"), https = require("https"), fs2 = require("fs"), path = require("path"), url = require("url");
const ROOT = __dirname, PORT = Number(process.argv[2] || 8792);
const HOST = process.env.P7689_HOST || "0.0.0.0";
const MIME = { ".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".glb": "model/gltf-binary", ".json": "application/json", ".ico": "image/x-icon" };
const SMSQ = [];
const SMS_FILE = path.join(ROOT, "sms-queue.json");
try { const arr = JSON.parse(fs2.readFileSync(SMS_FILE, "utf8")); if (Array.isArray(arr)) arr.forEach(x => SMSQ.push(x)); } catch (e) {}
function saveSmsQ() { try { fs2.writeFileSync(SMS_FILE, JSON.stringify(SMSQ.slice(-400)), "utf8"); } catch (e) {} }
// 语音通话信令：只在本机内存排队，经已配对的 peers 转发；不写入磁盘
const RTCQ = [];
let RTC_SEQ = 0;

// ---- 安全机制：跨机投递必须带配对令牌；本机(127.0.0.1)免令牌 ----
const PEERS_FILE = path.join(ROOT, "peers.json");
let peersCache = { at: -1, list: [] };
function loadPeers() {
  try {
    const st = fs2.statSync(PEERS_FILE);
    if (st.mtimeMs !== peersCache.at) {
      const arr = JSON.parse(fs2.readFileSync(PEERS_FILE, "utf8"));
      const list = [];
      if (Array.isArray(arr)) for (const x of arr) {
        if (typeof x === "string" && /^https?:\/\//.test(x)) list.push({ url: x.replace(/\/+$/, ""), token: "", from: [] });
        else if (x && typeof x.url === "string" && /^https?:\/\//.test(x.url)) list.push({ url: x.url.replace(/\/+$/, ""), token: String(x.token || ""), from: Array.isArray(x.from) ? x.from.map(String) : [] });
      }
      peersCache = { at: st.mtimeMs, list };
    }
  } catch (e) { peersCache = { at: -1, list: [] }; }
  return peersCache.list;
}
function isLocal(req) { const a = req.socket.remoteAddress || ""; return a === "127.0.0.1" || a === "::1" || a === "::ffff:127.0.0.1"; }
function forwardToPeers(msg, apiPath) {
  for (const p of loadPeers()) {
    try {
      const u = new URL(p.url + (apiPath || "/api/sms")); const lib = u.protocol === "https:" ? https : http;
      const body = JSON.stringify(msg);
      const headers = { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body), "X-P7689-Relay": "1" };
      if (p.token) headers["X-P7689-Token"] = p.token;
      const req = lib.request({ hostname: u.hostname, port: u.port || (u.protocol === "https:" ? 443 : 80), path: u.pathname, method: "POST", headers, timeout: 2500 }, res => { res.resume(); });
      req.on("timeout", () => req.destroy()); req.on("error", () => {}); req.end(body);
    } catch (e) {}
  }
}
const rateMap = new Map(); // 远端 IP -> {t, n}
function rateOk(ip, limit) { const now = Date.now(); const r = rateMap.get(ip) || { t: now, n: 0 }; if (now - r.t > 60000) { r.t = now; r.n = 0; } r.n++; rateMap.set(ip, r); return r.n <= (limit || 30); }

http.createServer((req, res) => {
  const u = url.parse(req.url, true);
  const sendJson = (code, obj) => { res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" }); res.end(JSON.stringify(obj)); };
  if (req.method === "OPTIONS") { res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS", "Access-Control-Allow-Headers": "Content-Type, X-P7689-Token" }); res.end(); return; }
  const local = isLocal(req);

  // 非本机访问 /api/*：只允许带有效令牌的 POST /api/sms 与 /api/rtc（对端转发）；其余一律 403
  if (!local && u.pathname.startsWith("/api/")) {
    if (!(req.method === "POST" && (u.pathname === "/api/sms" || u.pathname === "/api/rtc"))) { sendJson(403, { ok: false, error: "forbidden" }); return; }
    const tok = String(req.headers["x-p7689-token"] || "");
    const peers = loadPeers();
    const match = tok && peers.find(p => p.token && p.token === tok);
    if (!match) { sendJson(401, { ok: false, error: "bad token" }); return; }
    const lim = u.pathname === "/api/rtc" ? 240 : 30;
    if (!rateOk((req.socket.remoteAddress || "?") + (u.pathname === "/api/rtc" ? "|rtc" : ""), lim)) { sendJson(429, { ok: false, error: "too many" }); return; }
    req._peerEntry = match;
  }

  if (u.pathname === "/api/peers") {
    if (req.method === "GET") { sendJson(200, { peers: loadPeers().map(p => ({ url: p.url, from: p.from, hasToken: !!p.token })) }); return; }
    if (req.method === "POST") {
      let body = ""; req.on("data", c => body += c); req.on("end", () => {
        try { const d = JSON.parse(body); const arr = Array.isArray(d.peers) ? d.peers : []; fs2.writeFileSync(PEERS_FILE, JSON.stringify(arr, null, 2), "utf8"); peersCache.at = -1; sendJson(200, { ok: true, peers: loadPeers().map(p => ({ url: p.url, from: p.from, hasToken: !!p.token })) }); }
        catch (e) { sendJson(400, { ok: false }); }
      });
      return;
    }
    sendJson(405, { ok: false }); return;
  }
  if (u.pathname === "/api/phone") {
    const dirP = path.join(ROOT, "phones");
    try { fs2.mkdirSync(dirP, { recursive: true }); } catch (e) {}
    if (req.method === "POST") {
      let body = ""; req.on("data", c => body += c); req.on("end", () => {
        try {
          const d = JSON.parse(body); const no = (String(d.no || "").replace(/[^0-9]/g, "") || "1"); const fp = path.join(dirP, no + ".json");
          let old = {}; try { old = JSON.parse(fs2.readFileSync(fp, "utf8")); } catch (e) {}
          const merged = Object.assign({}, old, d, { no }); if (!merged.created) merged.created = new Date().toISOString(); merged.updated = new Date().toISOString();
          fs2.writeFileSync(fp, JSON.stringify(merged, null, 2), "utf8"); sendJson(200, merged);
        } catch (e) { res.writeHead(500).end("err"); }
      });
      return;
    }
    if (req.method === "DELETE") { const no = (String(u.query.no || "").replace(/[^0-9]/g, "") || "1"); try { fs2.unlinkSync(path.join(dirP, no + ".json")); } catch (e) {} sendJson(200, { ok: true }); return; }
    if (req.method === "GET") {
      const no = (String(u.query.no || "").replace(/[^0-9]/g, "") || "1"); const fp = path.join(dirP, no + ".json");
      fs2.readFile(fp, "utf8", (err, txt) => { if (err) { sendJson(404, { exists: false }); return; } res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" }); res.end(txt); });
      return;
    }
    sendJson(405, { ok: false }); return;
  }
  if (u.pathname === "/api/sms") {
    if (req.method === "POST") {
      let body = ""; req.on("data", c => body += c); req.on("end", () => {
        let msg = null;
        try {
          const m = JSON.parse(body);
          if (m && m.id) {
            msg = { id: String(m.id), from: String(m.from || ""), to: String(m.to || ""), text: String(m.text || "").slice(0, 2000), time: Number(m.time) || Date.now() };
            // 远端来的（带令牌的 peer）若配置了 from 白名单，则只收白名单机号
            if (req._peerEntry && req._peerEntry.from.length && req._peerEntry.from.indexOf(msg.from) < 0) { sendJson(403, { ok: false, error: "from not allowed" }); return; }
            const dup = SMSQ.some(x => x.id === msg.id);
            if (!dup) { SMSQ.push(msg); if (SMSQ.length > 400) SMSQ.shift(); saveSmsQ(); }
          }
        } catch (e) {}
        if (msg && req.headers["x-p7689-relay"] !== "1") forwardToPeers(msg, "/api/sms");
        sendJson(200, { ok: true });
      });
      return;
    }
    if (req.method === "GET") { const no = String(u.query.no || ""); sendJson(200, SMSQ.filter(m => m.to === no)); return; }
    sendJson(405, { ok: false }); return;
  }
  if (u.pathname === "/api/rtc") {
    if (req.method === "POST") {
      let body = "", tooBig = false;
      req.on("data", c => { if (tooBig) return; body += c; if (body.length > 262144) { tooBig = true; body = ""; } });
      req.on("end", () => {
        if (tooBig) { sendJson(413, { ok: false, error: "too large" }); return; }
        let msg = null;
        try {
          const m = JSON.parse(body);
          const type = String(m && m.type || "");
          const callId = String(m && m.callId || "").slice(0, 80);
          const from = String(m && m.from || "").slice(0, 64);
          const to = String(m && m.to || "").slice(0, 64);
          if (!m || !["invite", "answer", "ice", "hangup"].includes(type) || !callId || !from || !to) { sendJson(400, { ok: false, error: "bad signal" }); return; }
          msg = { id: String(m.id || (callId + ":" + type + ":" + Date.now())).slice(0, 160), type: type, callId: callId, from: from, to: to, clientId: String(m.clientId || "").slice(0, 80), time: Number(m.time) || Date.now() };
          if (type === "invite" || type === "answer") {
            if (!m.sdp || typeof m.sdp.sdp !== "string" || !m.sdp.sdp) { sendJson(400, { ok: false, error: "missing sdp" }); return; }
            if (m.sdp.sdp.length > 131072) { sendJson(413, { ok: false, error: "sdp too large" }); return; }
            msg.sdp = { type: type === "invite" ? "offer" : "answer", sdp: m.sdp.sdp };
          } else if (type === "ice") {
            const c = m.candidate;
            if (!c || typeof c.candidate !== "string") { sendJson(400, { ok: false, error: "missing candidate" }); return; }
            msg.candidate = { candidate: c.candidate.slice(0, 2048), sdpMid: c.sdpMid == null ? null : String(c.sdpMid), sdpMLineIndex: c.sdpMLineIndex == null ? null : Number(c.sdpMLineIndex), usernameFragment: c.usernameFragment == null ? null : String(c.usernameFragment) };
          } else if (m.reason) msg.reason = String(m.reason).slice(0, 40);
          if (req._peerEntry && req._peerEntry.from.length && req._peerEntry.from.indexOf(from) < 0) { sendJson(403, { ok: false, error: "from not allowed" }); return; }
        } catch (e) { msg = null; }
        if (!msg) { sendJson(400, { ok: false, error: "bad json" }); return; }
        if (!RTCQ.some(x => x.id === msg.id)) {
          msg._seq = ++RTC_SEQ;
          RTCQ.push(msg);
          while (RTCQ.length > 1200) RTCQ.shift();
          if (req.headers["x-p7689-relay"] !== "1") forwardToPeers(msg, "/api/rtc");
        }
        sendJson(200, { ok: true });
      });
      return;
    }
    if (req.method === "GET") {
      const no = String(u.query.no || "");
      const after = Number(u.query.after) || 0;
      const items = RTCQ.filter(m => m.to === no && m._seq > after).slice(0, 300);
      sendJson(200, { items: items, seq: RTC_SEQ });
      return;
    }
    sendJson(405, { ok: false }); return;
  }
  let p = decodeURIComponent((u.pathname || "/")); if (p === "/") p = "/index.html";
  const fp = path.join(ROOT, p);
  if (!fp.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  fs2.readFile(fp, (err, buf) => { if (err) { res.writeHead(404).end("not found"); return; } res.writeHead(200, { "Content-Type": MIME[path.extname(fp).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-store" }); res.end(buf); });
}).listen(PORT, HOST, () => console.log("serving " + ROOT + " on http://" + HOST + ":" + PORT + " (+ /api/sms, /api/phone, /api/peers, /api/rtc; remote needs X-P7689-Token)"));
