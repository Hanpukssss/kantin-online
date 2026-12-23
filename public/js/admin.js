let activeTab = "dashboard";
let currentAdminUser = null;

let adminCategories = [];
let adminProducts = [];
let adminRoles = [];
let trxPage = 1;
let chartMode = "harian";

const TAB_TITLES = {
  dashboard: "Selamat datang kembali!",
  produk: "Produk & Kategori",
  stok: "Manajemen Stok",
  transaksi: "Penjualan & Riwayat Transaksi",
  pengeluaran: "Pengeluaran Operasional",
  laporan: "Laporan & Analitik",
  pengguna: "Pengguna & Hak Akses",
  pengaturan: "Pengaturan Sistem",
  audit: "Audit Log & Backup",
};

async function initAdmin() {
  const initialHash = (window.location.hash || "").replace("#", "");
  const initialTab = TAB_TITLES[initialHash] ? initialHash : "dashboard";

  const ctx = await initAppShell({
    pageTitle: TAB_TITLES[initialTab],
    activeKey: initialTab,
    onTabSelect: (tab) => loadTab(tab),
  });
  if (!ctx) return;
  currentAdminUser = ctx.user;


  if (ctx.user.role !== "owner") {
    document.getElementById("admin-content").innerHTML = `
      <div class="kartu">
        <h2>Akses Ditolak (403)</h2>
        <p>Panel Admin hanya dapat diakses oleh Owner/Admin.</p>
        <a href="/pos.html" class="btn">Ke Kasir POS</a>
      </div>
    `;
    return;
  }
  await loadTab(initialTab);
}

function closeModal() {
  document.getElementById("admin-modal").classList.remove("buka");
}

function openModal(html) {
  document.getElementById("admin-modal-body").innerHTML = html;
  document.getElementById("admin-modal").classList.add("buka");
}

async function loadTab(tab) {
  activeTab = tab;
  window.location.hash = tab;
  const titleEl = document.getElementById("topbar-page-title");
  if (titleEl) {
    titleEl.textContent =
      tab === "dashboard" && currentAdminUser
        ? `Selamat datang, ${currentAdminUser.nama}!`
        : TAB_TITLES[tab] || "Panel Admin";
  }

  document.querySelectorAll("#sidebar-nav button[data-tab]").forEach((b) => {
    b.classList.toggle("aktif", b.dataset.tab === tab);
  });

  const root = document.getElementById("admin-content");
  root.innerHTML = '<div class="kartu">Memuat data...</div>';
  try {
    if (tab === "dashboard") await renderDashboard(root);
    else if (tab === "produk") await renderProdukKategori(root);
    else if (tab === "stok") await renderStok(root);
    else if (tab === "transaksi") await renderTransaksi(root);
    else if (tab === "pengeluaran") await renderPengeluaran(root);
    else if (tab === "laporan") await renderLaporan(root);
    else if (tab === "pengguna") await renderPengguna(root);
    else if (tab === "pengaturan") await renderPengaturan(root);
    else if (tab === "audit") await renderAuditBackup(root);
  } catch (err) {
    root.innerHTML = `<div class="kartu"><p class="error">${escHtml(err.message)}</p></div>`;
  }
}

function groupSeries(dailyRows, mode) {
  if (!dailyRows || dailyRows.length === 0) return [];
  if (mode === "harian") {
    return dailyRows.map((x) => ({ label: x.tanggal.slice(5), omzet: x.omzet, transaksi: x.transaksi }));
  }
  const map = new Map();
  for (const row of dailyRows) {
    let key = row.tanggal.slice(0, 7);
    if (mode === "mingguan") {
      const d = new Date(row.tanggal + "T00:00:00");
      const day = d.getDay();
      const diff = d.getDate() - day + (day === 0 ? -6 : 1);
      const monday = new Date(d.setDate(diff));
      key = "M-" + monday.toISOString().slice(5, 10);
    }
    const prev = map.get(key) || { label: key, omzet: 0, transaksi: 0 };
    prev.omzet += row.omzet;
    prev.transaksi += row.transaksi;
    map.set(key, prev);
  }
  return [...map.values()];
}

// ==================== 1. DASHBOARD SUPAPOS + QUICK SALE ====================
async function renderDashboard(root) {
  const [d,products]=await Promise.all([apiJson("/api/dashboard"),apiJson("/api/admin/products")]);
  adminProducts=products;
  const h = d.hari_ini;
  const r = d.rentang;
  const avgSale = h.jumlah_pesanan > 0 ? Math.round(h.pendapatan / h.jumlah_pesanan) : 0;
  const series = groupSeries(r.harian || [], chartMode);

  const topHtml =
    (r.produk_terlaris || [])
      .slice(0, 4)
      .map(
        (p) => `
      <div class="list-row">
        <div class="list-row-left">
          <div class="list-icon">${ICONS.products}</div>
          <div style="min-width:0">
            <div class="list-title">${escHtml(p.nama)}</div>
            <div class="list-sub">${p.jumlah} porsi terjual</div>
          </div>
        </div>
        <div style="text-align:right">
          <strong class="tabular">${formatRupiah(p.omzet_item)}</strong>
        </div>
      </div>`
      )
      .join("") || '<p class="kosong">Belum ada produk terjual.</p>';

  const recentHtml =
    (d.transaksi_terbaru || [])
      .slice(0, 4)
      .map((t) => {
        const b = labelStatusBayar(t.status_pembayaran);
        const iconCls = t.metode === "tunai" ? "" : "style='background:var(--info-soft);color:var(--info)'";
        return `
        <div class="list-row">
          <div class="list-row-left">
            <div class="list-icon" ${iconCls}>${t.metode === "tunai" ? ICONS.dollar : ICONS.card}</div>
            <div style="min-width:0">
              <div class="list-title">${escHtml(String(t.metode || "Tunai").toUpperCase())}</div>
              <div class="list-sub">${escHtml(t.nama_pembeli)} · ${formatTanggal(t.waktu).split(",").pop().trim()}</div>
            </div>
          </div>
          <div style="text-align:right">
            <strong class="tabular" style="display:block">${formatRupiah(t.total)}</strong>
            <span class="badge ${b.cls}">${b.text}</span>
          </div>
        </div>`;
      })
      .join("") || '<p class="kosong">Belum ada transaksi.</p>';

  const alertsHtml =
    (d.stok_menipis || [])
      .slice(0, 4)
      .map((s) => {
        const isCrit = s.stok <= 0;
        return `
        <div class="alert-row ${isCrit ? "crit" : "warn"}">
          <div class="list-row-left">
            <div style="color:${isCrit ? "var(--danger)" : "var(--warning)"};display:grid;place-items:center">${ICONS.alert}</div>
            <div style="min-width:0">
              <div class="list-title">${escHtml(s.nama)}</div>
              <div class="list-sub" style="color:${isCrit ? "var(--danger)" : "var(--warning)"}">${
                isCrit ? "Kritis: Stok habis (0)" : `Menipis: Sisa ${s.stok} porsi`
              }</div>
            </div>
          </div>
          <button type="button" class="btn-kecil ${isCrit ? "btn-bahaya" : "btn-warning"}" onclick="adjustStockModal(${s.id})">
            ${isCrit ? "Isi Stok" : "Restok"}
          </button>
        </div>`;
      })
      .join("") || '<p class="kosong">Semua stok produk dalam kondisi aman.</p>';

  root.innerHTML = `
    <div class="dash-split">
      <div>
        <div class="dash-heading">
          <h2>Ringkasan Hari Ini</h2>
          <p>Selamat datang, ${escHtml(currentAdminUser ? currentAdminUser.nama : "Admin")}. Pantau omzet, stok, dan transaksi secara langsung.</p>
        </div>

        <div class="kpi-grid">
          <div class="kpi-card">
            <div>
              <div class="label">Total Penjualan</div>
              <div class="nilai">${formatRupiah(h.pendapatan)}</div>
              <div class="sub">Total: ${formatRupiah(r.pendapatan)}</div>
            </div>
            <div class="kpi-icon">${ICONS.dollar}</div>
          </div>
          <div class="kpi-card">
            <div>
              <div class="label">Transaksi</div>
              <div class="nilai">${h.jumlah_pesanan}</div>
              <div class="sub">Semua periode: ${r.jumlah_pesanan}</div>
            </div>
            <div class="kpi-icon blue">${ICONS.pos}</div>
          </div>
          <div class="kpi-card">
            <div>
              <div class="label">Produk Terjual</div>
              <div class="nilai">${h.total_item_terjual}</div>
              <div class="sub">Total porsi: ${r.total_item_terjual}</div>
            </div>
            <div class="kpi-icon purple">${ICONS.products}</div>
          </div>
          <div class="kpi-card">
            <div>
              <div class="label">Rata-rata Order</div>
              <div class="nilai">${formatRupiah(avgSale)}</div>
              <div class="sub">Per transaksi hari ini</div>
            </div>
            <div class="kpi-icon amber">${ICONS.reports}</div>
          </div>
        </div>

        <div class="grid-main-side" style="margin-bottom:16px">
          <div class="kartu">
            <div class="card-header">
              <h3>Sales Overview</h3>
              <div style="display:inline-flex;gap:4px">
                <button type="button" class="pill ${chartMode === "harian" ? "aktif" : ""}" data-cmode="harian">Harian</button>
                <button type="button" class="pill ${chartMode === "mingguan" ? "aktif" : ""}" data-cmode="mingguan">Mingguan</button>
                <button type="button" class="pill ${chartMode === "bulanan" ? "aktif" : ""}" data-cmode="bulanan">Bulanan</button>
              </div>
            </div>
            ${renderSmoothAreaChartSvg(series)}
          </div>

          <div class="kartu">
            <div class="card-header">
              <h3>Produk Terlaris</h3>
              <button type="button" class="btn-sekunder btn-kecil" onclick="loadTab('laporan')">Detail</button>
            </div>
            ${topHtml}
          </div>
        </div>

        <div class="grid-2" style="gap:16px">
          <div class="kartu">
            <div class="card-header">
              <h3>Transaksi Terbaru</h3>
              <button type="button" class="btn-soft btn-kecil" onclick="loadTab('transaksi')">Lihat Semua</button>
            </div>
            ${recentHtml}
          </div>

          <div class="kartu">
            <div class="card-header">
              <h3>Peringatan Stok</h3>
              <button type="button" class="btn-soft btn-kecil" onclick="loadTab('stok')">Kelola Stok</button>
            </div>
            ${alertsHtml}
          </div>
        </div>
      </div>

      <!-- QUICK SALE PANEL KANAN -->
      <aside class="quick-sale-panel"><a class="btn" href="/pos.html">Buka kasir dan pembayaran</a>
      </aside>
    </div>
  `;

  root.querySelectorAll("button[data-cmode]").forEach((b) => {
    b.addEventListener("click", () => {
      chartMode = b.dataset.cmode;
      renderDashboard(root);
    });
  });

}

