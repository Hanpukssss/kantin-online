const { logActivity } = require("./auth");

class AppError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function withTransaction(db, fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const res = fn();
    db.exec("COMMIT");
    return res;
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // Abaikan error rollback
    }
    throw err;
  }
}

function getSettingsMap(db) {
  const rows = db.prepare("SELECT key, value FROM settings").all();
  const map = {};
  for (const r of rows) map[r.key] = r.value;
  return map;
}

function adjustStockAtomic(db, productId, { jenis, jumlah, alasan = "", referensi = "" }, actorUser) {
  const allowed = ["masuk", "penyesuaian", "rusak"];
  if (!allowed.includes(jenis)) {
    throw new AppError("Jenis pergerakan stok harus masuk, penyesuaian, atau rusak.", 400);
  }
  const qty = Number(jumlah);
  if (!Number.isInteger(qty) || qty === 0) {
    throw new AppError("Jumlah perubahan stok harus berupa bilangan bulat selain 0.", 400);
  }

  return withTransaction(db, () => {
    const prod = db
      .prepare(
        `SELECT p.id, p.nama, COALESCE(i.stok, 0) AS stok
         FROM products p LEFT JOIN inventory i ON i.product_id = p.id WHERE p.id = ?`
      )
      .get(Number(productId));
    if (!prod) throw new AppError("Produk tidak ditemukan.", 404);

    let delta = qty;
    if (jenis === "masuk") delta = Math.abs(qty);
    if (jenis === "rusak") delta = -Math.abs(qty);

    const nextStok = prod.stok + delta;
    if(!String(alasan).trim() || !Number.isSafeInteger(nextStok) || nextStok < held(db,prod.id))
      throw new AppError("Isi alasan dan pastikan stok mencukupi reservasi.");
    const nowIso = new Date().toISOString();
    db.prepare(
      `INSERT INTO inventory (product_id, stok, stok_minimum, updated_at)
       VALUES (?, ?, 5, ?)
       ON CONFLICT(product_id) DO UPDATE SET stok = excluded.stok, updated_at = excluded.updated_at`
    ).run(prod.id, nextStok, nowIso);

    db.prepare(
      `INSERT INTO stock_movements (product_id, perubahan, stok_sebelum, stok_sesudah, jenis, alasan, referensi, user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(prod.id, delta, prod.stok, nextStok, jenis, String(alasan || "").trim(), String(referensi || "MANUAL").trim(), actorUser.id, nowIso);

    logActivity(
      db,
      actorUser,
      "ubah_stok",
      `product:${prod.id}`,
      `${prod.nama}: ${prod.stok} -> ${nextStok} (${jenis}) ${alasan}`
    );

    return { product_id: prod.id, nama: prod.nama, stok_sebelum: prod.stok, stok_sesudah: nextStok };
  });
}


const {held}=require("./operations");
module.exports={AppError,withTransaction,getSettingsMap,adjustStockAtomic};
