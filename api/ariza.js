import { saqlashAriza } from "../db.js";

const MAX_LENGTH = {
  ism: 80,
  telefon: 25,
  xizmat: 100,
  izoh: 500,
};

function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function sendJson(res, statusCode, payload) {
  if (typeof res.status === "function" && typeof res.json === "function") {
    return res.status(statusCode).json(payload);
  }
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader?.("Allow", "POST");
    return sendJson(res, 405, {
      ok: false,
      error: "Faqat POST so‘rovi qabul qilinadi.",
    });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return sendJson(res, 400, {
        ok: false,
        error: "Noto‘g‘ri JSON ma’lumot yuborildi.",
      });
    }
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return sendJson(res, 400, {
      ok: false,
      error: "Ariza ma’lumotlari topilmadi.",
    });
  }

  // Ko'rinmas tuzoq maydon (honeypot): botlar to'ldirsa, jim qaytamiz
  const trap = cleanText(body.website);
  if (trap.length > 0) {
    return sendJson(res, 200, {
      ok: true,
      message: "Arizangiz qabul qilindi.",
    });
  }

  const ism = cleanText(body.ism ?? body.name);
  const telefon = cleanText(body.telefon ?? body.phone);
  const xizmat = cleanText(body.xizmat ?? body.service);
  const izoh = cleanText(body.izoh ?? body.note);

  // Ism tekshiruvi
  if (ism.length < 2) {
    return sendJson(res, 400, {
      ok: false,
      error: "Ism kamida 2 ta belgidan iborat bo‘lishi kerak.",
    });
  }
  if (ism.length > MAX_LENGTH.ism) {
    return sendJson(res, 400, {
      ok: false,
      error: `Ism ${MAX_LENGTH.ism} ta belgidan oshmasligi kerak.`,
    });
  }

  // Telefon tekshiruvi
  const phoneAllowedChars = /^[+\d\s\-()]+$/;
  const phoneDigits = telefon.replace(/\D/g, "");
  if (
    !telefon ||
    telefon.length > MAX_LENGTH.telefon ||
    !phoneAllowedChars.test(telefon) ||
    phoneDigits.length < 7 ||
    phoneDigits.length > 15
  ) {
    return sendJson(res, 400, {
      ok: false,
      error: "Iltimos, telefon raqamingizni to‘g‘ri kiriting.",
    });
  }

  // Xizmat va izoh uzunlik cheklovi
  if (xizmat.length > MAX_LENGTH.xizmat) {
    return sendJson(res, 400, {
      ok: false,
      error: `Xizmat turi ${MAX_LENGTH.xizmat} ta belgidan oshmasligi kerak.`,
    });
  }
  if (izoh.length > MAX_LENGTH.izoh) {
    return sendJson(res, 400, {
      ok: false,
      error: `Izoh ${MAX_LENGTH.izoh} ta belgidan oshmasligi kerak.`,
    });
  }

  let arizaId;
  try {
    arizaId = await saqlashAriza({
      ism,
      telefon,
      xizmat: xizmat || "Ko‘rsatilmagan",
      izoh,
    });
  } catch {
    return sendJson(res, 500, {
      ok: false,
      error: "Arizani ma’lumotlar bazasiga saqlashda xatolik yuz berdi.",
    });
  }

  const botToken = process.env.BOT_TOKEN;
  const chatId = process.env.CHAT_ID;
  let telegramYuborildi = false;

  if (botToken && chatId) {
    const text = [
      `Yangi ariza #${arizaId}`,
      "",
      `Ism: ${ism}`,
      `Telefon: ${telefon}`,
      `Xizmat: ${xizmat || "Ko‘rsatilmagan"}`,
      `Izoh: ${izoh || "Yo‘q"}`,
    ].join("\n");

    try {
      const tgResponse = await fetch(
        `https://api.telegram.org/bot${botToken}/sendMessage`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            text,
          }),
        }
      );
      telegramYuborildi = tgResponse.ok;
    } catch {
      telegramYuborildi = false;
    }
  }

  return sendJson(res, 200, {
    ok: true,
    id: arizaId,
    telegramYuborildi,
    message: `Arizangiz (#${arizaId}) qabul qilindi. Tez orada bog‘lanamiz!`,
  });
}