async function renderProdukKategori(root) {
  [adminCategories, adminProducts] = await Promise.all([
    apiJson("/api/admin/categories"),
    apiJson("/api/admin/products"),
  ]);

  const catRows = adminCategories
    .map(
      (c) => `
      <tr>
        <td>${c.urutan}</td>
        <td><strong>${escHtml(c.nama)}</strong></td>
        <td><span class="badge ${c.aktif ? "badge-hijau" : "badge-abu"}">${c.aktif ? "Aktif" : "Nonaktif"}</span></td>
        <td><button type="button" class="btn-sekunder btn-kecil" onclick="editCategoryModal(${c.id})">Ubah</button></td>
      </tr>`
    )
    .join("");

  const prodRows = adminProducts
    .map((p) => {
      const thumb = p.foto
        ? `<img class="thumb-sm" src="${escHtml(p.foto)}" alt="${escHtml(p.nama)}" />`
        : `<span class="thumb-sm">${ICONS.products}</span>`;
      const stokBadge =
        p.stok <= 0
          ? `<span class="badge badge-merah">Habis (${p.stok})</span>`
          : p.stok <= p.stok_minimum
          ? `<span class="badge badge-kuning">Menipis (${p.stok})</span>`
          : `<span class="badge badge-hijau">${p.stok}</span>`;
      return `
      <tr>
        <td><div style="display:flex;align-items:center;gap:10px">${thumb}<div><strong>${escHtml(p.nama)}</strong><br/><span class="sku-tag" style="font-size:11px;color:var(--text-muted)">${escHtml(p.sku)}</span></div></div></td>
        <td>${escHtml(p.kategori)}</td>
        <td class="tabular"><strong>${formatRupiah(p.harga_jual)}</strong></td>
        <td class="tabular">${formatRupiah(p.harga_modal)}</td>
        <td>${stokBadge}</td>
        <td><span class="badge ${p.aktif ? "badge-hijau" : "badge-abu"}">${p.aktif ? "Aktif" : "Nonaktif"}</span></td>
        <td>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn-sekunder btn-kecil" onclick="editProductModal(${p.id})">Edit</button>
            <button type="button" class="${p.aktif ? "btn-bahaya" : "btn-soft"} btn-kecil" onclick="confirmToggleProduct(${p.id}, ${escHtml(JSON.stringify(p.nama))}, ${p.aktif ? "false" : "true"})">
              ${p.aktif ? "Nonaktifkan" : "Aktifkan"}
            </button>
          </div>
        </td>
      </tr>`;
    })
    .join("");

  root.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px">
      <div class="dash-heading" style="margin:0"><h2>Produk & Kategori</h2><p>Kelola katalog menu, harga jual, harga modal, dan status produk.</p></div>
      <div style="display:flex;gap:8px">
        <button type="button" class="btn-sekunder" onclick="addCategoryModal()">+ Kategori</button>
        <button type="button" onclick="addProductModal()">+ Tambah Produk</button>
      </div>
    </div>

    <div class="kartu" style="margin-bottom:16px">
      <div class="card-header"><h3>Daftar Produk (${adminProducts.length})</h3></div>
      <div class="tabel-wrap">
        <table class="data">
          <thead><tr><th>Produk</th><th>Kategori</th><th>Harga Jual</th><th>Harga Modal</th><th>Stok</th><th>Status</th><th>Aksi</th></tr></thead>
          <tbody>${prodRows}</tbody>
        </table>
      </div>
    </div>

    <div class="kartu">
      <div class="card-header"><h3>Daftar Kategori (${adminCategories.length})</h3></div>
      <div class="tabel-wrap">
        <table class="data">
          <thead><tr><th>Urutan</th><th>Nama Kategori</th><th>Status</th><th>Aksi</th></tr></thead>
          <tbody>${catRows}</tbody>
        </table>
      </div>
    </div>
  `;
}

window.confirmToggleProduct = function (id, nama, nextActive) {
  openModal(`
    <h3 style="margin-top:0">${nextActive ? "Aktifkan" : "Nonaktifkan"} Produk</h3>
    <p>Apakah Anda yakin ingin ${nextActive ? "mengaktifkan kembali" : "menonaktifkan"} produk <strong>${escHtml(nama)}</strong>?</p>
    <div style="display:flex;gap:8px;margin-top:14px">
      <button type="button" class="${nextActive ? "" : "btn-bahaya"}" id="m-tgl-ok">Ya, Lanjutkan</button>
      <button type="button" class="btn-sekunder" onclick="closeModal()">Batal</button>
    </div>
  `);
  document.getElementById("m-tgl-ok").onclick = async () => {
    await apiJson(`/api/admin/products/${id}`, { method: "PUT", body: JSON.stringify({ aktif: nextActive }) });
    closeModal();
    showToast(`Produk "${nama}" berhasil ${nextActive ? "diaktifkan" : "dinonaktifkan"}.`);
    loadTab("produk");
  };
};

window.addCategoryModal = function () {
  openModal(`
    <h3 style="margin-top:0">Tambah Kategori</h3>
    <label>Nama Kategori <input id="m-cat-nama" type="text" /></label>
    <label>Urutan <input id="m-cat-urutan" type="number" value="0" /></label>
    <p id="m-err" class="error"></p>
    <div style="display:flex;gap:8px;margin-top:12px">
      <button type="button" id="m-cat-save">Simpan</button>
      <button type="button" class="btn-sekunder" onclick="closeModal()">Batal</button>
    </div>
  `);
  document.getElementById("m-cat-save").onclick = async () => {
    try {
      await apiJson("/api/admin/categories", {
        method: "POST",
        body: JSON.stringify({
          nama: document.getElementById("m-cat-nama").value,
          urutan: Number(document.getElementById("m-cat-urutan").value || 0),
        }),
      });
      closeModal();
      showToast("Kategori berhasil ditambahkan.");
      loadTab("produk");
    } catch (e) {
      document.getElementById("m-err").textContent = e.message;
    }
  };
};

window.editCategoryModal = function (id) {
  const c = adminCategories.find((x) => x.id === id);
  if (!c) return;
  openModal(`
    <h3 style="margin-top:0">Ubah Kategori</h3>
    <label>Nama Kategori <input id="m-cat-nama" type="text" value="${escHtml(c.nama)}" /></label>
    <label>Urutan <input id="m-cat-urutan" type="number" value="${c.urutan}" /></label>
    <label class="checkbox-mahasiswa"><input id="m-cat-aktif" type="checkbox" ${c.aktif ? "checked" : ""} /> Aktif</label>
    <p id="m-err" class="error"></p>
    <div style="display:flex;gap:8px;margin-top:12px">
      <button type="button" id="m-cat-save">Simpan</button>
      <button type="button" class="btn-sekunder" onclick="closeModal()">Batal</button>
    </div>
  `);
  document.getElementById("m-cat-save").onclick = async () => {
    try {
      await apiJson(`/api/admin/categories/${id}`, {
        method: "PUT",
        body: JSON.stringify({
          nama: document.getElementById("m-cat-nama").value,
          urutan: Number(document.getElementById("m-cat-urutan").value || 0),
          aktif: document.getElementById("m-cat-aktif").checked,
        }),
      });
      closeModal();
      showToast("Kategori diperbarui.");
      loadTab("produk");
    } catch (e) {
      document.getElementById("m-err").textContent = e.message;
    }
  };
};

function productFormHtml(prod = null) {
  const catOpts = adminCategories
    .map((c) => `<option value="${c.id}" ${prod && prod.category_id === c.id ? "selected" : ""}>${escHtml(c.nama)}</option>`)
    .join("");
  return `
    <h3 style="margin-top:0">${prod ? "Edit Produk" : "Tambah Produk Baru"}</h3>
    <div class="grid-2">
      <label>SKU / Kode <input id="m-p-sku" type="text" value="${escHtml(prod ? prod.sku : "")}" /></label>
      <label>Kategori <select id="m-p-cat">${catOpts}</select></label>
    </div>
    <label>Nama Produk <input id="m-p-nama" type="text" value="${escHtml(prod ? prod.nama : "")}" /></label>
    <div class="grid-2">
      <label>Harga Jual (Rp) <input id="m-p-jual" type="number" value="${prod ? prod.harga_jual : 0}" /></label>
      <label>Harga Modal (Rp) <input id="m-p-modal" type="number" value="${prod ? prod.harga_modal : 0}" /></label>
    </div>
    <div class="grid-2">
      ${prod ? "" : '<label>Stok Awal <input id="m-p-stok" type="number" value="20" /></label>'}
      <label>Batas Stok Minimum <input id="m-p-min" type="number" value="${prod ? prod.stok_minimum : 5}" /></label>
    </div>
    <label>Deskripsi <input id="m-p-desk" type="text" value="${escHtml(prod ? prod.deskripsi : "")}" /></label>
    <label>Bahan atau alergen<input id="m-alergen" value="${escHtml(prod?.alergen)}"></label>
    <label>Urutan katalog<input id="m-urutan" type="number" value="${prod?.urutan||0}"></label>
    <label>URL Foto Produk (opsional) <input id="m-p-foto" type="text" value="${escHtml(prod ? prod.foto : "")}" placeholder="https://..." /></label>
    <p id="m-err" class="error"></p>
    <div style="display:flex;gap:8px;margin-top:12px">
      <button type="button" id="m-p-save">Simpan Produk</button>
      <button type="button" class="btn-sekunder" onclick="closeModal()">Batal</button>
    </div>
  `;
}

window.addProductModal = function () {
  openModal(productFormHtml(null));
  document.getElementById("m-p-save").onclick = async () => {
    try {
      await apiJson("/api/admin/products", {
        method: "POST",
        body: JSON.stringify({
          sku: document.getElementById("m-p-sku").value,
          category_id: Number(document.getElementById("m-p-cat").value),
          nama: document.getElementById("m-p-nama").value,
          harga_jual: Number(document.getElementById("m-p-jual").value),
          harga_modal: Number(document.getElementById("m-p-modal").value || 0),
          stok_awal: Number(document.getElementById("m-p-stok").value || 0),
          stok_minimum: Number(document.getElementById("m-p-min").value || 5),
          deskripsi: document.getElementById("m-p-desk").value,
          alergen: document.getElementById("m-alergen").value,
          urutan: Number(document.getElementById("m-urutan").value),
          foto: document.getElementById("m-p-foto").value,
        }),
      });
      closeModal();
      showToast("Produk baru berhasil ditambahkan.");
      loadTab("produk");
    } catch (e) {
      document.getElementById("m-err").textContent = e.message;
    }
  };
};

window.editProductModal = function (id) {
  const prod = adminProducts.find((p) => p.id === id);
  if (!prod) return;
  openModal(productFormHtml(prod));
  document.getElementById("m-p-save").onclick = async () => {
    try {
      await apiJson(`/api/admin/products/${id}`, {
        method: "PUT",
        body: JSON.stringify({
          sku: document.getElementById("m-p-sku").value,
          category_id: Number(document.getElementById("m-p-cat").value),
          nama: document.getElementById("m-p-nama").value,
          harga_jual: Number(document.getElementById("m-p-jual").value),
          harga_modal: Number(document.getElementById("m-p-modal").value || 0),
          stok_minimum: Number(document.getElementById("m-p-min").value || 5),
          deskripsi: document.getElementById("m-p-desk").value,
          alergen: document.getElementById("m-alergen").value,
          urutan: Number(document.getElementById("m-urutan").value),
          foto: document.getElementById("m-p-foto").value,
        }),
      });
      closeModal();
      showToast("Perubahan produk disimpan.");
      loadTab("produk");
    } catch (e) {
      document.getElementById("m-err").textContent = e.message;
    }
  };
};

// ==================== 3. MANAJEMEN STOK ====================
async function renderStok(root) {
  const [prods, moves] = await Promise.all([
    apiJson("/api/admin/products"),
    apiJson("/api/admin/stock-movements"),
  ]);
  adminProducts = prods;

  const amanCount = prods.filter((p) => p.stok > p.stok_minimum).length;
  const menipisCount = prods.filter((p) => p.stok > 0 && p.stok <= p.stok_minimum).length;
  const habisCount = prods.filter((p) => p.stok <= 0).length;
  const prodOpts = prods.map((p) => `<option value="${p.id}">${escHtml(p.nama)} (Stok: ${p.stok})</option>`).join("");

  const prodRows = prods
    .map((p) => {
      const badge =
        p.stok <= 0
          ? `<span class="badge badge-merah">Habis (${p.stok})</span>`
          : p.stok <= p.stok_minimum
          ? `<span class="badge badge-kuning">Menipis (${p.stok})</span>`
          : `<span class="badge badge-hijau">Aman (${p.stok})</span>`;
      return `
      <tr>
        <td class="mono">${escHtml(p.sku)}</td>
        <td><strong>${escHtml(p.nama)}</strong></td>
        <td>${badge}<br>Fisik ${p.fisik} · Ditahan ${p.fisik-p.stok} · Tersedia ${p.stok}</td>
        <td class="tabular">${p.stok_minimum}</td>
        <td><button type="button" class="btn-sekunder btn-kecil" onclick="adjustStockModal(${p.id})">Ubah Stok</button></td>
      </tr>`;
    })
    .join("");

  const moveRows =
    moves
      .map(
        (m) => `
      <tr>
        <td>${formatTanggal(m.created_at)}</td>
        <td><strong>${escHtml(m.nama_produk)}</strong></td>
        <td><span class="badge badge-abu">${escHtml(m.jenis)}</span></td>
        <td class="tabular" style="font-weight:700;color:${m.perubahan >= 0 ? "var(--emerald-dark)" : "var(--danger)"}">${
          m.perubahan >= 0 ? "+" + m.perubahan : m.perubahan
        }</td>
        <td class="tabular">${m.stok_sebelum} → ${m.stok_sesudah}</td>
        <td>${escHtml(m.alasan)} · ${escHtml(m.referensi)}</td>
        <td>${escHtml(m.nama_pengguna)}</td>
      </tr>`
      )
      .join("") || '<tr><td colspan="7" class="kosong">Belum ada riwayat perubahan stok.</td></tr>';

  root.innerHTML = `
    <div class="dash-heading"><h2>Manajemen Stok & Persediaan</h2><p>Pantau stok tersedia, produk menipis, stok masuk, dan riwayat pergerakan.</p></div>

    <div class="kpi-grid" style="grid-template-columns:repeat(3,1fr)">
      <div class="kpi-card">
        <div><div class="label">Stok Tersedia (Aman)</div><div class="nilai">${amanCount}</div><div class="sub">Di atas batas minimum</div></div>
        <div class="kpi-icon">${ICONS.stock}</div>
      </div>
      <div class="kpi-card">
        <div><div class="label">Stok Menipis</div><div class="nilai" style="color:var(--warning)">${menipisCount}</div><div class="sub">Perlu restock</div></div>
        <div class="kpi-icon amber">${ICONS.alert}</div>
      </div>
      <div class="kpi-card">
        <div><div class="label">Produk Habis</div><div class="nilai" style="color:var(--danger)">${habisCount}</div><div class="sub">Stok 0</div></div>
        <div class="kpi-icon" style="background:var(--danger-soft);color:var(--danger)">${ICONS.alert}</div>
      </div>
    </div>

    <div class="grid-2" style="gap:16px;margin-bottom:16px">
      <div class="kartu">
        <div class="card-header"><h3>Form Stok Masuk</h3></div>
        <label>Pilih Produk <select id="st-in-prod">${prodOpts}</select></label>
        <label>Jumlah Masuk <input id="st-in-qty" type="number" min="1" value="10" /></label>
        <label>Keterangan <input id="st-in-note" type="text" placeholder="Contoh: Kulakan pagi" /></label>
        <button type="button" id="btn-st-in" style="margin-top:12px">Catat Stok Masuk</button>
      </div>

      <div class="kartu">
        <div class="card-header"><h3>Form Penyesuaian / Stok Rusak</h3></div>
        <label>Pilih Produk <select id="st-adj-prod">${prodOpts}</select></label>
        <div class="grid-2">
          <label>Jenis
            <select id="st-adj-jenis">
              <option value="penyesuaian">Penyesuaian (+/-)</option>
              <option value="rusak">Stok Rusak (-)</option>
            </select>
          </label>
          <label>Jumlah <input id="st-adj-qty" type="number" value="-1" /></label>
        </div>
        <label>Alasan Penyesuaian <input id="st-adj-note" type="text" placeholder="Contoh: Stock opname / basi" /></label>
        <button type="button" id="btn-st-adj" class="btn-sekunder" style="margin-top:12px">Simpan Penyesuaian</button>
      </div>
    </div>

    <div class="kartu" style="margin-bottom:16px">
      <div class="card-header"><h3>Tabel Persediaan</h3></div>
      <div class="tabel-wrap">
        <table class="data">
          <thead><tr><th>SKU</th><th>Produk</th><th>Status Stok</th><th>Batas Min</th><th>Aksi</th></tr></thead>
          <tbody>${prodRows}</tbody>
        </table>
      </div>
    </div>

    <div class="kartu">
      <div class="card-header"><h3>Riwayat Perubahan Stok</h3></div>
      <div class="tabel-wrap">
        <table class="data">
          <thead><tr><th>Waktu</th><th>Produk</th><th>Jenis</th><th>Perubahan</th><th>Saldo</th><th>Alasan/Ref</th><th>Pengguna</th></tr></thead>
          <tbody>${moveRows}</tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById("btn-st-in").onclick = async () => {
    try {
      await apiJson(`/api/admin/products/${document.getElementById("st-in-prod").value}/stock`, {
        method: "POST",
        body: JSON.stringify({
          jenis: "masuk",
          jumlah: Number(document.getElementById("st-in-qty").value),
          alasan: document.getElementById("st-in-note").value || "Stok masuk",
        }),
      });
      showToast("Stok masuk berhasil dicatat.");
      loadTab("stok");
    } catch (e) {
      showToast(e.message, "error");
    }
  };

  document.getElementById("btn-st-adj").onclick = async () => {
    try {
      await apiJson(`/api/admin/products/${document.getElementById("st-adj-prod").value}/stock`, {
        method: "POST",
        body: JSON.stringify({
          jenis: document.getElementById("st-adj-jenis").value,
          jumlah: Number(document.getElementById("st-adj-qty").value),
          alasan: document.getElementById("st-adj-note").value || "Penyesuaian stok",
        }),
      });
      showToast("Penyesuaian stok berhasil disimpan.");
      loadTab("stok");
    } catch (e) {
      showToast(e.message, "error");
    }
  };
}

