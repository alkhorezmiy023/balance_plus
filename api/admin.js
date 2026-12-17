import fs from "node:fs";
import path from "node:path";
import { tekshirAdminAuth } from "../lib/admin-auth.js";

const adminHtmlPath = path.join(process.cwd(), "views", "admin.html");

export default async function handler(req, res) {
  if (!tekshirAdminAuth(req, res)) return;

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Method Not Allowed");
    return;
  }

  try {
    const html = await fs.promises.readFile(adminHtmlPath, "utf8");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    res.end(html);
  } catch {
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Admin sahifasini o‘qib bo‘lmadi.");
  }
}
