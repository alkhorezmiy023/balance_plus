import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const RUHSAT_ETILGAN_HOLATLAR = ["yangi", "jarayonda", "mijoz", "rad"];

const BLOB_PATH = "arizalar.json";
const MAX_BLOB_RETRIES = 10;

function isBlobEnabled() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
}

function emptyCounts() {
  return {
    barchasi: 0,
    yangi: 0,
    jarayonda: 0,
    mijoz: 0,
    rad: 0,
  };
}

function countItems(items) {
  const hisob = emptyCounts();
  for (const item of items) {
    hisob.barchasi += 1;
    if (Object.hasOwn(hisob, item.holat)) {
      hisob[item.holat] += 1;
    }
  }
  return hisob;
}

function filterAndSortItems(items, { qidiruv = "", holat = "" } = {}) {
  const q = typeof qidiruv === "string" ? qidiruv.trim().toLowerCase() : "";
  const h = typeof holat === "string" ? holat.trim() : "";

  return items
    .filter((item) => {
      if (h && RUHSAT_ETILGAN_HOLATLAR.includes(h) && item.holat !== h) {
        return false;
      }
      if (q) {
        const haystack = [item.ism, item.telefon, item.xizmat, item.izoh]
          .map((v) => String(v || "").toLowerCase())
          .join(" ");
        if (!haystack.includes(q)) {
          return false;
        }
      }
      return true;
    })
    .slice()
    .sort((a, b) => Number(b.id) - Number(a.id));
}

function formatLocalTimestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// --- Vercel Blob qatlami ---

async function readBlobStore() {
  const { get } = await import("@vercel/blob");
  const result = await get(BLOB_PATH, {
    access: "private",
    useCache: false,
  });

  if (!result || !result.stream) {
    return {
      store: { nextId: 1, items: [] },
      etag: null,
    };
  }

  const rawText = await new Response(result.stream).text();
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    parsed = { nextId: 1, items: [] };
  }

  const items = Array.isArray(parsed?.items) ? parsed.items : [];
  const nextId = Number.isInteger(parsed?.nextId) && parsed.nextId > 0
    ? parsed.nextId
    : items.reduce((max, it) => Math.max(max, Number(it.id) || 0), 0) + 1;

  return {
    store: { nextId, items },
    etag: result.blob?.etag || null,
  };
}

async function mutateBlobStore(mutator) {
  const { put, BlobPreconditionFailedError } = await import("@vercel/blob");

  for (let attempt = 1; attempt <= MAX_BLOB_RETRIES; attempt += 1) {
    const { store, etag } = await readBlobStore();
    const outcome = mutator(store);

    if (outcome?.skipWrite) {
      return outcome.result;
    }

    const json = JSON.stringify(store);
    const options = {
      access: "private",
      contentType: "application/json",
      addRandomSuffix: false,
      ...(etag ? { ifMatch: etag } : { allowOverwrite: false }),
    };

    try {
      await put(BLOB_PATH, json, options);
      return outcome?.result;
    } catch (err) {
      const isConflict =
        err instanceof BlobPreconditionFailedError ||
        err?.name === "BlobPreconditionFailedError";
      if (isConflict && attempt < MAX_BLOB_RETRIES) {
        await sleep(40 + Math.floor(Math.random() * 120));
        continue;
      }
      throw err;
    }
  }

  throw new Error("Blob yangilashda urinishlar soni tugadi.");
}

// --- Lokal SQLite qatlami (dinamik import) ---

let sqlitePromise = null;

async function getSqliteDb() {
  if (!sqlitePromise) {
    sqlitePromise = (async () => {
      const { DatabaseSync } = await import("node:sqlite");
      const dbPath = path.join(__dirname, "arizalar.db");
      const db = new DatabaseSync(dbPath);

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

      return {
        db,
        insertStmt: db.prepare(
          "INSERT INTO arizalar (ism, telefon, xizmat, izoh) VALUES (?, ?, ?, ?)"
        ),
        updateHolatStmt: db.prepare(
          "UPDATE arizalar SET holat = ? WHERE id = ?"
        ),
        deleteStmt: db.prepare("DELETE FROM arizalar WHERE id = ?"),
        countStmt: db.prepare(
          "SELECT holat, COUNT(*) AS soni FROM arizalar GROUP BY holat"
        ),
      };
    })();
  }
  return sqlitePromise;
}

// --- Eksport qilinadigan async API ---

export async function saqlashAriza({ ism, telefon, xizmat, izoh }) {
  if (isBlobEnabled()) {
    return mutateBlobStore((store) => {
      const id = store.nextId;
      store.nextId += 1;
      store.items.push({
        id,
        ism,
        telefon,
        xizmat: xizmat || "",
        izoh: izoh || "",
        holat: "yangi",
        yaratilgan: formatLocalTimestamp(),
      });
      return { result: id };
    });
  }

  const { insertStmt } = await getSqliteDb();
  const result = insertStmt.run(ism, telefon, xizmat || "", izoh || "");
  return Number(result.lastInsertRowid);
}

export async function olishArizalar({ qidiruv = "", holat = "" } = {}) {
  if (isBlobEnabled()) {
    const { store } = await readBlobStore();
    return filterAndSortItems(store.items, { qidiruv, holat });
  }

  const { db } = await getSqliteDb();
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

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const sql = `SELECT id, ism, telefon, xizmat, izoh, holat, yaratilgan FROM arizalar ${whereClause} ORDER BY id DESC`;

  return db.prepare(sql).all(...params);
}

export async function olishHolatlarSoni() {
  if (isBlobEnabled()) {
    const { store } = await readBlobStore();
    return countItems(store.items);
  }

  const { countStmt } = await getSqliteDb();
  const hisob = emptyCounts();
  for (const row of countStmt.all()) {
    const soni = Number(row.soni) || 0;
    hisob.barchasi += soni;
    if (Object.hasOwn(hisob, row.holat)) {
      hisob[row.holat] = soni;
    }
  }
  return hisob;
}

export async function yangilashHolat(id, holat) {
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) {
    return false;
  }
  if (!RUHSAT_ETILGAN_HOLATLAR.includes(holat)) {
    return false;
  }

  if (isBlobEnabled()) {
    return mutateBlobStore((store) => {
      const target = store.items.find((item) => Number(item.id) === numId);
      if (!target) {
        return { skipWrite: true, result: false };
      }
      target.holat = holat;
      return { result: true };
    });
  }

  const { updateHolatStmt } = await getSqliteDb();
  const result = updateHolatStmt.run(holat, numId);
  return result.changes > 0;
}

export async function ochirishAriza(id) {
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) {
    return false;
  }

  if (isBlobEnabled()) {
    return mutateBlobStore((store) => {
      const idx = store.items.findIndex((item) => Number(item.id) === numId);
      if (idx === -1) {
        return { skipWrite: true, result: false };
      }
      store.items.splice(idx, 1);
      return { result: true };
    });
  }

  const { deleteStmt } = await getSqliteDb();
  const result = deleteStmt.run(numId);
  return result.changes > 0;
}