window.adjustStockModal = function (pid) {
  const prod = adminProducts.find((p) => p.id === pid);
  if (!prod) return;
  openModal(`
    <h3 style="margin-top:0">Ubah Stok: ${escHtml(prod.nama)}</h3>
    <p>Stok saat ini: <strong>${prod.stok}</strong></p>
    <label>Jenis Pergerakan
      <select id="m-st-jenis">
        <option value="masuk">Stok Masuk (+)</option>
        <option value="penyesuaian">Penyesuaian (+/-)</option>
        <option value="rusak">Stok Rusak / Terbuang (-)</option>
      </select>
    </label>
    <label>Jumlah <input id="m-st-jml" type="number" value="10" /></label>
    <label>Alasan / Keterangan <input id="m-st-alasan" type="text" placeholder="Contoh: Restock / opname" /></label>
    <p id="m-err" class="error"></p>
    <div style="display:flex;gap:8px;margin-top:12px">
      <button type="button" id="m-st-save">Simpan</button>
      <button type="button" class="btn-sekunder" onclick="closeModal()">Batal</button>
    </div>
  `);
  document.getElementById("m-st-save").onclick = async () => {
    try {
      await apiJson(`/api/admin/products/${pid}/stock`, {
        method: "POST",
        body: JSON.stringify({
          jenis: document.getElementById("m-st-jenis").value,
          jumlah: Number(document.getElementById("m-st-jml").value),
          alasan: document.getElementById("m-st-alasan").value,
        }),
      });
      closeModal();
      showToast("Stok berhasil diperbarui.");
      loadTab(activeTab);
    } catch (e) {
      document.getElementById("m-err").textContent = e.message;
    }
  };
};

