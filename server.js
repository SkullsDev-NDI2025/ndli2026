const http = require("http");
const fs = require("fs");
const path = require("path");
const content = require("./content");
const { renderHtml } = require("./render");
const { streamTerminal } = require("./terminal");

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, "public");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

// Browsers always announce text/html in Accept; curl & co. don't.
function isTerminalClient(req) {
  const accept = req.headers.accept || "";
  const ua = req.headers["user-agent"] || "";
  if (accept.includes("text/html")) return false;
  return /curl|wget|httpie|powershell/i.test(ua) || !/mozilla/i.test(ua);
}

const server = http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(req.url.split("?")[0]);
  } catch {
    res.writeHead(400);
    return res.end("Bad Request");
  }

  if (urlPath === "/" || urlPath === "/index.html") {
    if (!isTerminalClient(req)) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", Vary: "Accept, User-Agent" });
      return res.end(renderHtml(content));
    }

    const params = new URL(req.url, "http://localhost").searchParams;
    // Terminal size can't be detected over HTTP; the client may pass it, clamped to sane bounds.
    const intParam = (name, min, max, fallback) => {
      const n = Number.parseInt(params.get(name), 10);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
    };
    res.writeHead(200, {
      "Content-Type": "text/plain; charset=utf-8",
      Vary: "Accept, User-Agent",
      // Stop reverse proxies (nginx…) from buffering the animation.
      "X-Accel-Buffering": "no",
    });
    return streamTerminal(res, content, {
      animate: params.get("anim") !== "0",
      color: params.get("color") !== "0",
      cols: intParam("cols", 80, 300, 80),
      rows: intParam("rows", 22, 100, 22),
    }).catch((err) => {
      console.error(err);
      res.destroy();
    });
  }

  const filePath = path.join(PUBLIC_DIR, urlPath);

  // Prevent path traversal outside the public directory
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("404 - Page introuvable");
    }
    const type = MIME_TYPES[path.extname(filePath)] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": type });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log(`Serveur lancé sur http://localhost:${PORT}`);
});
