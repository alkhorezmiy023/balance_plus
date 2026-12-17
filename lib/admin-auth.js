import crypto from "node:crypto";

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a), "utf8");
  const bufB = Buffer.from(String(b), "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function sendJson(res, statusCode, payload) {
  if (typeof res.status === "function" && typeof res.json === "function") {
    return res.status(statusCode).json(payload);
  }
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

export function parseJsonBody(req) {
  let body = req.body;
  if (typeof body === "string") {
    body = JSON.parse(body);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {};
  }
  return body;
}

export function getQueryParams(req) {
  if (req.query && typeof req.query === "object") {
    return req.query;
  }
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const params = {};
  for (const [k, v] of url.searchParams.entries()) {
    params[k] = v;
  }
  return params;
}

export function tekshirAdminAuth(req, res) {
  const adminParol = process.env.ADMIN_PAROL;
  if (!adminParol) {
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("ADMIN_PAROL muhit o‘zgaruvchisi sozlanmagan.");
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