// ==================== 4. RIWAYAT TRANSAKSI ====================
async function renderTransaksi(root, filter = {}) {
  const qs = new URLSearchParams({
    q: filter.q || "",
    status: filter.status || "",
    metode: filter.metode || "",
    dari: filter.dari || "",
    sampai: filter.sampai || "",
    page: String(trxPage),
    limit: "15",
  });
  const res = await apiJson(`/api/orders?${qs.toString()}`);

  const rows =
    res.data
      .map((o) => {
        const b = labelStatusBayar(o.status_pembayaran);
        const refundBtn =
          o.status_pembayaran === "paid" && !o.rekonsiliasi
            ? `<button type="button" class="btn-bahaya btn-kecil" onclick="refundModal(${o.id}, ${escHtml(JSON.stringify(o.nomor_transaksi))})">Refund</button>`
            : "";
        const verifBtn =
          o.status_pembayaran === "pending" && !o.rekonsiliasi
            ? `<button type="button" class="btn-kecil" onclick="location.href='/pos.html#${o.id}'">Bayar / Batalkan</button>`
            : "";
        return `
          <tr>
            <td class="mono"><strong>${escHtml(o.nomor_transaksi)}</strong></td>
            <td>${formatTanggal(o.waktu)}</td>
            <td>${escHtml(o.nama_kasir || "-")} · ${escHtml(o.kanal)} ${o.rekonsiliasi?"(Periksa)":""}</td>
            <td>${escHtml(o.nama_pembeli)}</td>
            <td class="tabular"><strong>${formatRupiah(o.total)}</strong></td>
            <td>${escHtml(String(o.metode || "-").toUpperCase())}</td>
            <td><span class="badge ${b.cls}">${b.text}</span></td>
            <td>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <button type="button" class="btn-sekunder btn-kecil" onclick="showOrderDetailModal(${o.id})">Detail</button>
                <a href="/struk.html?id=${o.id}" target="_blank" class="btn btn-sekunder btn-kecil">Cetak Ulang</a>
                ${verifBtn}
                ${refundBtn}
              </div>
            </td>
          </tr>`;
      })
      .join("") || '<tr><td colspan="8" class="kosong">Tidak ada transaksi ditemukan.</td></tr>';

  root.innerHTML = `
    <div class="dash-heading"><h2>Riwayat Transaksi</h2><p>Telusuri transaksi, lihat detail item, cetak ulang struk, atau lakukan refund.</p></div>
    <div class="kartu">
      <div class="toolbar">
        <div class="search-wrap">
          ${ICONS.search}
          <input id="t-q" type="search" placeholder="Cari no. transaksi atau pelanggan..." value="${escHtml(filter.q || "")}" />
        </div>
        <select id="t-status" style="width:auto;margin:0">
          <option value="">Semua Status</option>
          <option value="paid" ${filter.status === "paid" ? "selected" : ""}>Lunas</option>
          <option value="pending" ${filter.status === "pending" ? "selected" : ""}>Menunggu Pembayaran</option>
          <option value="expired" ${filter.status==="expired"?"selected":""}>Kedaluwarsa</option><option value="refunded" ${filter.status === "refunded" ? "selected" : ""}>Refund</option>
          <option value="failed" ${filter.status === "failed" ? "selected" : ""}>Gagal</option>
          <option value="cancelled" ${filter.status === "cancelled" ? "selected" : ""}>Dibatalkan</option>
        </select>
        <select id="t-metode" style="width:auto;margin:0">
          <option value="">Semua Metode</option>
          <option value="tunai" ${filter.metode === "tunai" ? "selected" : ""}>Tunai</option>
          <option value="qris" ${filter.metode === "qris" ? "selected" : ""}>QRIS</option>
          <option value="transfer" ${filter.metode === "transfer" ? "selected" : ""}>Transfer</option>
        </select>
        <input id="t-dari" type="date" value="${escHtml(filter.dari || "")}" style="width:auto;margin:0" />
        <input id="t-sampai" type="date" value="${escHtml(filter.sampai || "")}" style="width:auto;margin:0" />
        <button type="button" id="btn-t-cari">Cari</button>
      </div>

      <div class="tabel-wrap">
        <table class="data">
          <thead><tr><th>No. Transaksi</th><th>Tanggal & Waktu</th><th>Kasir</th><th>Pelanggan</th><th>Total</th><th>Metode</th><th>Status</th><th>Aksi</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:14px">
        <span style="font-size:12.5px;color:var(--text-muted)">Halaman ${res.pagination.page} dari ${res.pagination.total_pages} (${res.pagination.total} transaksi)</span>
        <div style="display:flex;gap:8px">
          <button type="button" class="btn-sekunder btn-kecil" id="t-prev" ${res.pagination.page <= 1 ? "disabled" : ""}>Sebelumnya</button>
          <button type="button" class="btn-sekunder btn-kecil" id="t-next" ${res.pagination.page >= res.pagination.total_pages ? "disabled" : ""}>Berikutnya</button>
        </div>
      </div>
    </div>
  `;

  const collect = () => ({
    q: document.getElementById("t-q").value.trim(),
    status: document.getElementById("t-status").value,
    metode: document.getElementById("t-metode").value,
    dari: document.getElementById("t-dari").value,
    sampai: document.getElementById("t-sampai").value,
  });

  document.getElementById("btn-t-cari").onclick = () => {
    trxPage = 1;
    renderTransaksi(root, collect());
  };
  document.getElementById("t-prev").onclick = () => {
    trxPage = Math.max(1, trxPage - 1);
    renderTransaksi(root, collect());
  };
  document.getElementById("t-next").onclick = () => {
    trxPage += 1;
    renderTransaksi(root, collect());
  };
}

