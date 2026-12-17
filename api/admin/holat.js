import {
  RUHSAT_ETILGAN_HOLATLAR,
  olishHolatlarSoni,
  yangilashHolat,
} from "../../db.js";
import { parseJsonBody, sendJson, tekshirAdminAuth } from "../../lib/admin-auth.js";

export default async function handler(req, res) {
  if (!tekshirAdminAuth(req, res)) return;

  if (req.method !== "POST" && req.method !== "PATCH") {
    return sendJson(res, 405, {
      ok: false,
      error: "Faqat POST yoki PATCH so‘rovi ruxsat etilgan.",
    });
  }

  let body;
  try {
    body = parseJsonBody(req);
  } catch {
    return sendJson(res, 400, { ok: false, error: "Noto‘g‘ri JSON ma’lumot." });
  }

  const id = Number(body.id);
  const holat = typeof body.holat === "string" ? body.holat.trim() : "";

  if (!Number.isInteger(id) || id <= 0 || !RUHSAT_ETILGAN_HOLATLAR.includes(holat)) {
    return sendJson(res, 400, { ok: false, error: "Noto‘g‘ri ID yoki holat." });
  }

  try {
    const yangilandi = await yangilashHolat(id, holat);
    if (!yangilandi) {
      return sendJson(res, 404, { ok: false, error: "Ariza topilmadi." });
    }
    const hisob = await olishHolatlarSoni();
    return sendJson(res, 200, { ok: true, hisob });
  } catch {
    return sendJson(res, 500, {
      ok: false,
      error: "Holatni yangilashda xatolik yuz berdi.",
    });
  }
}
