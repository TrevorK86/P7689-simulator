const http = require("http"), fs2 = require("fs"), path = require("path"), url = require("url");
const ROOT = __dirname, PORT = Number(process.argv[2] || 8792);
const MIME = { ".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".glb": "model/gltf-binary", ".json": "application/json", ".ico": "image/x-icon" };
const SMSQ = [];
http.createServer((req, res) => {
  const u = url.parse(req.url, true);
  if (u.pathname === "/api/phone") {
    const dirP = path.join(ROOT, "phones");
    try { fs2.mkdirSync(dirP, { recursive: true }); } catch (e) {}
    if (req.method === "POST") {
      let body = "";
      req.on("data", c => body += c);
      req.on("end", () => {
        try {
          const d = JSON.parse(body);
          const no = (String(d.no || "").replace(/[^0-9]/g, "") || "1");
          const fp = path.join(dirP, no + ".json");
          let old = {};
          try { old = JSON.parse(fs2.readFileSync(fp, "utf8")); } catch (e) {}
          const merged = Object.assign({}, old, d, { no: no });
          if (!merged.created) merged.created = new Date().toISOString();
          merged.updated = new Date().toISOString();
          fs2.writeFileSync(fp, JSON.stringify(merged, null, 2), "utf8");
          res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
          res.end(JSON.stringify(merged));
        } catch (e) { res.writeHead(500).end("err"); }
      });
      return;
    }
    if (req.method === "DELETE") {
      const no = (String(u.query.no || "").replace(/[^0-9]/g, "") || "1");
      try { fs2.unlinkSync(path.join(dirP, no + ".json")); } catch (e) {}
      res.writeHead(200, { "Content-Type": "application/json" }); res.end('{"ok":true}'); return;
    }
    if (req.method === "GET") {
      const no = (String(u.query.no || "").replace(/[^0-9]/g, "") || "1");
      const fp = path.join(dirP, no + ".json");
      fs2.readFile(fp, "utf8", (err, txt) => {
        if (err) { res.writeHead(404, { "Content-Type": "application/json" }); res.end('{"exists":false}'); return; }
        res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
        res.end(txt);
      });
      return;
    }
    res.writeHead(405).end(); return;
  }
  if (u.pathname === "/api/sms") {
    if (req.method === "POST") {
      let body = "";
      req.on("data", c => body += c);
      req.on("end", () => {
        try {
          const m = JSON.parse(body);
          if (m && m.id) {
            SMSQ.push({ id: String(m.id), from: String(m.from || ""), to: String(m.to || ""), text: String(m.text || ""), time: Number(m.time) || Date.now() });
            if (SMSQ.length > 400) SMSQ.shift();
          }
        } catch (e) {}
        res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
        res.end('{"ok":true}');
      });
      return;
    }
    if (req.method === "GET") {
      const no = String(u.query.no || "");
      const list = SMSQ.filter(m => m.to === no);
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify(list));
      return;
    }
    res.writeHead(405).end(); return;
  }
  let p = decodeURIComponent((u.pathname || "/"));
  if (p === "/") p = "/index.html";
  const fp = path.join(ROOT, p);
  if (!fp.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  fs2.readFile(fp, (err, buf) => {
    if (err) { res.writeHead(404).end("not found"); return; }
    res.writeHead(200, { "Content-Type": MIME[path.extname(fp).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(buf);
  });
}).listen(PORT, "127.0.0.1", () => console.log("serving " + ROOT + " on http://127.0.0.1:" + PORT + " (+ /api/sms)"));