window.showOrderDetailModal = async function (orderId) {
  const o = await apiJson(`/api/orders/${orderId}`);
  const b = labelStatusBayar(o.status_pembayaran);
  const itemsHtml = o.items
    .map(
      (i) =>
        `<tr><td>${i.jumlah}× ${escHtml(i.nama)}</td><td class="tabular">${formatRupiah(i.harga)}</td><td class="tabular">${formatRupiah(
          i.total_item
        )}</td></tr>`
    )
    .join("");
  openModal(`
    <div style="display:flex;justify-content:space-between;align-items:center">
      <h3 style="margin:0">Detail Transaksi</h3>
      <span class="badge ${b.cls}">${b.text}</span>
    </div>
    <p class="mono" style="margin:6px 0;color:var(--emerald-dark)"><strong>${escHtml(o.nomor_transaksi)}</strong></p>
    <p style="margin:4px 0;font-size:13px;color:var(--text-muted)">
      Waktu: ${formatTanggal(o.waktu)}<br/>
      Kasir: ${escHtml(o.nama_kasir)} · Pelanggan: <strong>${escHtml(o.nama_pembeli)}</strong><br/>
      Tipe: ${o.tipe_pesanan === "takeaway" ? "Dibawa pulang" : "Makan di tempat"}
      ${o.catatan ? `<br/>Catatan: ${escHtml(o.catatan)}` : ""}
    </p>
    <table class="data" style="margin:12px 0">
      <thead><tr><th>Item</th><th>Harga</th><th>Total</th></tr></thead>
      <tbody>${itemsHtml}</tbody>
    </table>
    <table class="rincian">
      <tr><td>Subtotal</td><td>${formatRupiah(o.subtotal)}</td></tr>
      <tr><td>Diskon</td><td>${formatRupiah(o.diskon)}</td></tr>
      <tr><td>Pajak</td><td>${formatRupiah(o.pajak)}</td></tr>
      <tr><td>Biaya Layanan</td><td>${formatRupiah(o.biaya_layanan)}</td></tr>
      <tr class="total"><td>Total Pembayaran</td><td>${formatRupiah(o.total)}</td></tr>
    </table>
    <div style="display:flex;gap:8px;margin-top:14px">
      <a href="/struk.html?id=${o.id}" target="_blank" class="btn">Cetak Struk</a>
      <button type="button" class="btn-sekunder" onclick="closeModal()">Tutup</button>
    </div>
  `);
};

