const {hours,cleanup,wib,validateSettings}=require("./lib/operations");
const {reports,buildReportData}=require("./lib/report");
const path = require("path");
const express = require("express");
const { createDatabase, hashPassword, verifyPassword } = require("./db/database");
const { normalizeConfig } = require("./lib/hitung");
const {
  attachUser,
  requireRole,
  logActivity,
  checkLoginLimit,
  recordFailedLogin,
  clearLoginAttempts,
  createSession,
  deleteSession,
  setSessionCookie,
  clearSessionCookie,
} = require("./lib/auth");
const {
  AppError,
  getSettingsMap,
  adjustStockAtomic,
} = require("./lib/pos-service");

function createApp(options = {}) {
  const dbPath = options.dbPath || process.env.DB_PATH;
  const db = createDatabase(dbPath);
  const app = express();

  app.disable("x-powered-by");
  if(process.env.TRUST_PROXY==="1") app.set("trust proxy",1);
  let counts=new Map(), reset=0,lastCleanup=0;
  app.use((req,res,next)=>{
    res.set("Referrer-Policy","no-referrer");
    res.set("Cache-Control","no-store");
    if(process.env.NODE_ENV==="production"&&!req.secure) return res.status(403).json({error:"Gunakan HTTPS."});
    if(req.method!=="GET" && req.get("origin") && req.get("origin")!==req.protocol+"://"+req.get("host"))
      return res.status(403).json({error:"Asal permintaan berbeda."});
    if(req.get("Sec-Fetch-Site")==="cross-site" && req.method!=="GET") return res.sendStatus(403);
    if(Date.now()>reset){counts.clear();reset=Date.now()+60000;}
    const key=req.ip+(req.path==="/api/auth/login"?"login":"");
    counts.set(key,(counts.get(key)||0)+1);
    if(counts.get(key)>(req.path==="/api/auth/login"?30:1200)) return res.status(429).json({error:"Tunggu satu menit dan coba lagi."});
    if(req.path.startsWith("/api/")){
      if(Date.now()-lastCleanup>60000){cleanup(db);lastCleanup=Date.now();}
      else db.prepare("UPDATE orders SET status_pembayaran='expired' WHERE status_pembayaran='pending' AND batas<=?").run(new Date().toISOString());
    }
    next();
  });
  app.use(express.json({limit:"256kb",type:req=>req.path!=="/api/admin/restore"&&req.is("application/json")}));

  app.use(attachUser(db));
  app.get(["/laporan.html","/admin.html"],requireRole("owner"),(req,res,next)=>req.path==="/laporan.html"?res.redirect("/admin.html#laporan"):next());
  app.get("/pos.html",requireRole("owner","kasir"),(req,res,next)=>next());
  app.get("/dapur.html",requireRole("owner","dapur","kasir"),(req,res,next)=>next());
  app.use(express.static(path.join(__dirname, "public")));

  const wrap = (fn) => (req, res, next) => {
    try {
      const result = fn(req, res, next);
      if (result && typeof result.catch === "function") result.catch(next);
    } catch (err) {
      next(err);
    }
  };

  // ==================== INFO & MENU PUBLIK ====================
  app.get(
    "/api/info",
    wrap((req, res) => {
      const settings = getSettingsMap(db);
      const cfg = normalizeConfig(settings);
      res.json({
        nama_kantin: settings.nama_kantin || process.env.NAMA_KANTIN || "Kantin Reyhan",
        alamat_kantin: settings.alamat_kantin || "",
        mata_uang: settings.mata_uang || "IDR",
        versi: require("./package.json").version,
        konfigurasi: cfg, ...hours(settings),
      });
    })
  );

  app.get(
    "/api/menu",
    wrap((req, res) => {
      const rows = db
        .prepare(
          `SELECT p.id, p.alergen, p.nama, c.nama AS kategori, p.deskripsi,
                  p.foto, p.harga_jual AS harga,
                  i.stok-coalesce((SELECT sum(jumlah) FROM orders o JOIN order_items l ON o.id=l.order_id WHERE l.product_id=p.id AND o.status_pembayaran='pending' AND o.batas>strftime('%Y-%m-%dT%H:%M:%fZ','now')),0) AS stok
           FROM products p
           JOIN categories c ON c.id = p.category_id
           LEFT JOIN inventory i ON i.product_id = p.id
           WHERE p.aktif = 1 AND c.aktif = 1
           ORDER BY c.urutan ASC,p.urutan,p.id ASC`
        )
        .all();
      res.json(rows);
    })
  );

  app.get(
    "/api/categories/public",
    wrap((req, res) => {
      const rows = db.prepare("SELECT id, nama, urutan FROM categories WHERE aktif = 1 ORDER BY urutan ASC, id ASC").all();
      res.json(rows);
    })
  );

  // ==================== AUTENTIKASI ====================
  app.get("/api/auth/me", (req, res) => {
    res.json({ user: req.user || null });
  });

  app.post(
    "/api/auth/login",
    wrap((req, res) => {
      const { username, password } = req.body || {};
      const cleanUser = String(username || "").trim();
      const rawPass = String(password || "");
      if (!cleanUser || !rawPass) {
        return res.status(400).json({ error: "Username dan password wajib diisi." });
      }

      const limitKey = `${cleanUser.toLowerCase()}@${req.ip || "local"}`;
      const limitCheck = checkLoginLimit(db, limitKey);
      if (limitCheck.blocked) {
        return res.status(429).json({
          error: `Terlalu banyak percobaan login gagal. Coba lagi dalam ${limitCheck.waitSec} detik.`,
        });
      }

      const userRow = db
        .prepare(
          `SELECT u.*, r.name AS role
           FROM users u JOIN roles r ON r.id = u.role_id
           WHERE u.username = ?`
        )
        .get(cleanUser);

      if (!userRow || !verifyPassword(rawPass, userRow.password_hash)) {
        const failInfo = recordFailedLogin(db, limitKey);
        if (failInfo.lockedUntil) {
          return res.status(429).json({ error: "Terlalu banyak percobaan login gagal. Akun dikunci sementara 5 menit." });
        }
        return res.status(401).json({ error: "Username atau password salah." });
      }

      if (!userRow.aktif) {
        return res.status(403).json({ error: "Akun ini sedang dinonaktifkan. Hubungi admin." });
      }

      clearLoginAttempts(db, limitKey);
      const { token } = createSession(db, userRow.id);
      setSessionCookie(res, token);

      const safeUser = {
        id: userRow.id,
        username: userRow.username,
        nama: userRow.nama,
        email: userRow.email,
        role: userRow.role,
      };
      logActivity(db, safeUser, "login", `user:${safeUser.username}`, "Login berhasil");
      res.json({ user: safeUser });
    })
  );

  app.post(
    "/api/auth/logout",
    wrap((req, res) => {
      if (req.user) {
        logActivity(db, req.user, "logout", `user:${req.user.username}`, "Logout");
      }
      deleteSession(db, req.sessionToken);
      clearSessionCookie(res);
      res.json({ ok: true });
    })
  );

  // ==================== PESANAN & TRANSAKSI ====================
  require("./lib/orders")(app,db);
  app.get(
    "/api/orders",
    requireRole("owner", "kasir"),
    wrap((req, res) => {
      const { q = "", status = "", metode = "", dari = "", sampai = "", page = "1", limit = "20" } = req.query;
      const conds = [];
      const params = [];

      if (q) {
        conds.push("(o.nomor_transaksi LIKE ? OR o.nama_pembeli LIKE ?)");
        params.push(`%${q}%`, `%${q}%`);
      }
      if (status) {
        conds.push("o.status_pembayaran = ?");
        params.push(status);
      }
      if (metode) {
        conds.push("p.metode = ?");
        params.push(metode);
      }
      if (dari) {
        conds.push("date(o.waktu,'+7 hours') >= ?");
        params.push(dari);
      }
      if (sampai) {
        conds.push("date(o.waktu,'+7 hours') <= ?");
        params.push(sampai);
      }

      const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
      const pg = Math.max(1, parseInt(page, 10) || 1);
      const lim = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
      const offset = (pg - 1) * lim;

      const totalRow = db
        .prepare(
          `SELECT COUNT(DISTINCT o.id) AS total
           FROM orders o
           LEFT JOIN payments p ON p.order_id = o.id
           ${where}`
        )
        .get(...params);

      const rows = db
        .prepare(
          `SELECT o.id,o.nomor_transaksi,o.nomor_antrean,o.status_pembayaran,o.status_dapur,o.waktu,o.total,o.nama_pembeli,o.batas,o.kanal,o.rekonsiliasi,u.nama AS nama_kasir, p.metode, p.uang_diterima, p.kembalian, p.referensi
           FROM orders o
           LEFT JOIN users u ON u.id = o.user_id
           LEFT JOIN payments p ON p.order_id = o.id
           ${where}
           GROUP BY o.id
           ORDER BY o.id DESC
           LIMIT ? OFFSET ?`
        )
        .all(...params, lim, offset);

      res.json({
        data: rows,
        pagination: {
          page: pg,
          limit: lim,
          total: totalRow ? totalRow.total : 0,
          total_pages: Math.max(1, Math.ceil((totalRow ? totalRow.total : 0) / lim)),
        },
      });
    })
  );

  reports(app,db);
  app.get(
    "/api/dashboard",
    requireRole("owner"),
    wrap((req, res) => {
      const today = wib().slice(0, 10);
      const { dari = "", sampai = "" } = req.query;
      const todayReport = buildReportData(db, { dari: today, sampai: today });
      const rangeReport = buildReportData(db, { dari, sampai });

      const lowStock = db
        .prepare(
          `SELECT p.id, p.sku, p.nama, i.stok-coalesce((SELECT sum(jumlah) FROM orders o JOIN order_items l ON o.id=l.order_id WHERE l.product_id=p.id AND o.status_pembayaran='pending' AND o.batas IS NOT NULL),0) AS tersedia,i.stok_minimum
           FROM products p
           JOIN inventory i ON i.product_id = p.id
           WHERE p.aktif = 1 AND tersedia <= i.stok_minimum
           ORDER BY i.stok ASC`
        )
        .all();

      const recentOrders = db
        .prepare(
          `SELECT o.id, o.nomor_transaksi, o.nama_pembeli, o.total, o.status_pembayaran, o.waktu,
                  COALESCE(p.metode, '-') AS metode
           FROM orders o
           LEFT JOIN payments p ON p.order_id = o.id
           ORDER BY o.id DESC
           LIMIT 8`
        )
        .all();

      res.json({
        hari_ini: todayReport,
        rentang: rangeReport,
        stok_menipis: lowStock.map(p=>({...p,stok:p.tersedia})),
        transaksi_terbaru: recentOrders,
      });
    })
  );

  // ==================== ADMIN: KATEGORI & PRODUK ====================
  app.get(
    "/api/admin/categories",
    requireRole("owner"),
    wrap((req, res) => {
      const rows = db.prepare("SELECT * FROM categories ORDER BY urutan ASC, id ASC").all();
      res.json(rows);
    })
  );

  app.post(
    "/api/admin/categories",
    requireRole("owner"),
    wrap((req, res) => {
      const { nama, urutan = 0, aktif = true } = req.body || {};
      const cleanName = String(nama || "").trim();
      if (!cleanName) return res.status(400).json({ error: "Nama kategori wajib diisi." });

      const info = db
        .prepare("INSERT INTO categories (nama, urutan, aktif) VALUES (?, ?, ?)")
        .run(cleanName, Number(urutan) || 0, aktif ? 1 : 0);
      logActivity(db, req.user, "tambah_kategori", `category:${info.lastInsertRowid}`, cleanName);
      res.status(201).json(db.prepare("SELECT * FROM categories WHERE id = ?").get(info.lastInsertRowid));
    })
  );

  app.put(
    "/api/admin/categories/:id",
    requireRole("owner"),
    wrap((req, res) => {
      const id = Number(req.params.id);
      const existing = db.prepare("SELECT * FROM categories WHERE id = ?").get(id);
      if (!existing) return res.status(404).json({ error: "Kategori tidak ditemukan." });

      const { nama, urutan, aktif } = req.body || {};
      const cleanName = nama !== undefined ? String(nama).trim() : existing.nama;
      if (!cleanName) return res.status(400).json({ error: "Nama kategori tidak boleh kosong." });

      db.prepare("UPDATE categories SET nama = ?, urutan = ?, aktif = ? WHERE id = ?").run(
        cleanName,
        urutan !== undefined ? Number(urutan) || 0 : existing.urutan,
        aktif !== undefined ? (aktif ? 1 : 0) : existing.aktif,
        id
      );
      logActivity(db, req.user, "ubah_kategori", `category:${id}`, cleanName);
      res.json(db.prepare("SELECT * FROM categories WHERE id = ?").get(id));
    })
  );

  app.get(
    "/api/admin/products",
    requireRole("owner"),
    wrap((req, res) => {
      const rows = db
        .prepare(
          `SELECT p.*,i.stok fisik, c.nama AS kategori, i.stok-coalesce((SELECT sum(jumlah) FROM orders o JOIN order_items l ON o.id=l.order_id WHERE l.product_id=p.id AND o.status_pembayaran='pending' AND o.batas>strftime('%Y-%m-%dT%H:%M:%fZ','now')),0) AS stok, i.stok_minimum
           FROM products p
           JOIN categories c ON c.id = p.category_id
           LEFT JOIN inventory i ON i.product_id = p.id
           ORDER BY p.id ASC`
        )
        .all();
      res.json(rows);
    })
  );

  app.post(
    "/api/admin/products",
    requireRole("owner"),
    wrap((req, res) => {
      const {
        sku,
        nama,
        category_id,
        deskripsi = "",
        foto = "",
        harga_jual,
        harga_modal = 0,
        stok_awal = 0,
        stok_minimum = 5,
        aktif = true,
      } = req.body || {};

      const cleanName = String(nama || "").trim();
      const cleanSku = String(sku || "").trim();
      const sellPrice = Math.round(Number(harga_jual));
      const costPrice = Math.max(0, Math.round(Number(harga_modal) || 0));

      if (!cleanName || !cleanSku || !Number.isSafeInteger(sellPrice) || sellPrice < 0 || sellPrice>1e9 || !Number.isSafeInteger(costPrice)) {
        return res.status(400).json({ error: "SKU, nama produk, dan harga jual wajib diisi dengan benar." });
      }
      const cat = db.prepare("SELECT id FROM categories WHERE id = ?").get(Number(category_id));
      if (!cat) return res.status(400).json({ error: "Kategori tidak ditemukan." });

      const now = new Date().toISOString();
      const info = db
        .prepare(
          `INSERT INTO products (sku, nama, category_id, deskripsi, foto, harga_jual, harga_modal, aktif, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          cleanSku,
          cleanName,
          cat.id,
          String(deskripsi || "").trim(),
          String(foto || "").trim(),
          sellPrice,
          costPrice,
          aktif ? 1 : 0,
          now,
          now
        );

      const pid = Number(info.lastInsertRowid);
      db.prepare("UPDATE products SET alergen=?,urutan=? WHERE id=?").run(String(req.body.alergen||""),Number(req.body.urutan)||0,pid);
      const initStok = Math.max(0, Math.round(Number(stok_awal) || 0));
      const minStok = Math.max(0, Math.round(Number(stok_minimum) || 0));

      db.prepare("INSERT INTO inventory (product_id, stok, stok_minimum, updated_at) VALUES (?, ?, ?, ?)").run(
        pid,
        initStok,
        minStok,
        now
      );
      if (initStok > 0) {
        db.prepare(
          `INSERT INTO stock_movements (product_id, perubahan, stok_sebelum, stok_sesudah, jenis, alasan, referensi, user_id, created_at)
           VALUES (?, ?, 0, ?, 'initial', 'Stok awal produk baru', ?, ?, ?)`
        ).run(pid, initStok, initStok, cleanSku, req.user.id, now);
      }

      logActivity(db, req.user, "tambah_produk", `product:${pid}`, `${cleanSku} - ${cleanName} (${sellPrice})`);
      res.status(201).json(db.prepare("SELECT * FROM products WHERE id = ?").get(pid));
    })
  );

  app.put(
    "/api/admin/products/:id",
    requireRole("owner"),
    wrap((req, res) => {
      const pid = Number(req.params.id);
      const existing = db.prepare("SELECT * FROM products WHERE id = ?").get(pid);
      if (!existing) return res.status(404).json({ error: "Produk tidak ditemukan." });

      const { sku, nama, category_id, deskripsi, foto, harga_jual, harga_modal, stok_minimum, aktif } = req.body || {};
      const cleanName = nama !== undefined ? String(nama).trim() : existing.nama;
      const cleanSku = sku !== undefined ? String(sku).trim() : existing.sku;
      const sellPrice = harga_jual !== undefined ? Math.round(Number(harga_jual)) : existing.harga_jual;
      const costPrice = harga_modal !== undefined ? Math.max(0, Math.round(Number(harga_modal))) : existing.harga_modal;
      const catId = category_id !== undefined ? Number(category_id) : existing.category_id;

      if (!cleanName || !cleanSku || !Number.isSafeInteger(sellPrice) || sellPrice < 0 || sellPrice>1e9 || !Number.isSafeInteger(costPrice)) {
        return res.status(400).json({ error: "Data produk tidak valid." });
      }

      const now = new Date().toISOString();
      db.prepare(
        `UPDATE products
         SET sku = ?, nama = ?, category_id = ?, deskripsi = ?, foto = ?, harga_jual = ?, harga_modal = ?, aktif = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        cleanSku,
        cleanName,
        catId,
        deskripsi !== undefined ? String(deskripsi).trim() : existing.deskripsi,
        foto !== undefined ? String(foto).trim() : existing.foto,
        sellPrice,
        costPrice,
        aktif !== undefined ? (aktif ? 1 : 0) : existing.aktif,
        now,
        pid
      );

      db.prepare("UPDATE products SET alergen=?,urutan=? WHERE id=?").run(String(req.body.alergen??existing.alergen),Number(req.body.urutan??existing.urutan)||0,pid);
      if (stok_minimum !== undefined) {
        db.prepare("UPDATE inventory SET stok_minimum = ?, updated_at = ? WHERE product_id = ?").run(
          Math.max(0, Math.round(Number(stok_minimum))),
          now,
          pid
        );
      }

      logActivity(
        db,
        req.user,
        "ubah_produk",
        `product:${pid}`,
        `${cleanName}: harga ${existing.harga_jual} -> ${sellPrice}, aktif=${aktif !== undefined ? aktif : existing.aktif}`
      );
      res.json(db.prepare("SELECT * FROM products WHERE id = ?").get(pid));
    })
  );

  // ==================== ADMIN: STOK & PERGERAKAN STOK ====================
  app.get(
    "/api/admin/stock-movements",
    requireRole("owner"),
    wrap((req, res) => {
      const rows = db
        .prepare(
          `SELECT sm.*, p.nama AS nama_produk, p.sku, COALESCE(u.nama, 'Sistem') AS nama_pengguna
           FROM stock_movements sm
           JOIN products p ON p.id = sm.product_id
           LEFT JOIN users u ON u.id = sm.user_id
           ORDER BY sm.id DESC
           LIMIT 100`
        )
        .all();
      res.json(rows);
    })
  );

  app.post(
    "/api/admin/products/:id/stock",
    requireRole("owner"),
    wrap((req, res) => {
      const result = adjustStockAtomic(db, req.params.id, req.body || {}, req.user);
      res.json(result);
    })
  );

  // ==================== ADMIN: PENGELUARAN ====================
  app.get(
    "/api/admin/expenses",
    requireRole("owner"),
    wrap((req, res) => {
      const rows = db
        .prepare(
          `SELECT e.*, COALESCE(u.nama, '-') AS pencatat
           FROM expenses e LEFT JOIN users u ON u.id = e.user_id
           ORDER BY e.tanggal DESC, e.id DESC`
        )
        .all();
      res.json(rows);
    })
  );

  app.post(
    "/api/admin/expenses",
    requireRole("owner"),
    wrap((req, res) => {
      const { kategori, nominal, tanggal, keterangan = "" } = req.body || {};
      const cleanKat = String(kategori || "").trim();
      const amount = Math.round(Number(nominal));
      const cleanDate = String(tanggal || wib().slice(0, 10)).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate) || !cleanKat || !Number.isSafeInteger(amount) || amount <= 0) {
        return res.status(400).json({ error: "Kategori dan nominal pengeluaran wajib diisi." });
      }
      const now = new Date().toISOString();
      const info = db
        .prepare("INSERT INTO expenses (kategori, nominal, tanggal, keterangan, user_id, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(cleanKat, amount, cleanDate, String(keterangan || "").trim(), req.user.id, now);
      logActivity(db, req.user, "tambah_pengeluaran", `expense:${info.lastInsertRowid}`, `${cleanKat}: ${amount}`);
      res.status(201).json(db.prepare("SELECT * FROM expenses WHERE id = ?").get(info.lastInsertRowid));
    })
  );

  app.put("/api/admin/expenses/:id",requireRole("owner"),(req,res)=>{
    const id=Number(req.params.id);
    const before=db.prepare("SELECT * FROM expenses WHERE id=?").get(id);
    if(!before)throw new AppError("Pengeluaran tidak ditemukan.",404);
    const {kategori,nominal,tanggal,keterangan}=req.body;
    if(!String(kategori||'').trim()||!Number.isSafeInteger(nominal)||nominal<=0||!/^\d{4}-\d{2}-\d{2}$/.test(tanggal))
      throw new AppError("Periksa data pengeluaran.");
    require("./lib/pos-service").withTransaction(db,()=>{
      db.prepare("UPDATE expenses SET kategori=?,nominal=?,tanggal=?,keterangan=?,user_id=? WHERE id=?")
        .run(String(kategori),nominal,tanggal,String(keterangan||''),req.user.id,id);
      logActivity(db,req.user,"koreksi_pengeluaran","expense:"+id,JSON.stringify({before,after:{kategori,nominal,tanggal,keterangan}}));
    });
    res.json({ok:true});
  });

  app.delete(
    "/api/admin/expenses/:id",
    requireRole("owner"),
    wrap((req, res) => {
      const id = Number(req.params.id);
      const existing = db.prepare("SELECT * FROM expenses WHERE id = ?").get(id);
      if (!existing) return res.status(404).json({ error: "Pengeluaran tidak ditemukan." });
      db.prepare("DELETE FROM expenses WHERE id = ?").run(id);
      logActivity(db, req.user, "hapus_pengeluaran", `expense:${id}`, JSON.stringify(existing));
      res.json({ ok: true });
    })
  );

  // ==================== ADMIN: PENGGUNA & ROLE ====================
  app.get(
    "/api/admin/roles",
    requireRole("owner"),
    wrap((req, res) => {
      res.json(db.prepare("SELECT * FROM roles ORDER BY id ASC").all());
    })
  );

  app.get(
    "/api/admin/users",
    requireRole("owner"),
    wrap((req, res) => {
      const rows = db
        .prepare(
          `SELECT u.id, u.username, u.nama, u.email, u.aktif, u.created_at, r.id AS role_id, r.name AS role
           FROM users u JOIN roles r ON r.id = u.role_id
           ORDER BY u.id ASC`
        )
        .all();
      res.json(rows);
    })
  );

  app.post(
    "/api/admin/users",
    requireRole("owner"),
    wrap((req, res) => {
      const { username, nama, email = "", password, role } = req.body || {};
      const cleanUser = String(username || "").trim();
      const cleanName = String(nama || "").trim();
      const rawPass = String(password || "");
      if (!cleanUser || !cleanName || rawPass.length < 12) {
        return res.status(400).json({ error: "Username, nama, dan password (minimal 12 karakter) wajib diisi." });
      }
      const roleRow = db.prepare("SELECT id, name FROM roles WHERE name = ?").get(String(role || ""));
      if (!roleRow) return res.status(400).json({ error: "Role tidak valid." });

      const now = new Date().toISOString();
      const info = db
        .prepare(
          "INSERT INTO users (username, nama, email, password_hash, role_id, aktif, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)"
        )
        .run(cleanUser, cleanName, String(email || "").trim(), hashPassword(rawPass), roleRow.id, now);

      logActivity(db, req.user, "tambah_pengguna", `user:${cleanUser}`, `Role=${roleRow.name}`);
      res.status(201).json({
        id: Number(info.lastInsertRowid),
        username: cleanUser,
        nama: cleanName,
        email: String(email || "").trim(),
        role: roleRow.name,
        aktif: 1,
      });
    })
  );

  app.put(
    "/api/admin/users/:id",
    requireRole("owner"),
    wrap((req, res) => {
      const uid = Number(req.params.id);
      const existing = db.prepare("SELECT * FROM users WHERE id = ?").get(uid);
      if (!existing) return res.status(404).json({ error: "Pengguna tidak ditemukan." });

      const { nama, email, role, aktif, password } = req.body || {};
      let roleId = existing.role_id;
      if (role !== undefined) {
        const rRow = db.prepare("SELECT id FROM roles WHERE name = ?").get(String(role));
        if (!rRow) return res.status(400).json({ error: "Role tidak valid." });
        roleId = rRow.id;
      }

      if (uid === req.user.id && ((aktif!==undefined && !aktif)||roleId!==existing.role_id)) {
        return res.status(400).json({ error: "Tidak dapat menonaktifkan akun yang sedang dipakai." });
      }

      if(aktif && !existing.password_hash && !password) throw new AppError("Atur sandi baru sebelum mengaktifkan akun lama.");
      if(password && String(password).length<12) throw new AppError("Minimal 12 karakter.");
      const nextHash = password && String(password).length >= 4 ? hashPassword(password) : existing.password_hash;
      db.prepare("UPDATE users SET nama = ?, email = ?, role_id = ?, aktif = ?, password_hash = ? WHERE id = ?").run(
        nama !== undefined ? String(nama).trim() : existing.nama,
        email !== undefined ? String(email).trim() : existing.email,
        roleId,
        aktif !== undefined ? (aktif ? 1 : 0) : existing.aktif,
        nextHash,
        uid
      );

      if(password || roleId!==existing.role_id || (aktif!==undefined && !aktif) || !existing.aktif) db.prepare("DELETE FROM sessions WHERE user_id=?").run(uid);
      logActivity(db, req.user, "ubah_pengguna", `user:${existing.username}`, `RoleId=${roleId}, aktif=${aktif}`);
      res.json({ ok: true });
    })
  );

  // ==================== ADMIN: PENGATURAN, AUDIT & BACKUP ====================
  app.get(
    "/api/admin/settings",
    requireRole("owner"),
    wrap((req, res) => {
      res.json(getSettingsMap(db));
    })
  );

  app.put(
    "/api/admin/settings",
    requireRole("owner"),
    wrap((req, res) => {
      const updates = req.body || {};
      const allowedKeys = new Set([
        "nama_kantin",
        "alamat_kantin",
        "mata_uang",
        "pajak_aktif",
        "pajak_persen",
        "pajak_dasar",
        "pajak_pembulatan",
        "biaya_layanan",
        "diskon_mahasiswa_aktif",
        "diskon_mahasiswa_persen",
        "diskon_mahasiswa_maks",
        "kontak","jam","jeda","libur","reservasi","batas_menit","metode",
        "format_nomor_struk",
      ]);

      const now = new Date().toISOString();
      const merged=getSettingsMap(db);
      for(const [k,v] of Object.entries(updates)) if(allowedKeys.has(k)) merged[k]=String(v);
      try{validateSettings(merged)}catch(e){throw new AppError(e.message)}
      const upsert = db.prepare(
        `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      );
      for (const [k, v] of Object.entries(updates)) {
        if (allowedKeys.has(k)) {
          upsert.run(k, String(v), now);
        }
      }
      logActivity(db, req.user, "ubah_pengaturan", "settings", JSON.stringify(Object.fromEntries(Object.entries(updates).filter(([k])=>allowedKeys.has(k)))));
      res.json(getSettingsMap(db));
    })
  );

  app.get(
    "/api/admin/activity-logs",
    requireRole("owner"),
    wrap((req, res) => {
      const rows = db.prepare("SELECT * FROM activity_logs WHERE aksi LIKE ? ORDER BY id DESC LIMIT 500").all("%"+String(req.query.aksi||"")+"%");
      res.json(rows);
    })
  );

  app.get(
    "/api/admin/backup",
    requireRole("owner"),
    wrap((req, res) => {
      const snapshot=require("./lib/backup").snapshot(db,req.user);
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="backup-kantin-reyhan-${Date.now()}.json"`);
      res.send(JSON.stringify(snapshot, null, 2));
    })
  );

  app.post(
    "/api/admin/restore",
    requireRole("owner"),express.json({limit:"64mb"}),
    wrap((req, res) => {
      const { data } = req.body || {};
      if (!data || !Array.isArray(data.products) || !Array.isArray(data.settings)) {
        return res.status(400).json({ error: "Format file backup tidak valid." });
      }

      const restoreTables=require("./lib/backup").tables;

      if(req.body.versi!==2 || !restoreTables.every(t=>Array.isArray(data[t])) || !data.users.some(u=>u.aktif && data.roles.some(r=>r.id===u.role_id&&r.name==="owner"))) throw new AppError("Cadangan tidak lengkap atau versi lama.");
      db.exec("PRAGMA foreign_keys = OFF;");
      db.exec("BEGIN IMMEDIATE;");
      try {
        for (const t of [...restoreTables].reverse()) {
          db.exec(`DELETE FROM ${t};`);
        }
        for (const t of restoreTables) {
          const rows = data[t];
          if (!Array.isArray(rows) || rows.length === 0) continue;
          const cols = db.prepare("PRAGMA table_info("+t+")").all().map(c=>c.name);
          const placeholders = cols.map(() => "?").join(", ");
          const stmt = db.prepare(`INSERT INTO ${t} (${cols.join(", ")}) VALUES (${placeholders})`);
          for (const row of rows) {
            stmt.run(...cols.map((c) => row[c]));
          }
        }
        if(db.prepare("PRAGMA foreign_key_check").get()) throw new AppError("Relasi cadangan tidak valid.");
        try{validateSettings(getSettingsMap(db))}catch(e){throw new AppError(e.message)}
        if(db.prepare(`SELECT 1 FROM orders o WHERE kanal!='lama' AND
          ((status_pembayaran IN ('paid','refunded') AND (dibayar IS NULL OR nomor_antrean<1 OR
             (SELECT count(*) FROM payments p WHERE p.order_id=o.id AND p.status='paid' AND p.nominal=o.total)!=1))
           OR (status_pembayaran='refunded' AND NOT EXISTS(SELECT 1 FROM refunds r WHERE r.order_id=o.id))
           OR NOT EXISTS(SELECT 1 FROM order_items l WHERE l.order_id=o.id))`).get())
          throw new AppError("Cadangan transaksi tidak konsisten.");
        db.exec("DELETE FROM sessions");
        db.exec("COMMIT;");
      } catch (err) {
        try {
          db.exec("ROLLBACK;");
        } catch {}
        db.exec("PRAGMA foreign_keys = ON;");
        throw err;
      }

      db.exec("PRAGMA foreign_keys = ON;");

      logActivity(db, {id:null,username:req.user.username}, "restore_database", "database", "Pemulihan backup JSON berhasil");
      res.json({ ok: true });
    })
  );

  // ==================== ERROR HANDLER ====================
  app.use((err, _req, res, _next) => {
    if (err instanceof AppError) {
      return res.status(err.status).json({ error: err.message });
    }
    if (err && err.message && err.message.includes("UNIQUE constraint failed")) {
      return res.status(409).json({ error: "Data sudah ada (duplikat kode/SKU/username)." });
    }
    if(err.status===400||err.status===413) return res.status(err.status).json({error:"Format atau ukuran data tidak sesuai."});
    console.error("Server error:", err.code);
    res.status(500).json({ error: "Terjadi kesalahan pada server." });
  });

  app.locals.db = db;
  return app;
}

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  const app = createApp();
  const server = app.listen(PORT, () => {
    const nama = getSettingsMap(app.locals.db).nama_kantin || "Kantin Reyhan";
    console.log(`${nama} POS berjalan di http://localhost:${PORT}`);
  });
  process.on("SIGINT", () => {
    server.close(() => process.exit(0));
  });
}

module.exports = { createApp };
