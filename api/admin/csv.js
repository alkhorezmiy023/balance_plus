import { olishArizalar } from "../../db.js";
import { getQueryParams, sendJson, tekshirAdminAuth } from "../../lib/admin-auth.js";

function escapeCsvCell(value) {
  const str = String(value ?? "");
  return `"${str.replace(/"/g, '""')}"`;
}

export default async function handler(req, res) {
  if (!tekshirAdminAuth(req, res)) return;

  if (req.method !== "GET") {
    return sendJson(res, 405, {
      ok: false,
      error: "Faqat GET so‘rovi ruxsat etilgan.",
    });
  }

  try {
    const query = getQueryParams(req);
    const qidiruv = typeof query.q === "string" ? query.q : "";
    const holat = typeof query.holat === "string" ? query.holat : "";

    const arizalar = await olishArizalar({ qidiruv, holat });

    const header = ["ID", "Ism", "Telefon", "Xizmat", "Izoh", "Holat", "Yaratilgan"]
      .map(escapeCsvCell)
      .join(",");

    const rows = arizalar.map((a) =>
      [a.id, a.ism, a.telefon, a.xizmat, a.izoh, a.holat, a.yaratilgan]
        .map(escapeCsvCell)
        .join(",")
    );

    const csvContent = "\uFEFF" + [header, ...rows].join("\r\n");

    res.writeHead(200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="arizalar.csv"',
    });
    res.end(csvContent);
  } catch {
    return sendJson(res, 500, {
      ok: false,
      error: "CSV eksport qilishda xatolik yuz berdi.",
    });
  }
}