window.refundModal = function (id, nomor) {
  openModal(`
    <h3 style="margin-top:0">Batalkan / Refund ${escHtml(nomor)}</h3>
    <label><input type="checkbox" id="returned"> Dana sudah dikembalikan penuh melalui metode asal</label>
    <label><input type="checkbox" id="restock"> Barang layak dijual kembali, tambahkan ke stok</label>
    <label>Alasan pembatalan / refund <input id="m-ref-alasan" type="text" placeholder="Contoh: Pelanggan batal / salah input" /></label>
    <p id="m-err" class="error"></p>
    <div style="display:flex;gap:8px;margin-top:12px">
      <button type="button" class="btn-bahaya" id="m-ref-go">Konfirmasi Refund</button>
      <button type="button" class="btn-sekunder" onclick="closeModal()">Tutup</button>
    </div>
  `);
  document.getElementById("m-ref-go").onclick = async () => {
    try {
      await apiJson(`/api/orders/${id}/refund`, {
        method: "POST",
        body: JSON.stringify({ returned:document.getElementById("returned").checked,restok:document.getElementById("restock").checked,alasan: document.getElementById("m-ref-alasan").value }),
      });
      closeModal();
      showToast(`Transaksi ${nomor} berhasil di-refund.`);
      loadTab("transaksi");
    } catch (e) {
      document.getElementById("m-err").textContent = e.message;
    }
  };
};

// ==================== 5. PENGELUARAN ====================
async function renderPengeluaran(root) {
  const rows = await apiJson("/api/admin/expenses");
  const total = rows.reduce((s, x) => s + x.nominal, 0);
  const trs =
    rows
      .map(
        (e) => `
      <tr>
        <td>${escHtml(e.tanggal)}</td>
        <td><strong>${escHtml(e.kategori)}</strong></td>
        <td class="tabular">${formatRupiah(e.nominal)}</td>
        <td>${escHtml(e.keterangan)}</td>
        <td>${escHtml(e.pencatat)}</td>
        <td><button type="button" class="btn-bahaya btn-kecil" data-edit-expense="${e.id}">Koreksi</button> <button type="button" class="btn-bahaya btn-kecil" onclick="deleteExpense(${e.id})">Hapus</button></td>
      </tr>`
      )
      .join("") || '<tr><td colspan="6" class="kosong">Belum ada catatan pengeluaran.</td></tr>';

  const today = new Date(Date.now()+25200000).toISOString().slice(0,10);
  root.innerHTML = `
    <div class="dash-heading"><h2>Pengeluaran Operasional</h2><p>Catat belanja bahan, gas, listrik, kemasan, dan biaya operasional lainnya.</p></div>
    <div class="grid-2" style="gap:16px;margin-bottom:16px">
      <div class="kartu">
        <div class="card-header"><h3>Catat Pengeluaran Baru</h3></div>
        <label>Kategori <input id="e-kat" type="text" placeholder="Belanja bahan, Gas, Listrik, Kemasan" /></label>
        <div class="grid-2">
          <label>Nominal (Rp) <input id="e-nom" type="number" min="1" /></label>
          <label>Tanggal <input id="e-tgl" type="date" value="${today}" /></label>
        </div>
        <label>Keterangan <input id="e-ket" type="text" placeholder="Detail pengeluaran" /></label>
        <p id="e-err" class="error"></p>
        <button type="button" id="btn-e-save" style="margin-top:8px">Simpan Pengeluaran</button>
      </div>
      <div class="kartu">
        <div class="card-header"><h3>Ringkasan Pengeluaran</h3></div>
        <div style="font-size:26px;font-weight:700;color:var(--danger)" class="tabular">${formatRupiah(total)}</div>
        <p style="color:var(--text-muted);font-size:13px">Total dari ${rows.length} catatan pengeluaran operasional.</p>
      </div>
    </div>
    <div class="kartu">
      <div class="tabel-wrap">
        <table class="data">
          <thead><tr><th>Tanggal</th><th>Kategori</th><th>Nominal</th><th>Keterangan</th><th>Pencatat</th><th>Aksi</th></tr></thead>
          <tbody>${trs}</tbody>
        </table>
      </div>
    </div>
  `;

  let editing=null;
  root.querySelectorAll('[data-edit-expense]').forEach(btn=>btn.onclick=()=>{
    editing=rows.find(e=>e.id===Number(btn.dataset.editExpense));
    for(const [field,k] of Object.entries({kat:'kategori',nom:'nominal',tgl:'tanggal',ket:'keterangan'}))
      document.getElementById('e-'+field).value=editing[k];
    document.getElementById('btn-e-save').textContent='Simpan koreksi';
    document.getElementById('e-kat').focus();
  });
  document.getElementById("btn-e-save").onclick = async () => {
    const errEl = document.getElementById("e-err");
    errEl.textContent = "";
    try {
      await apiJson("/api/admin/expenses"+(editing?"/"+editing.id:""), {
        method: editing?"PUT":"POST",
        body: JSON.stringify({
          kategori: document.getElementById("e-kat").value,
          nominal: Number(document.getElementById("e-nom").value),
          tanggal: document.getElementById("e-tgl").value,
          keterangan: document.getElementById("e-ket").value,
        }),
      });
      showToast("Pengeluaran dicatat.");
      loadTab("pengeluaran");
    } catch (e) {
      errEl.textContent = e.message;
    }
  };
}

window.deleteExpense = async function (id) {
  await apiJson(`/api/admin/expenses/${id}`, { method: "DELETE" });
  showToast("Catatan pengeluaran dihapus.");
  loadTab("pengeluaran");
};

