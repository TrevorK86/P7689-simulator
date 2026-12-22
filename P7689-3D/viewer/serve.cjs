const http = require('http');
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const PORT = 8791;
const TYPES = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.glb':'model/gltf-binary', '.png':'image/png', '.jpg':'image/jpeg', '.css':'text/css' };
http.createServer((req, res) => {
  try {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/api/renders') {
      const d = path.join(ROOT, 'renders');
      const list = fs.existsSync(d) ? fs.readdirSync(d).filter(f => /\.(png|jpg|jpeg)$/i.test(f)).sort() : [];
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(list));
    }
    let rel = decodeURIComponent(u.pathname); if (rel === '/') rel = '/index.html';
    const fp = path.normalize(path.join(ROOT, rel));
    if (!fp.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    if (!fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    const ext = path.extname(fp).toLowerCase();
    res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(fp).pipe(res);
  } catch (e) { res.writeHead(500); res.end(String(e && e.message || e)); }
}).listen(PORT, '127.0.0.1', () => console.log('P7689 viewer: http://127.0.0.1:' + PORT));
