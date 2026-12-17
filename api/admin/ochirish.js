import { ochirishAriza, olishHolatlarSoni } from "../../db.js";
import {
  getQueryParams,
  parseJsonBody,
  sendJson,
  tekshirAdminAuth,
} from "../../lib/admin-auth.js";

export default async function handler(req, res) {
  if (!tekshirAdminAuth(req, res)) return;

  if (req.method !== "POST" && req.method !== "DELETE") {
    return sendJson(res, 405, {
      ok: false,
      error: "Faqat POST yoki DELETE so‘rovi ruxsat etilgan.",
    });
  }

  const query = getQueryParams(req);
  let id = Number(query.id);

  if ((!Number.isInteger(id) || id <= 0) && req.method === "POST") {
    try {
      const body = parseJsonBody(req);
      id = Number(body.id);
    } catch {
      return sendJson(res, 400, { ok: false, error: "Noto‘g‘ri JSON ma’lumot." });
    }
  }

  if (!Number.isInteger(id) || id <= 0) {
    return sendJson(res, 400, { ok: false, error: "Noto‘g‘ri ariza ID si." });
  }

  try {
    const ochirildi = await ochirishAriza(id);
    if (!ochirildi) {
      return sendJson(res, 404, { ok: false, error: "Ariza topilmadi." });
    }
    const hisob = await olishHolatlarSoni();
    return sendJson(res, 200, { ok: true, hisob });
  } catch {
    return sendJson(res, 500, {
      ok: false,
      error: "Arizani o‘chirishda xatolik yuz berdi.",
    });
  }
}
