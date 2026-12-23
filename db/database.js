const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { DatabaseSync } = require("node:sqlite");
const { MENU } = require("../data/menu");

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, keyHex] = storedHash.split(":");
  const keyBuf = Buffer.from(keyHex, "hex");
  const derived = crypto.scryptSync(String(password), salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

function createDatabase(dbPath) {
  const resolvedPath = dbPath || process.env.DB_PATH || path.join(__dirname, "..", "data", "kantin.db");
  if (resolvedPath !== ":memory:") {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec("PRAGMA foreign_keys = ON;");
  if (resolvedPath !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      nama TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      role_id INTEGER NOT NULL REFERENCES roles(id),
      aktif INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS login_attempts (
      key TEXT PRIMARY KEY,
      attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nama TEXT NOT NULL UNIQUE,
      urutan INTEGER NOT NULL DEFAULT 0,
      aktif INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sku TEXT NOT NULL UNIQUE,
      nama TEXT NOT NULL,
      category_id INTEGER NOT NULL REFERENCES categories(id),
      deskripsi TEXT NOT NULL DEFAULT '',
      foto TEXT NOT NULL DEFAULT '',
      harga_jual INTEGER NOT NULL,
      harga_modal INTEGER NOT NULL DEFAULT 0,
      aktif INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory (
      product_id INTEGER PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
      stok INTEGER NOT NULL DEFAULT 0,
      stok_minimum INTEGER NOT NULL DEFAULT 5,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id),
      perubahan INTEGER NOT NULL,
      stok_sebelum INTEGER NOT NULL,
      stok_sesudah INTEGER NOT NULL,
      jenis TEXT NOT NULL,
      alasan TEXT NOT NULL DEFAULT '',
      referensi TEXT NOT NULL DEFAULT '',
      user_id INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nama TEXT NOT NULL,
      catatan TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS discounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kode TEXT NOT NULL UNIQUE,
      nama TEXT NOT NULL,
      jenis TEXT NOT NULL CHECK(jenis IN ('persen', 'nominal')),
      nilai REAL NOT NULL,
      maks_nominal INTEGER NOT NULL DEFAULT 0,
      syarat_mahasiswa INTEGER NOT NULL DEFAULT 0,
      aktif INTEGER NOT NULL DEFAULT 1,
      mulai TEXT,
      selesai TEXT
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nomor_transaksi TEXT NOT NULL UNIQUE,
      nomor_antrean INTEGER NOT NULL DEFAULT 0,
      user_id INTEGER REFERENCES users(id),
      customer_id INTEGER REFERENCES customers(id),
      nama_pembeli TEXT NOT NULL,
      mahasiswa INTEGER NOT NULL DEFAULT 0,
      tipe_pesanan TEXT NOT NULL DEFAULT 'dine_in',
      catatan TEXT NOT NULL DEFAULT '',
      status_pembayaran TEXT NOT NULL DEFAULT 'paid',
      status_dapur TEXT NOT NULL DEFAULT 'baru',
      subtotal INTEGER NOT NULL,
      diskon INTEGER NOT NULL DEFAULT 0,
      pajak INTEGER NOT NULL DEFAULT 0,
      biaya_layanan INTEGER NOT NULL DEFAULT 0,
      total INTEGER NOT NULL,
      idempotency_key TEXT UNIQUE,
      alasan_batal TEXT NOT NULL DEFAULT '',
      waktu TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      nama_snapshot TEXT NOT NULL,
      harga_snapshot INTEGER NOT NULL,
      harga_modal_snapshot INTEGER NOT NULL DEFAULT 0,
      jumlah INTEGER NOT NULL,
      diskon_item INTEGER NOT NULL DEFAULT 0,
      total_item INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      metode TEXT NOT NULL,
      nominal INTEGER NOT NULL,
      uang_diterima INTEGER NOT NULL DEFAULT 0,
      kembalian INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      referensi TEXT NOT NULL DEFAULT '',
      verified_by INTEGER REFERENCES users(id),
      waktu TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kategori TEXT NOT NULL,
      nominal INTEGER NOT NULL,
      tanggal TEXT NOT NULL,
      keterangan TEXT NOT NULL DEFAULT '',
      user_id INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id),
      username TEXT NOT NULL DEFAULT 'sistem',
      aksi TEXT NOT NULL,
      objek TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
  `);

  require("./migrate")(db,resolvedPath);
  seedInitialData(db);
  if (!db.prepare("SELECT 1 FROM users JOIN roles ON roles.id=role_id WHERE aktif AND roles.name='owner'").get()) {
    const password=process.env.OWNER_PASSWORD;
    if (!password || password.length<12) {
      db.close();
      throw new Error("Atur OWNER_PASSWORD minimal 12 karakter untuk membuat akun pemilik.");
    }
    db.prepare("INSERT INTO users(username,nama,password_hash,role_id,created_at) SELECT ?,?,?,id,? FROM roles WHERE name='owner'")
      .run(process.env.OWNER_USERNAME || "pemilik","Pemilik",hashPassword(password),new Date().toISOString());
  }
  return db;
}

function seedInitialData(db) {
  const now = new Date().toISOString();

  const roleCount = db.prepare("SELECT COUNT(*) AS c FROM roles").get().c;
  if (roleCount === 0) {
    const insRole = db.prepare("INSERT INTO roles (name, description) VALUES (?, ?)");
    insRole.run("owner", "Pemilik / Admin dengan akses penuh seluruh modul");
    insRole.run("kasir", "Kasir POS untuk transaksi, pembayaran, struk, dan pemantauan pesanan");
    insRole.run("dapur", "Staf dapur untuk memantau dan memperbarui status persiapan pesanan");
  }

  const catCount = db.prepare("SELECT COUNT(*) AS c FROM categories").get().c;
  if (catCount === 0) {
    const insCat = db.prepare("INSERT INTO categories (nama, urutan, aktif) VALUES (?, ?, 1)");
    insCat.run("Makanan", 1);
    insCat.run("Minuman", 2);
    insCat.run("Camilan", 3);
  }

  const prodCount = db.prepare("SELECT COUNT(*) AS c FROM products").get().c;
  if (prodCount === 0) {
    const getCatId = (nama) => db.prepare("SELECT id FROM categories WHERE nama = ?").get(nama).id;
    const insProd = db.prepare(
      "INSERT INTO products (id, sku, nama, category_id, deskripsi, foto, harga_jual, harga_modal, aktif, created_at, updated_at) VALUES (?, ?, ?, ?, ?, '', ?, ?, 1, ?, ?)"
    );
    const insInv = db.prepare(
      "INSERT INTO inventory (product_id, stok, stok_minimum, updated_at) VALUES (?, ?, ?, ?)"
    );
    const insMove = db.prepare(
      "INSERT INTO stock_movements (product_id, perubahan, stok_sebelum, stok_sesudah, jenis, alasan, referensi, user_id, created_at) VALUES (?, ?, 0, ?, 'initial', 'Stok awal sistem', 'INIT', NULL, ?)"
    );

    for (const item of MENU) {
      const sku = `KR-${String(item.id).padStart(3, "0")}`;
      const modal = 0;
      const catId = getCatId(item.kategori);
      insProd.run(item.id, sku, item.nama, catId, `${item.nama} khas Kantin Reyhan`, item.harga, modal, now, now);
      insInv.run(item.id, 50, 5, now);
      insMove.run(item.id, 50, 50, now);
    }
  }

  const discCount = db.prepare("SELECT COUNT(*) AS c FROM discounts").get().c;
  if (discCount === 0) {
    db.prepare(
      "INSERT INTO discounts (kode, nama, jenis, nilai, maks_nominal, syarat_mahasiswa, aktif) VALUES (?, ?, ?, ?, ?, ?, 1)"
    ).run("UMM10", "Diskon Mahasiswa UMM 10%", "persen", 10, 10000, 1);
  }

  const defaultSettings = {
    nama_kantin: process.env.NAMA_KANTIN || "Kantin Reyhan",
    alamat_kantin: "Area Kantin Kampus UMM",
    kontak: "", jam: Array(7).fill("00:00-24:00").join(","), libur: "", jeda:"false",
    reservasi:"15", batas_menit:"0", metode:"tunai",
    mata_uang: "IDR",
    pajak_aktif: "true",
    pajak_persen: "10",
    pajak_dasar: "setelah_diskon",
    pajak_pembulatan: "round",
    biaya_layanan: "2000",
    diskon_mahasiswa_aktif: "true",
    diskon_mahasiswa_persen: "10",
    diskon_mahasiswa_maks: "10000",
    izinkan_stok_negatif: "false",
    format_nomor_struk: "KR",
  };

  const insSet = db.prepare("INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)");
  for (const [k, v] of Object.entries(defaultSettings)) {
    insSet.run(k, v, now);
  }
}

module.exports = { createDatabase, hashPassword, verifyPassword };
