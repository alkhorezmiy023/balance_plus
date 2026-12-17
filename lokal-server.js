import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import arizaHandler from "./api/ariza.js";
import {
  RUHSAT_ETILGAN_HOLATLAR,
  olishArizalar,
  olishHolatlarSoni,
  yangilashHolat,
  ochirishAriza,
} from "./db.js";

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

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a), "utf8");
  const bufB = Buffer.from(String(b), "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function tekshirAdminAuth(req, res) {
  const adminParol = process.env.ADMIN_PAROL;
  if (!adminParol) {
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("ADMIN_PAROL .env faylida sozlanmagan.");
    return false;
  }

  const authHeader = req.headers.authorization || "";
  if (authHeader.startsWith("Basic ")) {
    const encoded = authHeader.slice(6).trim();
    const decoded = Buffer.from(encoded, "base64").toString("utf8");
    const colonIdx = decoded.indexOf(":");
    if (colonIdx !== -1) {
      const user = decoded.slice(0, colonIdx);
      const pass = decoded.slice(colonIdx + 1);
      if (safeEqual(user, "admin") && safeEqual(pass, adminParol)) {
        return true;
      }
    }
  }

  res.writeHead(401, {
    "WWW-Authenticate": 'Basic realm="Balans Plus Admin", charset="UTF-8"',
    "Content-Type": "text/plain; charset=utf-8",
  });
  res.end("Kirish taqiqlangan. Login va parol talab qilinadi.");
  return false;
}

function escapeCsvCell(value) {
  const str = String(value ?? "");
  return `"${str.replace(/"/g, '""')}"`;
}

function serveHtmlFile(filePath, req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Method Not Allowed");
    return;
  }

  fs.readFile(filePath, "utf8", (err, html) => {
    if (err) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Faylni o‘qib bo‘lmadi.");
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    res.end(html);
  });
}

const indexPath = path.join(__dirname, "index.html");
const adminPath = path.join(__dirname, "admin.html");

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname;

  if (pathname === "/api/ariza") {
    attachResponseHelpers(res);

    if (req.method === "POST") {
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
      await arizaHandler(req, res);
    } catch {
      if (!res.headersSent) {
        res.status(500).json({ ok: false, error: "Ichki server xatosi." });
      }
    }
    return;
  }

  if (pathname === "/admin" || pathname === "/admin.html") {
    if (!tekshirAdminAuth(req, res)) return;
    serveHtmlFile(adminPath, req, res);
    return;
  }

  if (pathname.startsWith("/api/admin/")) {
    if (!tekshirAdminAuth(req, res)) return;
    attachResponseHelpers(res);

    if (pathname === "/api/admin/arizalar") {
      if (req.method !== "GET") {
        return res.status(405).json({ ok: false, error: "Faqat GET so‘rovi ruxsat etilgan." });
      }
      const qidiruv = url.searchParams.get("q") || "";
      const holat = url.searchParams.get("holat") || "";
      const arizalar = olishArizalar({ qidiruv, holat });
      const hisob = olishHolatlarSoni();
      return res.status(200).json({ ok: true, arizalar, hisob });
    }

    if (pathname === "/api/admin/holat") {
      if (req.method !== "POST" && req.method !== "PATCH") {
        return res.status(405).json({ ok: false, error: "Faqat POST yoki PATCH so‘rovi ruxsat etilgan." });
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        return res.status(err.statusCode || 400).json({ ok: false, error: "Noto‘g‘ri JSON ma’lumot." });
      }

      const id = Number(body.id);
      const holat = typeof body.holat === "string" ? body.holat.trim() : "";
      if (!Number.isInteger(id) || id <= 0 || !RUHSAT_ETILGAN_HOLATLAR.includes(holat)) {
        return res.status(400).json({ ok: false, error: "Noto‘g‘ri ID yoki holat." });
      }

      const yangilandi = yangilashHolat(id, holat);
      if (!yangilandi) {
        return res.status(404).json({ ok: false, error: "Ariza topilmadi." });
      }
      return res.status(200).json({ ok: true, hisob: olishHolatlarSoni() });
    }

    if (pathname === "/api/admin/ochirish") {
      if (req.method !== "POST" && req.method !== "DELETE") {
        return res.status(405).json({ ok: false, error: "Faqat POST yoki DELETE so‘rovi ruxsat etilgan." });
      }
      let id = Number(url.searchParams.get("id"));
      if ((!Number.isInteger(id) || id <= 0) && req.method === "POST") {
        try {
          const body = await readJsonBody(req);
          id = Number(body.id);
        } catch (err) {
          return res.status(err.statusCode || 400).json({ ok: false, error: "Noto‘g‘ri JSON ma’lumot." });
        }
      }

      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ ok: false, error: "Noto‘g‘ri ariza ID si." });
      }

      const ochirildi = ochirishAriza(id);
      if (!ochirildi) {
        return res.status(404).json({ ok: false, error: "Ariza topilmadi." });
      }
      return res.status(200).json({ ok: true, hisob: olishHolatlarSoni() });
    }

    if (pathname === "/api/admin/csv") {
      if (req.method !== "GET") {
        return res.status(405).json({ ok: false, error: "Faqat GET so‘rovi ruxsat etilgan." });
      }
      const qidiruv = url.searchParams.get("q") || "";
      const holat = url.searchParams.get("holat") || "";
      const arizalar = olishArizalar({ qidiruv, holat });

      const header = ["ID", "Ism", "Telefon", "Xizmat", "Izoh", "Holat", "Yaratilgan"]
        .map(escapeCsvCell)
        .join(",");

      const rows = arizalar.map((a) =>
        [a.id, a.ism, a.telefon, a.xizmat, a.izoh, a.holat, a.yaratilgan]
          .map(escapeCsvCell)
          .join(",")
      );

      // UTF-8 BOM (\uFEFF) Excel'da o'zbekcha harflar to'g'ri ochilishi uchun
      const csvContent = "\uFEFF" + [header, ...rows].join("\r\n");

      res.writeHead(200, {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="arizalar.csv"',
      });
      res.end(csvContent);
      return;
    }

    return res.status(404).json({ ok: false, error: "Admin API yo‘li topilmadi." });
  }

  if (pathname === "/" || pathname === "/index.html") {
    serveHtmlFile(indexPath, req, res);
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Sahifa topilmadi.");
});

server.listen(PORT, "localhost", () => {
  console.log(`Balans Plus serveri ishga tushdi: http://localhost:${PORT}`);
});
