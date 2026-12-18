<?php
declare(strict_types=1);

/**
 * Gabungkan CSS lokal menjadi SATU berkas (1 permintaan, bukan 4) dan bangun ulang otomatis
 * setiap kali salah satu sumbernya berubah. Bila folder css/ tidak bisa ditulis, kembali ke
 * 4 tautan terpisah — halaman tetap berfungsi.
 */
const SE_CSS_PARTS = ['map-theme.css', 'map.css', 'map-components.css', 'map-responsive.css'];

function se_css_bundle(string $dir, array $parts, string $out): ?int
{
    $newest = 0;
    foreach ($parts as $p) {
        $m = @filemtime("$dir/$p");
        if ($m === false) return null;
        $newest = max($newest, $m);
    }

    $current = @filemtime($out);
    if ($current === false || $current < $newest) {
        $css = '';
        foreach ($parts as $p) {
            $chunk = @file_get_contents("$dir/$p");
            if ($chunk === false) return null;
            $css .= $chunk . "\n";
        }
        $css = preg_replace('#/\*.*?\*/#s', '', $css) ?? $css;   // buang komentar
        $css = preg_replace("/\r\n?/", "\n", $css) ?? $css;
        $css = preg_replace("/^[ \t]+/m", '', $css) ?? $css;     // buang indentasi
        $css = preg_replace("/\n{2,}/", "\n", $css) ?? $css;

        // Tulis ke berkas sementara lalu rename → pembaca tidak pernah melihat berkas setengah jadi.
        $tmp = $out . '.' . bin2hex(random_bytes(4)) . '.tmp';
        if (@file_put_contents($tmp, trim($css) . "\n", LOCK_EX) === false || !@rename($tmp, $out)) {
            @unlink($tmp);
            return null;
        }
    }
    $mtime = @filemtime($out);
    return $mtime === false ? null : (int)$mtime;
}

$cssDir = __DIR__ . '/css';
$bundleVersion = se_css_bundle($cssDir, SE_CSS_PARTS, $cssDir . '/map.bundle.css');
$fontsUrl = 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap';
?>
<!DOCTYPE html>
<html lang="id" data-theme="dark">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#241916">
<title>Solo Explorer — Peta Interaktif Kota Surakarta</title>
<script>
/* Terapkan tema tersimpan sebelum cat pertama agar tidak berkedip gelap → terang. */
(function () {
  try {
    var t = localStorage.getItem('solo-explorer:theme');
    if (t === 'light' || t === 'dark') {
      document.documentElement.setAttribute('data-theme', t);
      var m = document.querySelector('meta[name="theme-color"]');
      if (m) m.setAttribute('content', t === 'light' ? '#f2eadb' : '#241916');
    }
  } catch (e) { /* penyimpanan diblokir: pakai tema bawaan */ }
})();
</script>
<link rel="manifest" href="manifest.webmanifest?v=20261104-1">

<!-- Sambungan awal ke origin yang pasti dipakai -->
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="preconnect" href="https://unpkg.com" crossorigin>
<link rel="preconnect" href="https://a.tile.openstreetmap.org" crossorigin>

<!-- Font tidak memblokir render: dimuat sebagai 'print' lalu dialihkan ke 'all' saat selesai.
     Teks tampil lebih dulu dengan font sistem (display=swap). -->
<link rel="preload" as="style" href="<?= $fontsUrl ?>">
<link rel="stylesheet" href="<?= $fontsUrl ?>" media="print" onload="this.media='all'">
<noscript><link rel="stylesheet" href="<?= $fontsUrl ?>"></noscript>

<!-- Leaflet CSS wajib ada sebelum peta digambar, jadi tetap memblokir (ada SRI). -->
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="">

<?php if ($bundleVersion !== null): ?>
<link rel="stylesheet" href="css/map.bundle.css?v=<?= $bundleVersion ?>">
<?php else: foreach (SE_CSS_PARTS as $part): ?>
<link rel="stylesheet" href="css/<?= $part ?>?v=<?= (int)@filemtime($cssDir . '/' . $part) ?>">
<?php endforeach; endif; ?>

