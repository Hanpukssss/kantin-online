// Perhitungan harga di SERVER.
// Server selalu menghitung ulang total supaya harga tidak bisa dicurangi dari browser.

const { MENU } = require("../data/menu");

const DEFAULT_CONFIG = {
  pajak_aktif: true,
  pajak_persen: 10,
  pajak_dasar: "setelah_diskon",
  pajak_pembulatan: "round",
  biaya_layanan: 2000,
  diskon_mahasiswa_aktif: true,
  diskon_mahasiswa_persen: 10,
  diskon_mahasiswa_maks: 10000,
};

function cariMenu(id) {
  return MENU.find((m) => m.id === Number(id));
}

function normalizeConfig(raw = {}) {
  const toBool = (v, def) => {
    if (v === undefined || v === null) return def;
    if (typeof v === "boolean") return v;
    return String(v).toLowerCase() === "true";
  };
  const toNum = (v, def) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : def;
  };
  return {
    pajak_aktif: toBool(raw.pajak_aktif, DEFAULT_CONFIG.pajak_aktif),
    pajak_persen: Math.max(0, toNum(raw.pajak_persen, DEFAULT_CONFIG.pajak_persen)),
    pajak_dasar: raw.pajak_dasar === "sebelum_diskon" ? "sebelum_diskon" : "setelah_diskon",
    pajak_pembulatan: ["floor", "ceil", "round"].includes(raw.pajak_pembulatan)
      ? raw.pajak_pembulatan
      : "round",
    biaya_layanan: Math.max(0, Math.round(toNum(raw.biaya_layanan, DEFAULT_CONFIG.biaya_layanan))),
    diskon_mahasiswa_aktif: toBool(raw.diskon_mahasiswa_aktif, DEFAULT_CONFIG.diskon_mahasiswa_aktif),
    diskon_mahasiswa_persen: Math.max(0, toNum(raw.diskon_mahasiswa_persen, DEFAULT_CONFIG.diskon_mahasiswa_persen)),
    diskon_mahasiswa_maks: Math.max(0, Math.round(toNum(raw.diskon_mahasiswa_maks, DEFAULT_CONFIG.diskon_mahasiswa_maks))),
  };
}

function roundWithMode(value, mode) {
  if (mode === "floor") return Math.floor(value);
  if (mode === "ceil") return Math.ceil(value);
  return Math.round(value);
}

/**
 * Hitung rincian transaksi dari daftar item.
 * items: [{ id, jumlah, harga? }]
 * mahasiswa: boolean
 * rawConfig: konfigurasi settings dari database (opsional)
 * extraDiscount: diskon promo tambahan jika ada (tidak menggandakan diskon mahasiswa)
 */
function hitungRincian(items, mahasiswa = false, rawConfig = {}, extraDiscount = null) {
  const cfg = normalizeConfig(rawConfig);

  let subtotal = 0;
  for (const item of items) {
    let harga = item.harga;
    if (harga === undefined || harga === null) {
      const menu = cariMenu(item.id);
      if (!menu) throw new Error(`Menu dengan id ${item.id} tidak ditemukan`);
      harga = menu.harga;
    }
    subtotal += Number(harga) * Number(item.jumlah);
  }

  let diskon = 0;
  if (mahasiswa && cfg.diskon_mahasiswa_aktif && subtotal > 0) {
    const rawDiskon = Math.floor(subtotal * (cfg.diskon_mahasiswa_persen / 100));
    diskon = cfg.diskon_mahasiswa_maks > 0 ? Math.min(rawDiskon, cfg.diskon_mahasiswa_maks) : rawDiskon;
  } else if (extraDiscount && subtotal > 0) {
    // Promo non-mahasiswa hanya diterapkan bila diskon mahasiswa tidak aktif/tidak dipakai (tidak ganda).
    if (extraDiscount.jenis === "persen") {
      const rawPromo = Math.floor(subtotal * (Number(extraDiscount.nilai) / 100));
      diskon = extraDiscount.maks_nominal > 0 ? Math.min(rawPromo, extraDiscount.maks_nominal) : rawPromo;
    } else if (extraDiscount.jenis === "nominal") {
      diskon = Math.min(Math.floor(Number(extraDiscount.nilai)), subtotal);
    }
  }
  diskon = Math.min(diskon, subtotal);

  const dasarPajak = cfg.pajak_dasar === "sebelum_diskon" ? subtotal : Math.max(0, subtotal - diskon);
  const pajak = cfg.pajak_aktif
    ? roundWithMode(dasarPajak * (cfg.pajak_persen / 100), cfg.pajak_pembulatan)
    : 0;
  const biaya_layanan = subtotal > 0 ? cfg.biaya_layanan : 0;
  const total = subtotal - diskon + pajak + biaya_layanan;

  return { subtotal, diskon, pajak, biaya_layanan, total };
}

module.exports = { hitungRincian, cariMenu, normalizeConfig, DEFAULT_CONFIG };
