# Kantin Online

Gunakan Node.js 24 LTS dengan SQLite bawaan. Pengujian lokal memakai Node.js 24.16.0. Jalankan satu proses server per basis data.

## Menjalankan di Windows

Dari PowerShell di direktori proyek, jalankan `npm ci` jika dependensi belum terpasang. Jalankan `npm test` untuk menguji data sintetis. Tes memerlukan akses HTTP loopback.

Saat pertama kali menjalankan aplikasi, buat akun pemilik dengan sandi unik minimal 12 karakter. Masukkan sandi lewat prompt supaya tidak tersimpan di riwayat perintah.

```powershell
$env:OWNER_USERNAME = 'pemilik'
$secret = Read-Host 'Sandi baru pemilik' -AsSecureString
$env:OWNER_PASSWORD = [System.Net.NetworkCredential]::new('', $secret).Password
try { npm start } finally { Remove-Item Env:OWNER_PASSWORD }
```

Buka [menu](http://localhost:3000/) atau [login staf](http://localhost:3000/login.html). Setelah akun pemilik aktif, cukup jalankan `npm start`. Variabel bootstrap tidak mengganti sandi pemilik yang sudah aktif. Untuk DB uji terpisah, tetapkan `$env:DB_PATH = 'data/uji.db'` sebelum menjalankan server. File .env tidak dibaca otomatis.

## Migrasi

1. Hentikan server lama dan salin basis data beserta berkas WAL dan SHM yang ada ke tempat aman. Uji lebih dulu pada salinan dengan DB_PATH terpisah. Jangan campur berkas antarversi.
2. Startup pertama mengenali skema POS lama, membuat salinan SQLite konsisten di sebelah DB lama dengan akhiran `.pre-v2-<waktu>.db`, lalu menambahkan kolom dan tabel. Siapkan ruang disk. Semua sesi lama dihapus. Akun bawaan dengan nama admin, kasir atau dapur dan domain kantinreyhan.id dinonaktifkan dan sandinya dikosongkan. Buat staf individual di panel pemilik atau atur ulang sandi sebelum mengaktifkan akun tersebut.
3. Struk lama dapat dicari lewat kasir. Pesanan lunas tanpa staf pada data lama, transaksi lama tertunda dan refund lama diberi tanda Periksa. Status asli tetap disimpan. Baris tersebut dikecualikan dari antrean dan penjualan terverifikasi. Cocokkan dengan bukti asli secara manual. Penyesuaian saldo historis perlu proses terpisah.
4. Jika perlu kembali ke versi lama, hentikan layanan dan jalankan versi lama dengan salinan sebelum migrasi di jalur baru. Rekonsiliasi transaksi setelah waktu salinan sebelum membuka kembali.

## Operasional

- Pemilik mengatur lokasi, kontak, jam Senin hingga Minggu, libur dan batas pemesanan dalam WIB. Nilai awal untuk pengujian adalah buka sepanjang hari dan tunai saja. Tetapkan jadwal nyata sebelum publikasi. Gunakan tujuh rentang seperti `07:00-15:00,07:00-15:00,07:00-15:00,07:00-15:00,07:00-15:00,-,-`. Rentang tidak melintasi tengah malam. Tanda minus menutup hari tersebut. Hari libur memakai YYYY-MM-DD dipisah koma.
- Periksa stok, harga modal, alergen dan foto setiap produk. Produk contoh memiliki stok awal 50 dan modal 0 berarti belum lengkap. Harga modal contoh dari versi lama perlu divalidasi. Masukkan URL foto asli di Produk. Gunakan gambar HTTPS terkompresi atau jalur lokal di public. Jika foto kosong atau gagal, katalog memakai ilustrasi.
- Server menghitung harga akhir. Diskon UMM awal 10% maksimal Rp10.000, pajak 10% setelah diskon, layanan Rp2.000. Kasir memeriksa bukti mahasiswa dan persetujuan harga normal bila ditolak.
- Keranjang tersimpan 24 jam. Checkout menahan stok selama 15 menit secara default. Tunjukkan kode ke kasir. Tautan privat berlaku tujuh hari, simpan hanya di perangkat pribadi. Nama dan catatan disamarkan setelah 30 hari pada akses API berikutnya.
- Kasir membuat reservasi untuk pembelian langsung atau mencari kode, lalu mengonfirmasi dana. QRIS dan transfer memerlukan pemeriksaan manual serta referensi. Jika koneksi terputus, cari kode yang sama dan periksa hasil sebelum mengulang. Hubungi pemilik untuk mencocokkan dana yang belum jelas.
- Dapur memproses transaksi lunas dan mencocokkan nomor antrean saat penyerahan. Nomor diulang setiap pergantian tanggal WIB. Saat ada refund, periksa kode lengkap sebelum menghentikan pesanan.
- Pemilik mencatat refund penuh segera setelah uang dikembalikan dengan metode asal. Pilih restok hanya jika barang layak dijual. Waktu pencatatan dipakai sebagai waktu refund. Laporan menghitung penjualan produk setelah diskon dan refund produk, dikurangi harga pokok bersih dan pengeluaran. Biaya pembayaran ditampilkan terpisah. Penerimaan kas mencakup pajak dan biaya layanan.

## Deployment dan pemulihan

- Gunakan `npm ci --omit=dev`, `npm start`, `NODE_ENV=production`, HTTPS dan volume persisten dengan DB_PATH absolut di luar public. Untuk satu reverse proxy tepercaya, tetapkan TRUST_PROXY=1 dan teruskan Host serta X-Forwarded-Proto. Blokir akses langsung ke port aplikasi. Hindari pencatatan isi permintaan, cookie dan header privat.
- Sertakan hanya package.json, package-lock.json, server.js, lib, db, public dan data/menu.js dalam paket kode. Jangan unggah folder data, .env, DB, salinan, kredensial, log atau transaksi asli. Simpan rahasia di pengelola rahasia dan hapus OWNER_PASSWORD dari konfigurasi setelah bootstrap.
- Jadwalkan `npm run backup` setidaknya setiap 24 jam melalui penjadwal host di direktori proyek dengan DB_PATH yang sama dan BACKUP_DIR pada media terlindungi. Cadangan JSON versi 2 berisi data transaksi dan hash sandi. Batasi akses, enkripsi penyimpanan, salin ke media terpisah dan pantau keberhasilan serta ruang disk. Tombol unduh di Audit juga tersedia untuk pemilik.
- Uji pemulihan di instans terpisah. Masuk sebagai pemilik, pilih Audit & Backup, unggah JSON versi 2 tepercaya (maksimal 64 MB), lalu konfirmasi. Pemulihan mengganti seluruh data dan mengakhiri semua sesi. Masuk lagi dengan akun dari cadangan. Cocokkan stok, reservasi, pembayaran, refund, audit dan nomor transaksi baru. Untuk pemulihan nyata, jeda pesanan, cadangkan kondisi terakhir, tutup akses pengguna lain dan cocokkan transaksi setelah waktu cadangan. Sasaran kehilangan data maksimum 24 jam dan waktu pemulihan maksimum 4 jam perlu latihan di host produksi.

## Pemeriksaan sebelum peluncuran

Jalankan `npm test`. Uji juga katalog gagal dimuat, pencarian kosong, keranjang setelah muat ulang, status aktif dan putus sambung. Simulasikan kasir, dapur dan pemilik dengan perangkat berbeda. Periksa sentuhan dan keyboard pada 320, 390, 768 dan 1280 px serta LCP persentil 75 di 4G. Tes 30 sesi lokal memakai produk berbeda dan SQLite sementara. Ulangi pada beban representatif dengan volume persisten. Validasi kebijakan privasi, masa simpan keuangan dan rekonsiliasi sebelum membuka layanan.
