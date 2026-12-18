# Solo Explorer - Peta Interaktif

Sub-app peta mandiri untuk RuteSolo. Dibuka dari situs utama lewat tautan biasa:

```html
<a href="KotaSolo_Map/index.php">Buka Peta Interaktif Solo</a>
```

## Lapisan peta (panel "Lapisan Peta")

| Lapisan | Isi | Sumber data |
|---|---|---|
| Destinasi Wisata | 43 destinasi | `../data/destinations.json` |
| Halte BST | halte BST + feeder | `../data/stops.json` |
| Rute BST | 12 jalur (1-5, F7-F12, S1-S2) | `../data/routes/*.json` |
| Stasiun KRL | 13 stasiun Yogyakarta-Palur, klik = jadwal | `../data/krl/stations.json` + `schedule.json` |
| Jalur KRL | garis antar stasiun | dari `stations.json` |

Lapisan transit (BST & KRL) sengaja disembunyikan saat mode idle/nearby; centang di panel untuk menampilkannya.
Mencari nama stasiun di kolom pencarian otomatis menyalakan lapisan KRL dan membuka popup jadwalnya.

## KRL Jogja-Solo

- Popup stasiun menampilkan 3 keberangkatan berikutnya per arah (waktu WIB real time) dan seluruh jadwal hari itu.
- Di stasiun ujung (Yogyakarta/Palur) arah yang berakhir di situ ditampilkan sebagai "Tiba dari ...", bukan keberangkatan.
- Jalur digambar sebagai garis lurus antar stasiun (belum ada geometri rel asli).
- **Memperbarui jadwal:** ganti CSV di `../data/krl/source/`, lalu dari folder root proyek jalankan
  `python3 tools/build_krl_data.py`. Skrip memvalidasi data dan menulis ulang `stations.json` + `schedule.json`.

## Struktur modul (`js/`)

```
map-app.js        titik masuk, panel, pencarian, klik halte/stasiun
map-api.js        ambil data (destinasi, halte, rute, KRL)
map-config.js     konfigurasi (endpoint, batas peta, warna)
map-engine.js     inisialisasi Leaflet
map-layers.js     grup layer + visibilitas
map-markers.js    ikon & marker
map-krl.js        jadwal KRL, keberangkatan berikutnya, isi popup, garis jalur
map-filters.js    chip kategori + toggle lapisan
map-nearby.js     mode idle/nearby
map-state.js      state global
(lainnya: bottomsheet, search, location, utils, activity-log)
```

## ATURAN PENTING: versi pada import

Semua import antar-modul memakai satu string versi yang sama (`?v=20261216-1`). Browser menganggap
URL berbeda = **modul berbeda dengan state sendiri**, jadi satu file yang mengimpor tanpa `?v=` atau
dengan `?v=` lain akan membuat modul ter-load dua kali dan fitur berhenti bekerja.

Setelah mengubah modul JS apa pun, naikkan versi di **semua** file sekaligus:

```bash
cd KotaSolo_Map/js
sed -i -E 's/(\.js)\?v=[0-9]+-[0-9]+/\1?v=BARU-1/g' *.js     # contoh: BARU-1 = 20261201-1
```

## Uji lokasi dan Nearby (lokal dan hosting)

- XAMPP: nyalakan Apache, buka `http://localhost/TFS/KotaSolo_Map/index.php` atau `http://127.0.0.1/TFS/KotaSolo_Map/index.php` dari komputer server. Kedua origin loopback dapat memakai geolocation tanpa HTTPS, jika browser dan OS mengizinkan. Izin lokasi berlaku per origin.
- HP yang membuka alamat IP LAN komputer lewat HTTP tidak mendapat secure context; gunakan hosting HTTPS atau lingkungan HTTPS lokal dengan sertifikat tepercaya. `localhost` di HP menunjuk HP sendiri, bukan komputer.
- Hosting: gunakan HTTPS valid, jangan blokir geolocation dengan Permissions-Policy, dan pertahankan struktur folder `data/` serta `KotaSolo_Map/`. Tidak perlu API key untuk geolocation browser atau perhitungan radius.
- Jika lokasi ditolak, tidak tersedia, atau terlalu kasar, geser peta ke titik pilihan dan tekan **Gunakan titik tengah peta**. Nearby 2 km memakai titik acuan tersebut, bukan GPS. Tombol Lokasi saya mencoba kembali lokasi perangkat.
- Tes deterministik: Chrome DevTools > Sensors > Location > Other (misalnya latitude -7.573, longitude 110.826, titik uji publik, bukan lokasi pengguna). Uji juga tanpa override dengan izin lokasi dan layanan lokasi OS aktif. Hasil lokasi aktual bergantung pada perangkat/provider.
- Jalankan `node --test KotaSolo_Map/test/test-auto-locate.js KotaSolo_Map/test/test-auto-locate-integration.js KotaSolo_Map/test/test-auto-locate-live.cjs` dari root TFS untuk regresi. `node --test test/test-browser-smoke.cjs` menjalankan Chrome headless dengan PHP lokal dan lokasi simulasi.
- PowerShell: `$env:TFS_TEST_SUBDIR='1'; node --test test/test-browser-smoke.cjs; Remove-Item Env:TFS_TEST_SUBDIR` mengulang tes untuk deployment di subfolder seperti XAMPP `/TFS/`.

## Arsitektur state

Satu sumber kebenaran di `map-state.js`. Handler UI hanya memanggil `setState()` / `toggleLayer()`;
satu subscriber (`bindStateToUi` di `map-app.js`) menerjemahkan perubahan ke checkbox, chip, marker,
dan polyline. Jangan menyentuh peta langsung dari handler.

## CSS

`index.php` menggabungkan 4 berkas CSS menjadi `css/map.bundle.css` secara otomatis (dibangun ulang
bila sumbernya berubah). Edit berkas sumber, bukan bundle. Jika `css/` tidak bisa ditulis, halaman
otomatis memakai 4 tautan terpisah. Semua z-index memakai token `--z-*` di `map-theme.css`.

## Log aktivitas

`api/log.php` kini idempoten: id entri yang sudah diterima dibuang (disimpan di `logs/.seen-ids`).
Klien mengirim ulang sampai dikonfirmasi, dengan backoff saat gagal dan berhenti saat offline.
`api/log-config.php` tidak diubah (berisi token Anda) — konstanta opsional `SEEN_IDS_MAX` (default 5000).
