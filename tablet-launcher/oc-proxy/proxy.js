// Simple HTTP reverse proxy for local use over Tailscale.
// Usage: node proxy.js <listenIp> <listenPort> <targetPort>
const http = require('http');
const net = require('net');

const listenIp = process.argv[2];
const listenPort = parseInt(process.argv[3], 10);
const targetPort = parseInt(process.argv[4], 10);
const authPassword = process.argv[5] || '';
const authUser = process.argv[6] || 'opencode';
const authHeader = authPassword
  ? 'Basic ' + Buffer.from(`${authUser}:${authPassword}`).toString('base64')
  : '';

if (!listenIp || !listenPort || !targetPort) {
  console.error('usage: node proxy.js <listenIp> <listenPort> <targetPort>');
  process.exit(1);
}

const server = http.createServer((req, res) => {
  const headers = Object.assign({}, req.headers);
  // Present as a local request so the upstream does not demand Basic auth
  // for non-localhost Host/Origin (observed on the tablet browser).
  headers.host = `127.0.0.1:${targetPort}`;
  delete headers.origin;
  delete headers.referer;
  if (authHeader) headers.authorization = authHeader;
  const opts = {
    hostname: '127.0.0.1',
    port: targetPort,
    path: req.url,
    method: req.method,
    headers: headers,
  };
  const p = http.request(opts, (pr) => {
    res.writeHead(pr.statusCode, pr.headers);
    pr.pipe(res);
  });
  p.on('error', (e) => {
    res.writeHead(502, { 'Content-Type': 'text/plain' });
    res.end('proxy error: ' + e.message);
  });
  req.pipe(p);
});

// WebSocket / Upgrade passthrough via raw TCP
server.on('upgrade', (req, socket, head) => {
  const upstream = net.connect(targetPort, '127.0.0.1', () => {
    let lines = `${req.method} ${req.url} HTTP/1.1\r\n`;
    for (const [k, v] of Object.entries(req.headers)) {
      if (k.toLowerCase() === 'host') {
        lines += `host: 127.0.0.1:${targetPort}\r\n`;
      } else if (k.toLowerCase() === 'origin' || k.toLowerCase() === 'referer' || k.toLowerCase() === 'authorization') {
        continue;
      } else {
        lines += `${k}: ${v}\r\n`;
      }
    }
    if (authHeader) lines += `authorization: ${authHeader}\r\n`;
    lines += '\r\n';
    upstream.write(lines);
    if (head && head.length) upstream.write(head);
    socket.pipe(upstream);
    upstream.pipe(socket);
  });
  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
});

server.listen(listenPort, listenIp, () => {
  console.log(`oc-proxy listening on http://${listenIp}:${listenPort} -> http://127.0.0.1:${targetPort}`);
});
