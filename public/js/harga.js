// Perhitungan harga di BROWSER, untuk ditampilkan ke pembeli/kasir sebelum transaksi.
// Mendukung konfigurasi dinamis dari /api/info serta nilai default yang konsisten dengan server.

const DEFAULT_HARGA_CFG = {
  pajak_aktif: true,
  pajak_persen: 10,
  pajak_dasar: "setelah_diskon",
  pajak_pembulatan: "round",
  biaya_layanan: 2000,
  diskon_mahasiswa_aktif: true,
  diskon_mahasiswa_persen: 10,
  diskon_mahasiswa_maks: 10000,
};

function roundBrowserWithMode(value, mode) {
  if (mode === "floor") return Math.floor(value);
  if (mode === "ceil") return Math.ceil(value);
  return Math.round(value);
}

// keranjang: [{ id, nama, harga, jumlah }]
function hitungRincianBrowser(keranjang, mahasiswa = false, customCfg = null) {
  const cfg = Object.assign({}, DEFAULT_HARGA_CFG, customCfg || {});
  if (!keranjang || keranjang.length === 0) {
    return { subtotal: 0, diskon: 0, pajak: 0, biaya_layanan: 0, total: 0 };
  }

  const subtotal = keranjang.reduce((jml, item) => jml + Number(item.harga) * Number(item.jumlah), 0);

  let diskon = 0;
  if (mahasiswa && cfg.diskon_mahasiswa_aktif && subtotal > 0) {
    const rawDiskon = Math.floor(subtotal * (Number(cfg.diskon_mahasiswa_persen) / 100));
    diskon = Number(cfg.diskon_mahasiswa_maks) > 0 ? Math.min(rawDiskon, Number(cfg.diskon_mahasiswa_maks)) : rawDiskon;
  }
  diskon = Math.min(diskon, subtotal);

  const dasarPajak = cfg.pajak_dasar === "sebelum_diskon" ? subtotal : Math.max(0, subtotal - diskon);
  const pajak = cfg.pajak_aktif
    ? roundBrowserWithMode(dasarPajak * (Number(cfg.pajak_persen) / 100), cfg.pajak_pembulatan)
    : 0;
  const biaya_layanan = subtotal>0 ? Number(cfg.biaya_layanan)||0 : 0;
  const total = subtotal - diskon + pajak + biaya_layanan;

  return { subtotal, diskon, pajak, biaya_layanan, total };
}

function formatRupiah(angka) {
  return "Rp" + Number(angka || 0).toLocaleString("id-ID");
}
