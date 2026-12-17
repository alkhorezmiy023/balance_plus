import { olishArizalar, olishHolatlarSoni } from "../../db.js";
import { getQueryParams, sendJson, tekshirAdminAuth } from "../../lib/admin-auth.js";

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

    const [arizalar, hisob] = await Promise.all([
      olishArizalar({ qidiruv, holat }),
      olishHolatlarSoni(),
    ]);

    return sendJson(res, 200, { ok: true, arizalar, hisob });
  } catch {
    return sendJson(res, 500, {
      ok: false,
      error: "Arizalarni o‘qishda xatolik yuz berdi.",
    });
  }
}
