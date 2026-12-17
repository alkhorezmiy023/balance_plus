import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dbPath = path.join(__dirname, "arizalar.db");
const db = new DatabaseSync(dbPath);

export const RUHSAT_ETILGAN_HOLATLAR = ["yangi", "jarayonda", "mijoz", "rad"];

db.exec(`
  CREATE TABLE IF NOT EXISTS arizalar (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ism TEXT NOT NULL,
    telefon TEXT NOT NULL,
    xizmat TEXT NOT NULL DEFAULT '',
    izoh TEXT NOT NULL DEFAULT '',
    holat TEXT NOT NULL DEFAULT 'yangi',
    yaratilgan TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  )
`);

const insertArizaStmt = db.prepare(
  "INSERT INTO arizalar (ism, telefon, xizmat, izoh) VALUES (?, ?, ?, ?)"
);

const updateHolatStmt = db.prepare(
  "UPDATE arizalar SET holat = ? WHERE id = ?"
);

const deleteArizaStmt = db.prepare(
  "DELETE FROM arizalar WHERE id = ?"
);

const countByHolatStmt = db.prepare(
  "SELECT holat, COUNT(*) AS soni FROM arizalar GROUP BY holat"
);

export function saqlashAriza({ ism, telefon, xizmat, izoh }) {
  const result = insertArizaStmt.run(
    ism,
    telefon,
    xizmat || "",
    izoh || ""
  );
  return Number(result.lastInsertRowid);
}

export function olishArizalar({ qidiruv = "", holat = "" } = {}) {
  const conditions = [];
  const params = [];

  const q = typeof qidiruv === "string" ? qidiruv.trim() : "";
  if (q) {
    const pattern = `%${q}%`;
    conditions.push(
      "(ism LIKE ? OR telefon LIKE ? OR xizmat LIKE ? OR izoh LIKE ?)"
    );
    params.push(pattern, pattern, pattern, pattern);
  }

  const h = typeof holat === "string" ? holat.trim() : "";
  if (h && RUHSAT_ETILGAN_HOLATLAR.includes(h)) {
    conditions.push("holat = ?");
    params.push(h);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const sql = `SELECT id, ism, telefon, xizmat, izoh, holat, yaratilgan FROM arizalar ${whereClause} ORDER BY id DESC`;

  return db.prepare(sql).all(...params);
}

export function olishHolatlarSoni() {
  const hisob = {
    barchasi: 0,
    yangi: 0,
    jarayonda: 0,
    mijoz: 0,
    rad: 0,
  };

  for (const row of countByHolatStmt.all()) {
    const soni = Number(row.soni) || 0;
    hisob.barchasi += soni;
    if (Object.hasOwn(hisob, row.holat)) {
      hisob[row.holat] = soni;
    }
  }

  return hisob;
}

export function yangilashHolat(id, holat) {
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) {
    return false;
  }
  if (!RUHSAT_ETILGAN_HOLATLAR.includes(holat)) {
    return false;
  }
  const result = updateHolatStmt.run(holat, numId);
  return result.changes > 0;
}

export function ochirishAriza(id) {
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) {
    return false;
  }
  const result = deleteArizaStmt.run(numId);
  return result.changes > 0;
}

export default db;
