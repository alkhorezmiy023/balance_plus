import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import arizaHandler from "./api/ariza.js";
import adminPageHandler from "./api/admin.js";
import adminArizalarHandler from "./api/admin/arizalar.js";
import adminHolatHandler from "./api/admin/holat.js";
import adminOchirishHandler from "./api/admin/ochirish.js";
import adminCsvHandler from "./api/admin/csv.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_BODY_BYTES = 10 * 1024; // 10 KB

function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && !(key in process.env)) {
      process.env[key] = value;
    }
  }
}

loadEnvFile(path.join(__dirname, ".env"));

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];

    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        const err = new Error("PAYLOAD_TOO_LARGE");
        err.statusCode = 413;
        req.destroy();
        reject(err);
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        const err = new Error("INVALID_JSON");
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on("error", reject);
  });
}

function attachResponseHelpers(res) {
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (data) => {
    if (!res.headersSent) {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
    }
    res.end(JSON.stringify(data));
  };
}

const API_ROUTES = {
  "/api/ariza": arizaHandler,
  "/api/admin/arizalar": adminArizalarHandler,
  "/api/admin/holat": adminHolatHandler,
  "/api/admin/ochirish": adminOchirishHandler,
  "/api/admin/csv": adminCsvHandler,
};

const indexPath = path.join(__dirname, "index.html");

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname;

  if (Object.hasOwn(API_ROUTES, pathname)) {
    attachResponseHelpers(res);

    if (req.method === "POST" || req.method === "PATCH") {
      try {
        req.body = await readJsonBody(req);
      } catch (err) {
        const status = err.statusCode || 400;
        const message =
          status === 413
            ? "Yuborilgan ma’lumot hajmi juda katta."
            : "Noto‘g‘ri JSON ma’lumot yuborildi.";
        return res.status(status).json({ ok: false, error: message });
      }
    }

    try {
      await API_ROUTES[pathname](req, res);
    } catch {
      if (!res.headersSent) {
        res.status(500).json({ ok: false, error: "Ichki server xatosi." });
      }
    }
    return;
  }

  if (pathname === "/admin" || pathname === "/admin.html") {
    await adminPageHandler(req, res);
    return;
  }

  if (pathname === "/" || pathname === "/index.html") {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Method Not Allowed");
      return;
    }

    fs.readFile(indexPath, "utf8", (err, html) => {
      if (err) {
        res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("index.html faylini o‘qib bo‘lmadi.");
        return;
      }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      res.end(html);
    });
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Sahifa topilmadi.");
});

server.listen(PORT, "localhost", () => {
  console.log(`Balans Plus serveri ishga tushdi: http://localhost:${PORT}`);
});