// ==================== 6. LAPORAN & EKSPOR ====================
async function renderLaporan(root, dari = "", sampai = "") {
  const qs = new URLSearchParams();
  if (dari) qs.set("dari", dari);
  if (sampai) qs.set("sampai", sampai);
  const l = await apiJson(`/api/laporan${qs.toString() ? `?${qs}` : ""}`);

  const counts=['jumlah_pesanan','total_item_terjual','modal_kosong','tertunda','perlu_rekonsiliasi'];
  const names={pendapatan:'Penerimaan kas bersih',modal:'Harga pokok bersih',modal_kosong:'Baris tanpa modal',total_subtotal:'Bruto produk',laba_bersih:'Estimasi laba bersih'};
  const fields=Object.entries(l).filter(([,v])=>typeof v==='number').map(([k,v])=>
    '<tr><td>'+(names[k]||k.replaceAll('_',' '))+'</td><td>'+ (counts.includes(k)?v:formatRupiah(v))+'</td></tr>').join('');
  const events=l.transaksi.map(row=>'<tr>'+Object.values(row).map(v=>'<td>'+escHtml(v)+'</td>').join('')+'</tr>').join('');
  root.innerHTML=`<section class="kartu"><h2>Laporan penjualan</h2>
    <form id="range" class="no-print"><label>Dari (WIB)<input type="date" value="${escHtml(dari)}" name="dari"></label>
    <label>Sampai (WIB)<input type="date" value="${escHtml(sampai)}" name="sampai"></label>
    <button>Terapkan</button> <a class="btn" href="/api/laporan/export.csv?${qs}">Unduh CSV</a> <button type="button" onclick="print()">Cetak</button></form>
    <p>${escHtml(dari||'Awal')} hingga ${escHtml(sampai||'sekarang')} WIB · Pembayaran dan refund sesuai waktu pencatatan masing-masing.</p>
    ${l.modal_kosong?'<strong>Data modal belum lengkap.</strong>':''}
    <table class="data"><tbody>${fields}</tbody></table>
    <h3>Rekonsiliasi</h3><p>Periksa bukti transaksi lama berlabel Periksa sebelum menghitungnya sebagai penerimaan.</p>
    <div class="tabel-wrap"><table class="data"><thead><tr><th>Kode</th><th>WIB</th><th>Status</th><th>Kanal</th><th>Metode</th><th>Kasir</th><th>Rp</th><th>Selisih</th><th>Alasan</th></tr></thead><tbody>${events}</tbody></table></div></section>`;
  root.querySelector('#range').onsubmit=e=>{
    e.preventDefault();
    renderLaporan(root,e.target.elements.dari.value,e.target.elements.sampai.value).catch(err=>showToast(err.message,"error"));
  };
}

