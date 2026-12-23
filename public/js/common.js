// Utilitas bersama: Ikon seragam, SupaPOS App Shell, toast, dan smooth SVG chart.

const ICONS = {
  brand: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h18"/><path d="M5 12a7 7 0 0 0 14 0"/><path d="M9 5c0 1.5-1 2-1 3.5"/><path d="M12 4c0 1.5-1 2-1 3.5"/><path d="M15 5c0 1.5-1 2-1 3.5"/><path d="M7 19h10"/></svg>`,
  menu: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/></svg>`,
  bell: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`,
  dashboard: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>`,
  pos: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>`,
  kitchen: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 13.87A4 4 0 0 1 7.41 6a5.11 5.11 0 0 1 1.05-1.54 5 5 0 0 1 7.08 0A5.11 5.11 0 0 1 16.59 6 4 4 0 0 1 18 13.87V21H6Z"/><line x1="6" y1="17" x2="18" y2="17"/></svg>`,
  products: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>`,
  stock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 20h20"/><path d="M5 20V8l7-4 7 4v12"/><path d="M9 20v-6h6v6"/></svg>`,
  history: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M8 7h8"/><path d="M8 11h8"/><path d="M8 15h5"/></svg>`,
  expenses: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/></svg>`,
  reports: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>`,
  users: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
  settings: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>`,
  audit: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/></svg>`,
  store: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/></svg>`,
  trash: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`,
  logout: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`,
  search: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`,
  dollar: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`,
  card: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>`,
  alert: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
};

function escHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatTanggal(iso) {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("id-ID", {
    timeZone:"Asia/Jakarta",day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function nowClockString() {
  return new Date().toLocaleString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function labelStatusBayar(st) {
  const map = {
    paid: { text: "Lunas", cls: "badge-hijau" },
    expired: { text: "Kedaluwarsa", cls:"badge-merah" },
    pending: { text: "Menunggu Pembayaran", cls: "badge-kuning" },
    failed: { text: "Gagal", cls: "badge-merah" },
    cancelled: { text: "Dibatalkan", cls: "badge-merah" },
    refunded: { text: "Refund", cls: "badge-abu" },
  };
  return map[st] || { text: st || "-", cls: "badge-abu" };
}

function labelStatusDapur(st) {
  const map = {
    menunggu_bayar: { text: "Menunggu Bayar", cls: "badge-abu" },
    baru: { text: "Baru", cls: "badge-biru" },
    diproses: { text: "Diproses", cls: "badge-kuning" },
    siap_diambil: { text: "Siap Diambil", cls: "badge-hijau" },
    selesai: { text: "Selesai", cls: "badge-abu" },
    dibatalkan: { text: "Dibatalkan", cls: "badge-merah" },
  };
  return map[st] || { text: st || "-", cls: "badge-abu" };
}

function renderMenuThumb(item) {
  if (item.foto) {
    return `<img class="foto-produk" src="${escHtml(item.foto)}" alt="${escHtml(item.nama)}" />`;
  }
  const kat = String(item.kategori || "").toLowerCase();
  let katCls = "kat-makanan";
  let svg = ICONS.brand;
  if (kat.includes("minum")) {
    katCls = "kat-minuman";
    svg = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8h12l-1.5 11a2 2 0 0 1-2 1.8h-5a2 2 0 0 1-2-1.8L6 8Z"/><path d="M5 8h14"/><path d="M12 8V4l3-1"/></svg>`;
  } else if (kat.includes("camil") || kat.includes("snack")) {
    katCls = "kat-camilan";
    svg = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><circle cx="9.5" cy="10" r="1"/><circle cx="14.5" cy="10.5" r="1"/><circle cx="11.5" cy="14.5" r="1"/></svg>`;
  }
  return `
    <div class="menu-thumb ${katCls}">
      ${svg}
      <span class="sku-tag" style="font-size:11px;opacity:.8">${escHtml(item.sku || item.kategori)}</span>
    </div>
  `;
}

/**
 * Render grafik kurva halus SVG ala SupaPOS dari data penjualan nyata.
 */
function renderSmoothAreaChartSvg(series) {
  if (!series || series.length === 0) {
    return '<p class="kosong" style="padding:24px 0;text-align:center">Belum ada transaksi lunas pada periode ini.</p>';
  }
  const W = 540;
  const H = 195;
  const padL = 54;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const vals = series.map((s) => Number(s.omzet || 0));
  const maxVal = Math.max(1000, ...vals);
  const niceMax = Math.ceil(maxVal / 10000) * 10000 || maxVal;

  const pts = series.map((s, idx) => {
    const x = series.length === 1 ? padL + innerW / 2 : padL + (idx / (series.length - 1)) * innerW;
    const y = padT + innerH - (Number(s.omzet || 0) / niceMax) * innerH;
    return { x, y, label: s.label, val: Number(s.omzet || 0), trx: s.transaksi || 0 };
  });

  function smoothPath(points) {
    if (points.length === 1) return `M ${points[0].x - 24} ${points[0].y} L ${points[0].x + 24} ${points[0].y}`;
    let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const cx = ((p0.x + p1.x) / 2).toFixed(1);
      d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    return d;
  }

  const lineD = smoothPath(pts);
  const lastX = pts.length === 1 ? pts[0].x + 24 : pts[pts.length - 1].x;
  const firstX = pts.length === 1 ? pts[0].x - 24 : pts[0].x;
  const areaD = `${lineD} L ${lastX.toFixed(1)} ${(padT + innerH).toFixed(1)} L ${firstX.toFixed(1)} ${(padT + innerH).toFixed(1)} Z`;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const y = padT + innerH - t * innerH;
    const v = Math.round(niceMax * t);
    const lbl = v >= 1000 ? `${Math.round(v / 1000)}rb` : String(v);
    return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#EEF2EF" stroke-width="1"/>
            <text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="10.5" fill="#8B9690">${lbl}</text>`;
  });

  const xLabels = pts.map(
    (p) => `<text x="${p.x.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="10.5" fill="#8B9690">${escHtml(p.label)}</text>`
  );

  const dots = pts.map(
    (p) =>
      `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="#10B981" stroke="#fff" stroke-width="2"><title>${escHtml(
        p.label
      )}: ${formatRupiah(p.val)} (${p.trx} trx)</title></circle>`
  );

  return `
    <div class="svg-chart-wrap">
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <defs>
          <linearGradient id="supaAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#10B981" stop-opacity="0.22"/>
            <stop offset="100%" stop-color="#10B981" stop-opacity="0.01"/>
          </linearGradient>
        </defs>
        ${yTicks.join("")}
        <path d="${areaD}" fill="url(#supaAreaGrad)"/>
        <path d="${lineD}" fill="none" stroke="#134436" stroke-width="2.4" stroke-linecap="round"/>
        ${xLabels.join("")}
        ${dots.join("")}
      </svg>
    </div>
  `;
}

function showToast(message, type = "success") {
  let stack = document.getElementById("toast-stack");
  if (!stack) {
    stack = document.createElement("div");
    stack.id = "toast-stack";
    stack.className = "toast-stack";
    document.body.appendChild(stack);
  }
  const el = document.createElement("div");
  el.className = "toast" + (type === "error" ? " error" : "");
  el.textContent = message;
  stack.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

async function apiJson(url, options = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  let data = null;
  const text = await res.text();
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text || "Respon server tidak valid." };
  }
  if (!res.ok) {
    const err = new Error((data && data.error) || `HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

async function initAuthHeader(navElementId = "main-nav") {
  try {
    const [info, auth] = await Promise.all([apiJson("/api/info"), apiJson("/api/auth/me")]);
    const brandEl = document.getElementById("nama-kantin");
    if (brandEl && info.nama_kantin) brandEl.textContent = info.nama_kantin;

    const nav = document.getElementById(navElementId);
    if (nav) {
      const user = auth.user;
      const curPath = window.location.pathname || "/";
      const link = (href, label) => {
        const isAktif = href === "/" ? curPath === "/" || curPath === "/index.html" : curPath === href;
        return `<a href="${href}" class="${isAktif ? "aktif" : ""}">${label}</a>`;
      };

      const links = [link("/", "Menu")];
      if (user && (user.role === "owner" || user.role === "kasir")) {
        links.push(link("/pos.html", "Kasir POS"));
      }
      if (user && (user.role === "owner" || user.role === "kasir" || user.role === "dapur")) {
        links.push(link("/dapur.html", "Dapur"));
      }
      if(user?.role==="owner") links.push(link("/laporan.html", "Laporan Penjual"));
      if (user && user.role === "owner") {
        links.push(link("/admin.html", "Admin"));
      }
      if (user) {
        links.push(
          `<span class="supa-user-chip"><span class="supa-avatar">${escHtml(
            user.nama.charAt(0).toUpperCase()
          )}</span><span>${escHtml(user.nama)}</span> <button type="button" class="btn-sekunder btn-kecil" id="btn-global-logout" style="padding:3px 9px">Keluar</button></span>`
        );
      } else {
        links.push(link("/login.html", "Login Staf"));
      }
      nav.innerHTML = links.join(" ");
      const logoutBtn = document.getElementById("btn-global-logout");
      if (logoutBtn) {
        logoutBtn.addEventListener("click", async () => {
          await apiJson("/api/auth/logout", { method: "POST" });
          window.location.href = "/login.html";
        });
      }
    }
    return { info, user: auth.user };
  } catch {
    return { info: null, user: null };
  }
}

/**
 * Inisialisasi SupaPOS Shell: Topbar gelap full-width + Sidebar Forest Green + Jam Live.
 */
async function initAppShell({ pageTitle, activeKey = "", onTabSelect = null }) {
  const [info, auth] = await Promise.all([apiJson("/api/info"), apiJson("/api/auth/me")]);
  const user = auth.user;
  if (!user) {
    window.location.href = "/login.html";
    return null;
  }

  const brandName = (info && info.nama_kantin) || "Kantin Reyhan";
  const brandEl = document.getElementById("sidebar-brand-name");
  if (brandEl) brandEl.textContent = brandName;

  const welcomeEl = document.getElementById("topbar-page-title");
  if (welcomeEl) welcomeEl.textContent = pageTitle || `Selamat datang, ${user.nama}!`;

  const clockEl = document.getElementById("topbar-date");
  if (clockEl) {
    clockEl.textContent = nowClockString();
    if (!window.__clockStarted) {
      window.__clockStarted = true;
      setInterval(() => {
        const el = document.getElementById("topbar-date");
        if (el) el.textContent = nowClockString();
      }, 1000);
    }
  }

  const userEl = document.getElementById("topbar-user");
  if (userEl) {
    const notifTarget = user.role === "owner" ? "/admin.html#stok" : "/dapur.html";
    userEl.innerHTML = `
      <a href="${notifTarget}" class="icon-pill-btn" title="Notifikasi Stok / Antrean" id="topbar-bell">
        ${ICONS.bell}
        <span class="notif-dot" id="topbar-notif-count" style="display:none">0</span>
      </a>
      <div class="supa-user-chip">
        <div class="supa-avatar">${escHtml(user.nama.charAt(0).toUpperCase())}</div>
        <div class="supa-user-meta">
          <strong>${escHtml(user.nama)}</strong>
          <span>${escHtml(user.role)}</span>
        </div>
      </div>
    `;
    // Hitung notifikasi nyata (stok menipis untuk owner, antrean baru untuk staf)
    try {
      if (user.role === "owner") {
        const dash = await apiJson("/api/dashboard");
        const cnt = (dash.stok_menipis || []).length;
        const dot = document.getElementById("topbar-notif-count");
        if (dot && cnt > 0) {
          dot.textContent = String(cnt);
          dot.style.display = "grid";
        }
      } else {
        const kds = await apiJson("/api/kitchen/orders");
        const cnt = kds.filter((x) => x.status_dapur === "baru").length;
        const dot = document.getElementById("topbar-notif-count");
        if (dot && cnt > 0) {
          dot.textContent = String(cnt);
          dot.style.display = "grid";
        }
      }
    } catch {
      // Abaikan jika tidak tersedia
    }
  }

  const navEl = document.getElementById("sidebar-nav");
  if (navEl) {
    const items = [];
    if (user.role === "owner") {
      items.push({ tab: "dashboard", href: "/admin.html#dashboard", icon: ICONS.dashboard, label: "Dashboard" });
      items.push({ tab: "transaksi", href: "/admin.html#transaksi", icon: ICONS.history, label: "Penjualan & Riwayat" });
      items.push({ tab: "produk", href: "/admin.html#produk", icon: ICONS.products, label: "Produk & Kategori" });
      items.push({ tab: "stok", href: "/admin.html#stok", icon: ICONS.stock, label: "Manajemen Stok" });
      items.push({ tab: "pengeluaran", href: "/admin.html#pengeluaran", icon: ICONS.expenses, label: "Pengeluaran" });
      items.push({ tab: "laporan", href: "/admin.html#laporan", icon: ICONS.reports, label: "Laporan" });
      items.push({ tab: "pengguna", href: "/admin.html#pengguna", icon: ICONS.users, label: "Pengguna" });
      items.push({ tab: "pengaturan", href: "/admin.html#pengaturan", icon: ICONS.settings, label: "Pengaturan" });
      items.push({ tab: "audit", href: "/admin.html#audit", icon: ICONS.audit, label: "Audit & Backup" });
    }
    items.push({ section: "Operasional" });
    if (user.role === "owner" || user.role === "kasir") {
      items.push({ key: "pos", href: "/pos.html", icon: ICONS.pos, label: "Kasir (POS)" });
    }
    items.push({ key: "dapur", href: "/dapur.html", icon: ICONS.kitchen, label: "Pesanan Dapur" });
    items.push({ key: "store", href: "/", icon: ICONS.store, label: "Menu Publik" });

    navEl.innerHTML = items
      .map((it) => {
        if (it.section) return `<div class="sidebar-section">${it.section}</div>`;
        const isAct = (it.tab && it.tab === activeKey) || (it.key && it.key === activeKey);
        if (it.tab && onTabSelect) {
          return `<button type="button" class="nav-item ${isAct ? "aktif" : ""}" data-tab="${it.tab}">${it.icon}<span>${it.label}</span></button>`;
        }
        return `<a class="nav-item ${isAct ? "aktif" : ""}" href="${it.href}">${it.icon}<span>${it.label}</span></a>`;
      })
      .join("");

    if (onTabSelect) {
      navEl.addEventListener("click", (e) => {
        const btn = e.target.closest("button[data-tab]");
        if (!btn) return;
        navEl.querySelectorAll(".nav-item").forEach((b) => b.classList.remove("aktif"));
        btn.classList.add("aktif");
        closeMobileSidebar();
        onTabSelect(btn.dataset.tab);
      });
    }
  }

  const logoutBtn = document.getElementById("btn-sidebar-logout");
  if (logoutBtn) {
    logoutBtn.innerHTML = `${ICONS.logout}<span>Keluar</span>`;
    logoutBtn.addEventListener("click", async () => {
      await apiJson("/api/auth/logout", { method: "POST" });
      window.location.href = "/login.html";
    });
  }

  const mobBtn = document.getElementById("btn-menu-mobile");
  const overlay = document.getElementById("sidebar-overlay");
  const sidebar = document.getElementById("app-sidebar");
  function closeMobileSidebar() {
    if (sidebar) sidebar.classList.remove("open");
    if (overlay) overlay.classList.remove("open");
  }
  if (mobBtn && sidebar && overlay) {
    mobBtn.innerHTML = ICONS.menu;
    mobBtn.addEventListener("click", () => {
      sidebar.classList.toggle("open");
      overlay.classList.toggle("open");
    });
    overlay.addEventListener("click", closeMobileSidebar);
  }

  return { info, user };
}