<!-- defer: tidak memblokir parsing; tetap berjalan sebelum modul aplikasi (urutan terjaga). -->
<script src="https://unpkg.com/lucide@latest" defer></script>
</head>
<body>
<a class="skip-link" href="#map">Lewati ke peta</a>

<!-- Live region tunggal untuk semua pengumuman status (hasil pencarian, filter, mode, dsb.) -->
<p id="sr-status" class="sr-only" role="status" aria-live="polite" aria-atomic="true"></p>

<div id="app" class="app" data-sheet="hidden">
  <aside id="sidebar" class="sidebar" aria-label="Pencarian dan detail destinasi">
    <header class="sidebar__header">
      <a class="brand" href="../index.php" aria-label="Solo Explorer — kembali ke KotaSolo">
        <span class="brand__mark" aria-hidden="true"><i data-lucide="map-pin" width="18" aria-hidden="true"></i></span>
        <span class="brand__text">
          <strong>Solo Explorer</strong>
          <small>Peta Interaktif</small>
        </span>
      </a>
      <!-- Satu-satunya tombol tema, kotak pencarian, dan chip kategori. map-layout.js memindahkannya
           ke top bar pada layar kecil, jadi tidak ada ID/landmark/listener ganda. -->
      <span id="theme-slot-desktop" class="slot">
        <button id="theme-toggle" class="icon-btn" type="button" aria-label="Ganti ke tema terang">
          <i data-lucide="moon" width="18" aria-hidden="true"></i>
        </button>
      </span>
    </header>

    <div id="search-slot-desktop" class="slot slot--search">
    <div id="search-box" class="search" role="search">
      <i data-lucide="search" class="search__icon" width="18" aria-hidden="true"></i>
      <input id="search-input" class="search__input" type="search" autocomplete="off"
             placeholder="Cari destinasi atau halte..." aria-label="Cari destinasi, halte, atau stasiun"
             role="combobox" aria-autocomplete="list" aria-haspopup="listbox"
             aria-controls="search-suggestions" aria-expanded="false">
      <button id="search-clear" class="search__clear icon-btn" type="button" aria-label="Hapus pencarian" hidden>
        <i data-lucide="x" width="16" aria-hidden="true"></i>
      </button>
      <ul id="search-suggestions" class="suggestions" role="listbox" aria-label="Hasil pencarian" hidden></ul>
    </div>
    </div>

    <div id="chips-slot-desktop" class="slot slot--chips">
    <div id="category-filter" class="chips" role="group" aria-label="Filter kategori">
      <button class="chip is-active" data-category="all" type="button" aria-pressed="true">Semua</button>
      <button class="chip" data-category="religi" type="button" aria-pressed="false">Religi</button>
      <button class="chip" data-category="sejarah" type="button" aria-pressed="false">Sejarah</button>
      <button class="chip" data-category="belanja" type="button" aria-pressed="false">Belanja</button>
      <button class="chip" data-category="experience" type="button" aria-pressed="false">Experience</button>
    </div>
    </div>

    <section id="sidebar-content" class="sidebar__content" aria-label="Detail destinasi">
      <div class="hint">
        <i data-lucide="map" width="32" class="hint__icon" aria-hidden="true"></i>
        <p>Pilih destinasi pada peta, atau cari melalui kolom di atas untuk melihat detail.</p>
      </div>
    </section>

    <footer class="sidebar__footer">
      <a href="../index.php" class="link-back"><i data-lucide="arrow-left" width="14" aria-hidden="true"></i> Kembali ke Beranda</a>
    </footer>
  </aside>

  <main id="map-region" class="map-wrap" aria-label="Peta interaktif">
    <!-- Mobile: top bar + chips (diisi oleh map-layout.js) -->
    <div id="mobile-top-bar" class="mobile-top-bar">
      <a href="../index.php" class="icon-btn" aria-label="Kembali ke beranda KotaSolo"><i data-lucide="arrow-left" width="20" aria-hidden="true"></i></a>
      <div id="search-slot-mobile" class="slot slot--search"></div>
      <span id="theme-slot-mobile" class="slot"></span>
    </div>
    <div id="chips-slot-mobile" class="mobile-chips"></div>

    <div id="map" class="map" role="application" aria-label="Peta interaktif Surakarta" tabindex="-1"></div>

    <div class="nearby-dock" role="group" aria-label="Mode tampilan destinasi">
      <div class="nearby-dock__actions">
        <button id="btn-nearby" class="mode-btn" type="button" aria-label="Mode nearby, radius 2 kilometer" aria-pressed="false">
          <i data-lucide="radar" width="18" aria-hidden="true"></i><span>Nearby 2 km</span>
        </button>
        <button id="btn-all-destinations" class="mode-btn" type="button" aria-pressed="false">Semua</button>
      </div>
      <p id="nearby-status" class="nearby-dock__status">Aktifkan lokasi untuk mencari destinasi.</p>
      <button id="btn-nearby-reference" class="nearby-reference-btn" type="button">Gunakan titik tengah peta</button>
    </div>
    <div class="map-controls" role="group" aria-label="Kontrol peta">
      <button id="btn-locate" class="icon-btn map-controls__btn" type="button" aria-label="Lokasi saya" title="Lokasi saya">
        <i data-lucide="locate-fixed" width="20" aria-hidden="true"></i>
      </button>
      <button id="btn-routes" class="icon-btn map-controls__btn" type="button" aria-label="Filter rute BST" aria-expanded="false" aria-controls="route-panel" title="Filter Rute">
        <i data-lucide="route" width="20" aria-hidden="true"></i>
      </button>
      <button id="btn-layers" class="icon-btn map-controls__btn" type="button" aria-label="Kelola lapisan peta" aria-expanded="false" aria-controls="layer-panel" title="Lapisan">
        <i data-lucide="layers" width="20" aria-hidden="true"></i>
      </button>
      <button id="btn-log" class="icon-btn map-controls__btn" type="button" aria-label="Status sinkronisasi log" aria-expanded="false" aria-controls="log-panel" title="Status Sinkronisasi">
        <i data-lucide="cloud" width="20" aria-hidden="true"></i>
      </button>
    </div>

    <div class="zoom-controls" role="group" aria-label="Zoom">
      <button id="btn-zoom-in" class="icon-btn" type="button" aria-label="Perbesar peta"><i data-lucide="plus" width="20" aria-hidden="true"></i></button>
      <button id="btn-zoom-out" class="icon-btn" type="button" aria-label="Perkecil peta"><i data-lucide="minus" width="20" aria-hidden="true"></i></button>
    </div>

    <!-- Panel Filter Rute -->
    <div id="route-panel" class="layer-panel route-panel" role="dialog" aria-modal="false" aria-labelledby="route-panel-title">
      <div class="layer-panel__header">
        <h2 id="route-panel-title" class="layer-panel__title">Filter Rute BST</h2>
        <button class="panel-close icon-btn" type="button" aria-label="Tutup panel filter rute"><i data-lucide="x" width="18" aria-hidden="true"></i></button>
      </div>
      <div id="route-list" class="route-list" role="group" aria-label="Pilih rute BST"></div>
    </div>

    <!-- Panel Lapisan Peta -->
    <div id="layer-panel" class="layer-panel" role="dialog" aria-modal="false" aria-labelledby="layer-panel-title">
      <div class="layer-panel__header">
        <h2 id="layer-panel-title" class="layer-panel__title">Lapisan Peta</h2>
        <button class="panel-close icon-btn" type="button" aria-label="Tutup panel lapisan peta"><i data-lucide="x" width="18" aria-hidden="true"></i></button>
      </div>
      <label class="layer-item">
        <input type="checkbox" data-layer="destinations" checked>
        <span>Destinasi Wisata</span>
      </label>
      <label class="layer-item">
        <input type="checkbox" data-layer="bst-stops" checked>
        <span>Halte BST</span>
      </label>
      <label class="layer-item">
        <input type="checkbox" data-layer="krl-stops">
        <span>Stasiun KRL</span>
      </label>
      <label class="layer-item">
        <input type="checkbox" data-layer="bst-routes" checked>
        <span>Rute BST</span>
      </label>
      <label class="layer-item">
        <input type="checkbox" data-layer="krl-routes">
        <span>Jalur KRL</span>
      </label>
    </div>

    <!-- Status sinkronisasi log -->
    <div id="log-panel" class="layer-panel log-panel" role="dialog" aria-modal="false" aria-labelledby="log-panel-title">
      <div class="layer-panel__header">
        <h2 id="log-panel-title" class="layer-panel__title">Status Log</h2>
        <button class="panel-close icon-btn" type="button" aria-label="Tutup panel status log"><i data-lucide="x" width="18" aria-hidden="true"></i></button>
      </div>
      <p class="log-panel__count">Buffer lokal: <strong id="log-count">0</strong> entri</p>
      <p class="log-panel__count log-panel__count--tight">Sinkron terakhir: <strong id="log-last-sync">—</strong></p>
      <p class="log-panel__count log-panel__count--tight">Status: <strong id="log-state">—</strong></p>
      <p class="log-panel__hint">Log diagnostik disimpan lokal secara default. Sinkronisasi server memerlukan konfigurasi terpisah.</p>
      <div class="log-panel__actions">
        <button id="log-sync-now" class="btn btn--primary" type="button"><i data-lucide="cloud-upload" width="14" aria-hidden="true"></i> Sinkron Sekarang</button>
      </div>
    </div>

    <!-- Kegagalan sebagian (halte/rute/KRL): peta tetap dipakai, ada tombol coba lagi -->
    <div id="data-alert" class="data-alert" role="alert" hidden>
      <i data-lucide="alert-triangle" width="18" aria-hidden="true"></i>
      <p id="data-alert-msg"></p>
      <button id="data-alert-retry" class="btn btn--primary data-alert__btn" type="button">Coba lagi</button>
      <button id="data-alert-close" class="icon-btn data-alert__close" type="button" aria-label="Tutup pemberitahuan"><i data-lucide="x" width="16" aria-hidden="true"></i></button>
    </div>

    <!-- Toast hanya visual; pengumumannya lewat #sr-status agar tidak dibacakan dua kali. -->
    <div id="toast" class="toast" aria-hidden="true" hidden></div>

    <div id="loading-overlay" class="loading-overlay" role="status">
      <div class="spinner" aria-hidden="true"></div>
      <p>Memuat data peta...</p>
    </div>
  </main>

  <!-- Detail destinasi (mobile). Status visual, aria-hidden, dan inert disinkronkan oleh map-bottomsheet.js -->
  <section id="bottomsheet" class="bottomsheet" data-state="hidden" role="dialog" aria-modal="false"
           aria-label="Detail destinasi" aria-hidden="true" inert>
    <div class="bottomsheet__handle">
      <button id="bottomsheet-handle" class="bottomsheet__grip" type="button"
              aria-label="Ubah tinggi panel detail destinasi" aria-controls="bottomsheet-content" aria-expanded="false" tabindex="-1">
        <span class="bottomsheet__handle-bar" aria-hidden="true"></span>
      </button>
    </div>
    <div id="bottomsheet-content" class="bottomsheet__content" aria-hidden="true" inert></div>
  </section>
</div>

<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin=""></script>
<script type="module" src="js/map-app.js?v=<?= filemtime(__DIR__ . '/js/map-app.js') ?>"></script>
</body>
</html>