async function renderPengguna(root) {
  const [users, roles] = await Promise.all([apiJson("/api/admin/users"), apiJson("/api/admin/roles")]);
  adminRoles = roles;

  const rows = users
    .map(
      (u) => `
      <tr>
        <td class="mono"><strong>${escHtml(u.username)}</strong></td>
        <td>${escHtml(u.nama)}<br/><small style="color:var(--text-muted)">${escHtml(u.email)}</small></td>
        <td><span class="badge badge-biru">${escHtml(u.role)}</span></td>
        <td><span class="badge ${u.aktif ? "badge-hijau" : "badge-abu"}">${u.aktif ? "Aktif" : "Nonaktif"}</span></td>
        <td><button type="button" class="btn-sekunder btn-kecil" onclick='editUserModal(${escHtml(JSON.stringify(u))})'>Edit</button></td>
      </tr>`
    )
    .join("");

  root.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
      <div class="dash-heading" style="margin:0"><h2>Pengguna & Hak Akses</h2><p>Kelola akun Owner/Admin, Kasir, dan Staf Dapur.</p></div>
      <button type="button" onclick="addUserModal()">+ Pengguna Baru</button>
    </div>
    <div class="kartu">
      <div class="tabel-wrap">
        <table class="data">
          <thead><tr><th>Username</th><th>Nama</th><th>Role</th><th>Status</th><th>Aksi</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>
  `;
}

window.addUserModal = function () {
  const opts = adminRoles.map((r) => `<option value="${escHtml(r.name)}">${escHtml(r.name)}</option>`).join("");
  openModal(`
    <h3 style="margin-top:0">Tambah Pengguna</h3>
    <label>Username <input id="m-u-user" type="text" /></label>
    <label>Nama Lengkap <input id="m-u-nama" type="text" /></label>
    <label>Email <input id="m-u-email" type="email" /></label>
    <label>Role <select id="m-u-role">${opts}</select></label>
    <label>Password (min. 12 karakter) <input id="m-u-pass" type="password" /></label>
    <p id="m-err" class="error"></p>
    <div style="display:flex;gap:8px;margin-top:12px">
      <button type="button" id="m-u-save">Simpan</button>
      <button type="button" class="btn-sekunder" onclick="closeModal()">Batal</button>
    </div>
  `);
  document.getElementById("m-u-save").onclick = async () => {
    try {
      await apiJson("/api/admin/users", {
        method: "POST",
        body: JSON.stringify({
          username: document.getElementById("m-u-user").value,
          nama: document.getElementById("m-u-nama").value,
          email: document.getElementById("m-u-email").value,
          role: document.getElementById("m-u-role").value,
          password: document.getElementById("m-u-pass").value,
        }),
      });
      closeModal();
      showToast("Pengguna baru berhasil dibuat.");
      loadTab("pengguna");
    } catch (e) {
      document.getElementById("m-err").textContent = e.message;
    }
  };
};

window.editUserModal = function (u) {
  const opts = adminRoles
    .map((r) => `<option value="${escHtml(r.name)}" ${r.name === u.role ? "selected" : ""}>${escHtml(r.name)}</option>`)
    .join("");
  openModal(`
    <h3 style="margin-top:0">Ubah Pengguna: ${escHtml(u.username)}</h3>
    <label>Nama Lengkap <input id="m-u-nama" type="text" value="${escHtml(u.nama)}" /></label>
    <label>Email <input id="m-u-email" type="email" value="${escHtml(u.email)}" /></label>
    <label>Role <select id="m-u-role">${opts}</select></label>
    <label>Password Baru (opsional) <input id="m-u-pass" type="password" /></label>
    <label class="checkbox-mahasiswa"><input id="m-u-aktif" type="checkbox" ${u.aktif ? "checked" : ""} /> Akun Aktif</label>
    <p id="m-err" class="error"></p>
    <div style="display:flex;gap:8px;margin-top:12px">
      <button type="button" id="m-u-save">Simpan</button>
      <button type="button" class="btn-sekunder" onclick="closeModal()">Batal</button>
    </div>
  `);
  document.getElementById("m-u-save").onclick = async () => {
    try {
      await apiJson(`/api/admin/users/${u.id}`, {
        method: "PUT",
        body: JSON.stringify({
          nama: document.getElementById("m-u-nama").value,
          email: document.getElementById("m-u-email").value,
          role: document.getElementById("m-u-role").value,
          aktif: document.getElementById("m-u-aktif").checked,
          password: document.getElementById("m-u-pass").value || undefined,
        }),
      });
      closeModal();
      showToast("Data pengguna diperbarui.");
      loadTab("pengguna");
    } catch (e) {
      document.getElementById("m-err").textContent = e.message;
    }
  };
};

// ==================== 8. PENGATURAN ====================
async function renderPengaturan(root) {
  const s = await apiJson("/api/admin/settings");
  root.innerHTML = `
    <div class="dash-heading"><h2>Pengaturan Sistem</h2><p>Konfigurasi identitas kantin, aturan pajak, biaya layanan, dan diskon mahasiswa UMM.</p></div>
    <div class="kartu">
      <div class="grid-2">
        <label>Nama Kantin <input id="s-nama" type="text" value="${escHtml(s.nama_kantin)}" /></label>
        <label>Alamat Kantin <input id="s-alamat" type="text" value="${escHtml(s.alamat_kantin)}" /></label>
      </div>
      <div class="grid-2">
        <label>Biaya Layanan (Rp) <input id="s-layanan" type="number" value="${escHtml(s.biaya_layanan)}" /></label>
      </div>

      <hr style="margin:18px 0;border:0;border-top:1px solid var(--border)" />
      <h3 style="margin:0 0 8px;font-size:14.5px">Aturan Pajak</h3>
      <label class="checkbox-mahasiswa">
        <input id="s-pajak-aktif" type="checkbox" ${s.pajak_aktif === "true" ? "checked" : ""} /> Aktifkan Pajak
      </label>
      <div class="grid-3">
        <label>Tarif Pajak (%) <input id="s-pajak-persen" type="number" step="0.1" value="${escHtml(s.pajak_persen)}" /></label>
        <label>Dasar Pengenaan Pajak
          <select id="s-pajak-dasar">
            <option value="setelah_diskon" ${s.pajak_dasar === "setelah_diskon" ? "selected" : ""}>Setelah Diskon</option>
            <option value="sebelum_diskon" ${s.pajak_dasar === "sebelum_diskon" ? "selected" : ""}>Sebelum Diskon</option>
          </select>
        </label>
        <label>Pembulatan Pajak
          <select id="s-pajak-bulat">
            <option value="round" ${s.pajak_pembulatan === "round" ? "selected" : ""}>Terdekat</option>
            <option value="floor" ${s.pajak_pembulatan === "floor" ? "selected" : ""}>Ke Bawah</option>
            <option value="ceil" ${s.pajak_pembulatan === "ceil" ? "selected" : ""}>Ke Atas</option>
          </select>
        </label>
      </div>

      <hr style="margin:18px 0;border:0;border-top:1px solid var(--border)" />
      <h3 style="margin:0 0 8px;font-size:14.5px">Aturan Diskon Mahasiswa UMM</h3>
      <label class="checkbox-mahasiswa">
        <input id="s-mhs-aktif" type="checkbox" ${s.diskon_mahasiswa_aktif === "true" ? "checked" : ""} /> Aktifkan Diskon Mahasiswa UMM
      </label>
      <div class="grid-2">
        <label>Persentase Diskon (%) <input id="s-mhs-persen" type="number" step="0.1" value="${escHtml(s.diskon_mahasiswa_persen)}" /></label>
        <label>Maksimal Diskon per Pesanan (Rp) <input id="s-mhs-maks" type="number" value="${escHtml(s.diskon_mahasiswa_maks)}" /></label>
      </div>

      <hr style="margin:18px 0;border:0;border-top:1px solid var(--border)" />
      <label class="checkbox-mahasiswa">
        <input id="s-jeda" type="checkbox" ${s.jeda==='true'?'checked':''}> Jeda pemesanan
      </label>
      ${Object.entries({kontak:'Kontak publik',jam:'Jam Senin–Minggu, pisahkan dengan koma (07:00-16:00 atau - jika tutup)',libur:'Hari libur, pisahkan dengan koma (YYYY-MM-DD)',metode:'Metode dipisah koma (tunai,qris,transfer)',reservasi:'Reservasi dalam menit',batas_menit:'Hentikan pesanan berapa menit sebelum tutup'}).map(([k,label])=>'<label>'+label+'<input data-opt="'+k+'" value="'+escHtml(s[k])+'"></label>').join('')}

      <button type="button" id="btn-s-save" style="margin-top:14px">Simpan Pengaturan</button>
    </div>
  `;

  document.getElementById("btn-s-save").onclick = async () => {
    try {await apiJson("/api/admin/settings", {
      method: "PUT",
      body: JSON.stringify({
        nama_kantin: document.getElementById("s-nama").value,
        alamat_kantin: document.getElementById("s-alamat").value,
        biaya_layanan: document.getElementById("s-layanan").value,
        pajak_aktif: String(document.getElementById("s-pajak-aktif").checked),
        pajak_persen: document.getElementById("s-pajak-persen").value,
        pajak_dasar: document.getElementById("s-pajak-dasar").value,
        pajak_pembulatan: document.getElementById("s-pajak-bulat").value,
        diskon_mahasiswa_aktif: String(document.getElementById("s-mhs-aktif").checked),
        diskon_mahasiswa_persen: document.getElementById("s-mhs-persen").value,
        diskon_mahasiswa_maks: document.getElementById("s-mhs-maks").value,
        jeda:String(document.getElementById('s-jeda').checked),
        ...Object.fromEntries([...root.querySelectorAll('[data-opt]')].map(i=>[i.dataset.opt,i.value.trim()])),
      }),
    });
    } catch(e){showToast(e.message,"error");return}
    const brandEl = document.getElementById("sidebar-brand-name");
    if (brandEl) brandEl.textContent = document.getElementById("s-nama").value;
    showToast("Pengaturan berhasil disimpan.");
  };
}

// ==================== 9. AUDIT LOG & BACKUP ====================
async function renderAuditBackup(root) {
  const logs = await apiJson("/api/admin/activity-logs");
  const rows =
    logs
      .map(
        (l) => `
      <tr>
        <td>${formatTanggal(l.created_at)}</td>
        <td><strong>${escHtml(l.username)}</strong></td>
        <td><span class="badge badge-abu">${escHtml(l.aksi)}</span></td>
        <td class="mono">${escHtml(l.objek)}</td>
        <td>${escHtml(l.detail)}</td>
      </tr>`
      )
      .join("") || '<tr><td colspan="5" class="kosong">Belum ada catatan aktivitas.</td></tr>';

  root.innerHTML = `
    <div class="dash-heading"><h2>Audit Log & Backup Database</h2><p>Pantau riwayat aktivitas penting serta lakukan pencadangan atau pemulihan data.</p></div>
    <div class="kartu" style="margin-bottom:16px">
      <div class="card-header"><h3>Backup & Pemulihan Database</h3></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
        <button type="button" id="btn-dl-backup">Unduh Backup (.json)</button>
        <input type="file" id="file-restore" accept=".json,application/json" style="width:auto;margin:0" />
        <button type="button" id="btn-restore" class="btn-bahaya">Pulihkan Database</button>
      </div>
    </div>

    <div class="kartu">
      <div class="card-header"><h3>Aktivitas terbaru</h3><label>Filter log<input id="logFilter" type="search"></label></div>
      <div class="tabel-wrap">
        <table class="data">
          <thead><tr><th>Waktu</th><th>Pengguna</th><th>Aksi</th><th>Objek</th><th>Detail</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>
  `;

  root.querySelector('#logFilter').oninput=e=>root.querySelectorAll('tbody tr').forEach(tr=>tr.hidden=!tr.textContent.toLowerCase().includes(e.target.value.toLowerCase()));
  document.getElementById("btn-dl-backup").onclick = () => {
    window.location.href = "/api/admin/backup";
  };
  document.getElementById("btn-restore").onclick = async () => {
    const file = document.getElementById("file-restore").files[0];
    if (!file) {
      showToast("Pilih file backup .json terlebih dahulu.", "error");
      return;
    }
    openModal(`
      <h3 style="margin-top:0">Konfirmasi Pemulihan Database</h3>
      <p>Seluruh data saat ini akan ditimpa dengan isi file backup <strong>${escHtml(file.name)}</strong>. Lanjutkan?</p>
      <div style="display:flex;gap:8px;margin-top:14px">
        <button type="button" class="btn-bahaya" id="m-res-ok">Ya, Pulihkan</button>
        <button type="button" class="btn-sekunder" onclick="closeModal()">Batal</button>
      </div>
    `);
    document.getElementById("m-res-ok").onclick = async () => {
      try {
        const parsed = JSON.parse(await file.text());
        await apiJson("/api/admin/restore", { method: "POST", body: JSON.stringify(parsed) });
        closeModal();
        showToast("Database berhasil dipulihkan.");
        location.href="/login.html";
      } catch (e) {
        closeModal();
        showToast(e.message, "error");
      }
    };
  };
}

initAdmin();
