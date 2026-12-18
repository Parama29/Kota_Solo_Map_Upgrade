-- =====================================================================
-- RuteSolo — data untuk CHATBOT AI (dan situs) di database MySQL/MariaDB
-- =====================================================================
-- Isi: tabel destinations (43 destinasi), transport_modes (BST, KRL, Ojol)
--      dan routes (93 opsi rute). Data diambil dari data/destinations.json
--      versi terbaru (deskripsi audit 2 Nov 2026 + foto baru).
--
-- CARA PAKAI (InfinityFree / hosting lain):
--   phpMyAdmin -> pilih database -> tab "Import" (atau tab "SQL" lalu tempel)
--   -> jalankan. Aman diulang berkali-kali.
--
-- PERHATIAN: file ini MENGHAPUS lalu MEMBUAT ULANG tiga tabel saja:
--   routes, destinations, transport_modes.
-- Tabel jalur BST (transit_routes, transport_stops, route_stop_services,
-- route_stop_labels, route_geometry_points) TIDAK disentuh.
--
-- Durasi rute belum ada di sumber data, jadi duration_minutes = 0 artinya
-- "belum tersedia" (kode PHP sudah disesuaikan agar tidak menampilkannya).
-- =====================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS routes;
DROP TABLE IF EXISTS destinations;
DROP TABLE IF EXISTS transport_modes;

SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE destinations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  category VARCHAR(100) NOT NULL,
  description TEXT NOT NULL,
  tags JSON NULL,
  latitude DECIMAL(10,7) NOT NULL,
  longitude DECIMAL(10,7) NOT NULL,
  image_url VARCHAR(500) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE transport_modes (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(30) NOT NULL UNIQUE,
  name VARCHAR(80) NOT NULL,
  icon VARCHAR(40) NULL,
  color CHAR(7) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE routes (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  destination_id INT UNSIGNED NOT NULL,
  mode_id INT UNSIGNED NOT NULL,
  description VARCHAR(255) NOT NULL,
  fare VARCHAR(40) NOT NULL,
  duration_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  CONSTRAINT fk_routes_destination FOREIGN KEY (destination_id) REFERENCES destinations(id) ON DELETE CASCADE,
  CONSTRAINT fk_routes_mode FOREIGN KEY (mode_id) REFERENCES transport_modes(id) ON DELETE RESTRICT,
  INDEX idx_routes_destination (destination_id),
  INDEX idx_routes_mode (mode_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Moda transportasi
-- ---------------------------------------------------------------------
INSERT INTO transport_modes (id, slug, name, icon, color) VALUES
(1,'bst','BST','bus','#1F2E45'),
(2,'krl','KRL','train-front','#8C2F27'),
(4,'ojol','Ojol Last-mile','bike','#B9862F');

-- ---------------------------------------------------------------------
-- Destinasi (43)
-- ---------------------------------------------------------------------
INSERT INTO destinations (id, name, category, description, tags, latitude, longitude, image_url) VALUES
(1,'Masjid Agung Kraton Surakarta','Wisata Religi','Masjid bersejarah yang berkaitan dengan Keraton Kasunanan Surakarta dan tradisi keislaman keraton. Bangunan ini tercatat sebagai cagar budaya Kota Surakarta.','["masjid", "kraton", "islam", "keraton", "sejarah", "religi"]',-7.5744033,110.8265936,'assets/images/religi/masjid-agung.webp'),
(2,'Masjid Al Wustho Mangkunegaran','Wisata Religi','Masjid bersejarah yang berhubungan dengan lingkungan Mangkunegaran. Bangunan memiliki karakter arsitektur Jawa dan unsur Eropa serta menjadi tempat ibadah masyarakat.','["masjid", "mangkunegaran", "islam", "pura", "religi"]',-7.5654454,110.8214387,'assets/images/religi/masjid-al-wustho.webp'),
(3,'Masjid Raya Sheikh Zayed Solo Surakarta','Wisata Religi','Masjid raya dengan arsitektur yang terinspirasi Masjid Sheikh Zayed di Abu Dhabi. Selain sebagai pusat ibadah, masjid ini menjadi tujuan kunjungan religi dan arsitektur.','["masjid", "sheikh zayed", "islam", "modern", "megah", "religi"]',-7.5549587,110.8270355,'assets/images/religi/masjid-raya.webp'),
(4,'Masjid Laweyan','Wisata Religi','Masjid bersejarah yang penting dalam perkembangan Islam di kawasan Laweyan dan memiliki hubungan dengan sejarah kerajaan-kerajaan Jawa. Bangunan tercatat sebagai cagar budaya.','["masjid", "laweyan", "islam", "batik", "sejarah", "religi"]',-7.571462,110.792558,'assets/images/religi/masjid-laweyan.webp'),
(5,'Vihara Dhamma Sundara','Wisata Religi','Kompleks vihara Buddha yang terdiri dari gedung utama Dhammasala dan bangunan candi putih. Selain berfungsi sebagai tempat ibadah, kompleks ini memiliki nilai arsitektur dan budaya.','["vihara", "buddha", "meditasi", "religi", "damai"]',-7.5698423,110.8487998,'assets/images/religi/vihara-dhamma.webp'),
(6,'Pura Indraprasta','Wisata Religi','Pura Hindu di permukiman Mutihan, Laweyan, yang dibangun pada 1986 dan memiliki halaman Madya Mandala serta Mandala Utama.','["pura", "hindu", "bali", "religi", "sakral"]',-7.5653241,110.7871019,'assets/images/religi/pura-indraprastra.webp'),
(7,'TITD Poo An Kiong','Wisata Religi','Kelenteng bersejarah berciri arsitektur Tionghoa dan terdaftar sebagai bangunan cagar budaya Kota Surakarta.','["kelenteng", "tri dharma", "tionghoa", "religi", "budaya"]',-7.5748026,110.8228019,'assets/images/religi/klenteng-poo.webp'),
(8,'Gereja Kristen Jawa Margoyudan','Wisata Religi','Gereja Kristen Jawa di kawasan Margoyudan yang memiliki nilai sejarah bagi komunitas Kristen di Surakarta. Bangunan ini merupakan rumah ibadah aktif; kunjungan wisata arsitektur memerlukan penghormatan terhadap kegiatan jemaat.','["gereja", "kristen", "jawa", "sejarah", "religi"]',-7.5583272,110.8295303,'assets/images/religi/gereja-jawa.webp'),
(9,'Gereja Katolik Paroki Santo Petrus, Purwosari Gendengan','Wisata Religi','Gereja Katolik di kawasan Purwosari/Gendengan yang melayani umat paroki setempat. Gereja ini aktif untuk misa dan kegiatan pastoral; bukan ruang wisata bebas.','["gereja", "katolik", "santo petrus", "kolonial", "religi"]',-7.5651094,110.8062759,'assets/images/religi/gereja-st.petrus.webp'),
(10,'Gereja Katolik Paroki Santo Antonius Padua, Purbayan','Wisata Religi','Gereja Katolik bersejarah di kawasan Purbayan/Kampung Baru, Kecamatan Pasar Kliwon, yang melayani umat paroki dan kegiatan pastoral.','["gereja", "katolik", "santo antonius", "purbayan", "religi"]',-7.5687813,110.8298146,'assets/images/religi/gereja-st.antonius.webp'),
(11,'Gereja Katolik Paroki Santa Perawan Maria Regina, Purbowardayan','Wisata Religi','Gereja Katolik di Kelurahan Tegalharjo, Kecamatan Jebres, yang menjadi pusat paroki dan kegiatan umat di kawasan Purbowardayan.','["gereja", "katolik", "maria regina", "modern", "religi"]',-7.5592515,110.8353547,'assets/images/religi/gereja-maria.webp'),
(12,'Astana Oetara (Museum & Situs Cagar Budaya K.G.P.A.A. Mangkunegara VI)','Wisata Religi','Museum hidup dan situs makam keluarga Mangkunegaran yang menyimpan warisan sejarah KGPAA Mangkunegara VI. Situs ini dibuka untuk publik melalui sistem pendaftaran dan memiliki aturan dokumentasi khusus.','["astana", "mangkunegaran", "makam", "museum", "cagar budaya", "religi"]',-7.5473069,110.8237853,'assets/images/religi/astana-oetara.webp'),
(13,'Langgar Merdeka Laweyan','Wisata Religi','Langgar bersejarah di Kampung Batik Laweyan yang berdiri pada 1942–1946 dan menjadi bagian penting dari kehidupan keagamaan masyarakat setempat. Bangunan tercatat sebagai cagar budaya.','["langgar", "laweyan", "islam", "batik", "sejarah", "religi"]',-7.568764,110.7934263,'assets/images/religi/langgar-merdeka-laweyan.webp'),
(14,'Pasar Klewer','Wisata Belanja','Pasar tekstil dan batik utama di kawasan Keraton Surakarta. Menjual kain batik, pakaian jadi, lurik, songket, kebaya, aksesori, dan produk tekstil lainnya. Terdiri atas bangunan Pasar Klewer Barat dan Timur.','["pasar", "batik", "tekstil", "grosir", "oleh-oleh", "belanja"]',-7.5753702,110.8267448,'assets/images/belanja/pasar-klewer.webp'),
(15,'Pasar Gede Hardjonagoro','Wisata Belanja','Pasar tradisional bersejarah yang menjadi pusat perdagangan kebutuhan harian, bahan pangan, jajanan, dan kuliner khas Solo. Bangunannya juga memiliki nilai arsitektur dan menjadi salah satu landmark kota.','["pasar", "tradisional", "kuliner", "jajanan", "karsten", "belanja"]',-7.569377,110.8315563,'assets/images/belanja/pasar-gede-hardjonagoro.webp'),
(16,'Pasar Legi','Wisata Belanja','Pasar rakyat berskala besar yang menjadi pusat perdagangan bahan pangan, hasil pertanian, kebutuhan pokok, dan aktivitas ekonomi warga Surakarta.','["pasar", "tradisional", "sembako", "jajanan", "belanja"]',-7.5626552,110.8247223,'assets/images/belanja/pasar-legi.webp'),
(17,'PASAR JONGKE','Wisata Belanja','Pasar rakyat di wilayah barat Surakarta yang telah direvitalisasi dan menampung pedagang berbagai komoditas. Lantai dan zona pasar melayani kebutuhan pangan, pakaian, perlengkapan rumah tangga, dan produk lain.','["pasar", "tradisional", "laweyan", "lokal", "belanja"]',-7.5675534,110.7892989,'assets/images/belanja/pasar-jongke.webp'),
(18,'Pasar Triwindu','Wisata Belanja','Pasar barang antik yang menawarkan benda koleksi seperti koin, keramik, radio, jam, peralatan rumah tangga lama, wayang, topeng, dan barang vintage. Pasar ini terletak dekat Pura Mangkunegaran.','["pasar", "antik", "barang lawas", "kerajinan", "mangkunegaran", "belanja"]',-7.5691764,110.8225383,'assets/images/belanja/pasar-triwindu.webp'),
(19,'Jayengan Kampoeng Permata','Wisata Belanja','Kawasan Jayengan dikenal dengan aktivitas perdagangan dan kerajinan perhiasan/batu permata. Merupakan kawasan usaha dan komunitas, bukan satu toko atau satu bangunan wisata.','["permata", "perhiasan", "batu mulia", "jayengan", "belanja"]',-7.575797,110.8202906,'assets/images/belanja/jayengan-kampoeng-permata.webp'),
(20,'Batik Keris Heritage','Wisata Belanja','Batik Keris merupakan perusahaan batik dan kerajinan yang memproduksi serta menjual produk batik dan kerajinan Nusantara.','["batik", "heritage", "galeri", "oleh-oleh", "belanja", "experience", "sejarah"]',-7.5642782,110.7992539,'assets/images/belanja/batik-keris-heritage.webp'),
(21,'House Of Danar Hadi','Wisata Belanja','Kompleks museum batik yang menempati nDalem Wuryoningratan, rumah bersejarah dengan unsur arsitektur Jawa dan Eropa. Menampilkan koleksi batik dari berbagai wilayah dan periode serta menjadi bagian dari kompleks usaha/galeri Danar Hadi. Kompleks ini juga memuat galeri/toko dan produk batik Danar Hadi.','["batik", "museum", "danar hadi", "galeri", "belanja", "experience", "sejarah"]',-7.5687523,110.8163603,'assets/images/belanja/house-of-danar-hadi.webp'),
(22,'Kampung Batik Laweyan','Wisata Belanja','Kawasan sentra batik dan cagar budaya yang dikenal dengan rumah saudagar batik, gang sempit, tembok tinggi, arsitektur perpaduan Jawa, Eropa, Tionghoa, dan Islam, serta kegiatan produksi batik. Pengunjung dapat mengikuti workshop atau tur melalui pengelola/pelaku usaha.','["batik", "laweyan", "kampung wisata", "workshop", "belanja", "experience"]',-7.5700737,110.7977996,'assets/images/belanja/kampung-batik-laweyan.webp'),
(23,'Kampung Batik Kauman','Wisata Belanja','Kampung batik di pusat Kota Surakarta yang secara historis berkaitan dengan lingkungan abdi dalem Keraton Kasunanan. Dikenal dengan batik bermotif klasik dan rumah produksi; pengunjung dapat melihat proses produksi atau mengikuti pelatihan melalui pengelola/pelaku usaha.','["batik", "kauman", "kampung wisata", "keraton", "belanja", "experience"]',-7.5733936,110.8263087,'assets/images/belanja/kampung-batik-kauman.webp'),
(24,'Sentra IKM Mebel Sri kayu','Wisata Belanja','Sentra industri kecil dan menengah furnitur di kawasan Gilingan. Tempat ini berfungsi sebagai pusat workshop/produksi, layanan usaha, serta pameran atau penjualan produk mebel; bukan otomatis ruang pamer wisata yang buka setiap hari.','["mebel", "furnitur", "kayu", "ikm", "belanja"]',-7.5567312,110.8329099,'assets/images/belanja/sentra-ikm-mebel-sri-kayu.webp'),
(25,'Solo Paragon Mall','Wisata Belanja','Pusat perbelanjaan modern yang terhubung dengan kompleks Solo Paragon Hotel & Residences. Menyediakan tenant ritel, kuliner, dan hiburan.','["mall", "modern", "kuliner", "hiburan", "belanja"]',-7.5624118,110.8100122,'assets/images/belanja/solo-paragon-mall.webp'),
(26,'NEO Solo Grand Mall','Wisata Belanja','Pusat perbelanjaan modern di koridor Jalan Slamet Riyadi dengan tenant ritel, makanan-minuman, dan hiburan.','["mall", "modern", "kuliner", "hiburan", "belanja"]',-7.5667758,110.8074996,'assets/images/belanja/neo-solo-grand-mall.webp'),
(27,'Solo Square Mall','Wisata Belanja','Pusat perbelanjaan dan gaya hidup di sisi barat Jalan Slamet Riyadi dengan tenant ritel, layanan, dan kuliner.','["mall", "modern", "kuliner", "keluarga", "belanja"]',-7.5610763,110.7884408,'assets/images/belanja/solo-square-mall.webp'),
(28,'Solo Safari','Wisata Experience','Taman satwa dan rekreasi keluarga yang menggabungkan pengamatan satwa, edukasi konservasi, dan aktivitas rekreasi.','["kebun binatang", "satwa", "keluarga", "edukasi", "bengawan solo", "experience"]',-7.5643553,110.8586618,'assets/images/experience/solo-safari.webp'),
(29,'Taman Balekambang Surakarta','Wisata Experience','Taman kota bersejarah yang didirikan pada masa Mangkunegara VII. Setelah revitalisasi, taman memiliki ruang terbuka hijau dan fasilitas rekreasi keluarga serta kegiatan budaya.','["taman", "mangkunegaran", "rekreasi", "keluarga", "alam", "experience"]',-7.5535395,110.8099885,'assets/images/experience/taman-balekambang-surakarta.webp'),
(30,'Gedung Wayang Orang Sriwedari','Wisata Experience','Tempat pertunjukan wayang orang tradisional Jawa yang menjadi salah satu ruang pelestarian seni pertunjukan Surakarta. Pengunjung dapat menyaksikan lakon yang dijadwalkan pengelola.','["wayang orang", "sriwedari", "pertunjukan", "seni", "budaya", "experience"]',-7.5693693,110.8125044,'assets/images/experience/gedung-wayang-orang-sriwedari.webp'),
(31,'Tumurun Museum','Wisata Experience','Museum seni modern dan kontemporer yang menampilkan karya seni rupa dalam pameran tematik dan koleksi permanen. Jenis pameran, durasi sesi, serta tiket dapat berubah mengikuti agenda museum.','["museum", "seni", "koleksi", "budaya", "experience"]',-7.5704316,110.8164131,'assets/images/experience/tumurun-museum.webp'),
(32,'Tahir Solo Museum','Wisata Experience','Museum di kompleks Pedaringan yang menghadirkan ruang edukasi sains, teknologi, inovasi, dan budaya.','["museum", "seni", "koleksi", "pameran", "experience"]',-7.5560941,110.8495577,'assets/images/experience/tahir-solo-museum.webp'),
(33,'Keraton Kasunanan Surakarta Hadiningrat','Wisata Sejarah','Kompleks istana Kasunanan yang didirikan pada masa Pakubuwono II pada 1744–1745 dan menjadi pusat warisan budaya Jawa di Surakarta. Area yang dapat dikunjungi wisatawan terbatas pada ruang publik/museum yang dibuka pengelola; kediaman keluarga keraton bukan area bebas kunjungan.','["keraton", "kasunanan", "istana", "museum", "budaya", "sejarah"]',-7.5777426,110.8279099,'assets/images/sejarah/keraton-kasunanan-surakarta-hadiningrat.webp'),
(34,'Pura Mangkunegaran','Wisata Sejarah','Kompleks kediaman dan pusat kebudayaan Mangkunegaran dengan arsitektur Jawa yang dipadukan unsur Eropa. Kunjungan wisata dilakukan dengan tur berpemandu dan mengikuti sesi yang ditetapkan pengelola.','["pura", "mangkunegaran", "istana", "pendopo", "museum", "sejarah"]',-7.5667848,110.8229253,'assets/images/sejarah/pura-mangkunegaran.webp'),
(35,'Loji Gandrung','Wisata Sejarah','Bangunan cagar budaya bergaya Indische yang menjadi rumah dinas Wali Kota Surakarta. Nilai utamanya adalah arsitektur dan sejarah pemerintahan kota; bangunan ini bukan museum dengan jam kunjungan wisata reguler.','["kolonial", "loji", "arsitektur", "heritage", "sejarah"]',-7.5669623,110.8095059,'assets/images/sejarah/loji-gandrung.webp'),
(36,'Gedung Djoeang 45','Wisata Sejarah','Bangunan bersejarah yang dikembangkan sebagai ruang kunjungan, kegiatan kreatif, serta area kuliner.','["perjuangan", "kemerdekaan", "1945", "gedung bersejarah", "sejarah"]',-7.5737524,110.8322289,'assets/images/sejarah/gedung-djoeang-45.webp'),
(37,'Museum Radya Pustaka','Wisata Sejarah','Museum yang didirikan pada 1890 dan menyimpan naskah, pustaka lama, serta benda-benda bersejarah. Lebih tepat disebut salah satu museum tertua di Indonesia daripada membuat klaim superlatif tanpa menyebut dasar pembanding.','["museum", "radya pustaka", "sriwedari", "koleksi", "naskah", "sejarah"]',-7.568643,110.814418,'assets/images/sejarah/museum-radya-pustaka.webp'),
(38,'Museum Keris Nusantara','Wisata Sejarah','Museum khusus yang mengoleksi dan mengedukasi pengunjung tentang keris sebagai warisan budaya Indonesia, termasuk bentuk, fungsi, filosofi, dan perkembangan keris.','["museum", "keris", "pusaka", "budaya", "sejarah"]',-7.5691921,110.8109919,'assets/images/sejarah/museum-keris-nusantara.webp'),
(39,'Dalem Hardjonegaran /Batik Go Tik Swan','Wisata Sejarah','Rumah tinggal dan tempat berkarya Panembahan Hardjonegara (Go Tik Swan), tokoh penting dalam perkembangan batik Indonesia. Kompleks ini memuat kegiatan produksi batik dan koleksi artefak budaya; kunjungan perlu janji terlebih dahulu.','["dalem", "batik", "go tik swan", "heritage", "budaya", "sejarah"]',-7.5768833,110.8220243,'assets/images/sejarah/dalem-hardjonegaran-batik-go-tik-swan.webp'),
(40,'Dalem Joyokusuman','Wisata Sejarah','Bangunan cagar budaya/rumah budaya yang berkaitan dengan lingkungan Keraton Surakarta.','["dalem", "bangsawan", "keraton", "heritage", "sejarah"]',-7.5811553,110.8238604,'assets/images/sejarah/dalem-joyokusuman.webp'),
(41,'Ndalem Priyosuhartan','Wisata Sejarah','Bangunan bekas kediaman pengusaha batik dengan elemen arsitektur rumah saudagar. Akan tetapi, data terbaru Solo Investment Forum menampilkannya sebagai aset Pemkot yang ditawarkan untuk pengembangan, antara lain sebagai boutique hotel; tidak ada bukti memadai bahwa tempat ini beroperasi sebagai destinasi wisata publik reguler.','["ndalem", "laweyan", "rumah jawa", "heritage", "sejarah"]',-7.5684477,110.7976673,'assets/images/sejarah/ndalem-priyosuhartan.webp'),
(42,'Monumen Pers Nasional','Wisata Sejarah','Museum khusus yang menyimpan artefak dan dokumentasi sejarah pers Indonesia, termasuk koran, majalah, kamera, mesin ketik, dan benda terkait perkembangan media.','["museum", "pers", "jurnalistik", "sejarah", "arsip"]',-7.5650984,110.818085,'assets/images/sejarah/monumen-pers-nasional.webp'),
(43,'Kampung Wisata Budaya Baluwarti','Wisata Sejarah','Kawasan permukiman bersejarah di dalam lingkungan benteng Keraton Surakarta, yang menyimpan tradisi, pola permukiman, dan bangunan berkarakter Jawa. Sebaiknya dipahami sebagai kawasan/lingkungan budaya, bukan satu objek wisata berpintu.','["kampung wisata", "baluwarti", "keraton", "budaya", "sejarah"]',-7.5756088,110.8247214,'assets/images/sejarah/kampung-wisata-budaya-baluwarti.webp');

-- ---------------------------------------------------------------------
-- Rute transportasi per destinasi (93)
-- ---------------------------------------------------------------------
INSERT INTO routes (destination_id, mode_id, description, fare, duration_minutes) VALUES
(1,1,'Koridor 2 Kartasura-Gladag','Rp 3.700',0),
(1,4,'Dari lokasi Anda','Rp 10rb-16rb',0),
(2,1,'Koridor 1 Palur-Mangkunegaran','Rp 3.700',0),
(2,2,'Stasiun Solo Balapan + jalan kaki','Rp 8.000',0),
(2,4,'Dari lokasi Anda','Rp 9rb-15rb',0),
(3,1,'Koridor 2 Kartasura-Manahan','Rp 3.700',0),
(3,4,'Dari lokasi Anda','Rp 9rb-14rb',0),
(4,1,'Koridor 2 Kartasura-Laweyan','Rp 3.700',0),
(4,4,'Dari lokasi Anda','Rp 12rb-18rb',0),
(5,1,'Koridor 1 Palur-Jebres','Rp 3.700',0),
(5,4,'Dari lokasi Anda','Rp 10rb-16rb',0),
(6,1,'Koridor 2 Kartasura-Laweyan','Rp 3.700',0),
(6,4,'Dari lokasi Anda','Rp 12rb-18rb',0),
(7,1,'Koridor 1 Palur-Gladag','Rp 3.700',0),
(7,4,'Dari lokasi Anda','Rp 10rb-15rb',0),
(8,1,'Koridor 2 Kartasura-Manahan','Rp 3.700',0),
(8,4,'Dari lokasi Anda','Rp 9rb-14rb',0),
(9,1,'Koridor 2 Kartasura-Purwosari','Rp 3.700',0),
(9,2,'Stasiun Purwosari + jalan kaki','Rp 8.000',0),
(9,4,'Dari lokasi Anda','Rp 10rb-16rb',0),
(10,1,'Koridor 1 Palur-Gladag','Rp 3.700',0),
(10,4,'Dari lokasi Anda','Rp 10rb-15rb',0),
(11,1,'Koridor 1 Palur-Sriwedari','Rp 3.700',0),
(11,4,'Dari lokasi Anda','Rp 9rb-14rb',0),
(12,1,'Koridor 1 Palur-Mangkunegaran','Rp 3.700',0),
(12,4,'Dari lokasi Anda','Rp 11rb-17rb',0),
(13,1,'Koridor 2 Kartasura-Laweyan','Rp 3.700',0),
(13,4,'Dari lokasi Anda','Rp 13rb-19rb',0),
(14,1,'Koridor 1 Palur-Gladag','Rp 3.700',0),
(14,4,'Dari lokasi Anda','Rp 9rb-15rb',0),
(15,1,'Koridor 1 Palur-Pasar Gede','Rp 3.700',0),
(15,4,'Dari lokasi Anda','Rp 8rb-14rb',0),
(16,1,'Koridor 1 Palur-Mangkunegaran','Rp 3.700',0),
(16,4,'Dari lokasi Anda','Rp 9rb-15rb',0),
(17,1,'Koridor 2 Kartasura-Laweyan','Rp 3.700',0),
(17,4,'Dari lokasi Anda','Rp 13rb-19rb',0),
(18,1,'Koridor 1 Palur-Mangkunegaran','Rp 3.700',0),
(18,4,'Dari lokasi Anda','Rp 9rb-15rb',0),
(19,1,'Koridor 2 Kartasura-Gladag','Rp 3.700',0),
(19,4,'Dari lokasi Anda','Rp 9rb-15rb',0),
(20,1,'Koridor 2 Kartasura-Purwosari','Rp 3.700',0),
(20,2,'Stasiun Purwosari + jalan kaki','Rp 8.000',0),
(20,4,'Dari lokasi Anda','Rp 12rb-18rb',0),
(21,1,'Koridor 1 Palur-Sriwedari','Rp 3.700',0),
(21,4,'Dari lokasi Anda','Rp 10rb-16rb',0),
(22,1,'Koridor 2 Kartasura-Laweyan','Rp 3.700',0),
(22,4,'Dari lokasi Anda','Rp 12rb-18rb',0),
(23,1,'Koridor 1 Palur-Gladag','Rp 3.700',0),
(23,4,'Dari lokasi Anda','Rp 9rb-15rb',0),
(24,1,'Koridor 1 Palur-Sriwedari','Rp 3.700',0),
(24,4,'Dari lokasi Anda','Rp 10rb-16rb',0),
(25,1,'Koridor 2 Kartasura-Manahan','Rp 3.700',0),
(25,4,'Dari lokasi Anda','Rp 11rb-17rb',0),
(26,1,'Koridor 2 Kartasura-Purwosari','Rp 3.700',0),
(26,2,'Stasiun Purwosari + jalan kaki','Rp 8.000',0),
(26,4,'Dari lokasi Anda','Rp 11rb-17rb',0),
(27,1,'Koridor 2 Kartasura-Laweyan','Rp 3.700',0),
(27,4,'Dari lokasi Anda','Rp 13rb-19rb',0),
(28,1,'Koridor 1 Palur-Jebres','Rp 3.700',0),
(28,4,'Dari lokasi Anda','Rp 12rb-18rb',0),
(29,1,'Koridor 2 Kartasura-Manahan','Rp 3.700',0),
(29,4,'Dari lokasi Anda','Rp 11rb-17rb',0),
(30,1,'Koridor 1 Palur-Sriwedari','Rp 3.700',0),
(30,4,'Dari lokasi Anda','Rp 10rb-16rb',0),
(31,1,'Koridor 1 Palur-Sriwedari','Rp 3.700',0),
(31,4,'Dari lokasi Anda','Rp 10rb-16rb',0),
(32,1,'Koridor 1 Palur-Jebres','Rp 3.700',0),
(32,4,'Dari lokasi Anda','Rp 11rb-17rb',0),
(33,1,'Koridor 2 Kartasura-Gladag','Rp 3.700',0),
(33,4,'Dari lokasi Anda','Rp 9rb-15rb',0),
(34,1,'Koridor 1 Palur-Mangkunegaran','Rp 3.700',0),
(34,2,'Stasiun Solo Balapan + jalan kaki','Rp 8.000',0),
(34,4,'Dari lokasi Anda','Rp 9rb-15rb',0),
(35,1,'Koridor 2 Kartasura-Purwosari','Rp 3.700',0),
(35,2,'Stasiun Purwosari + jalan kaki','Rp 8.000',0),
(35,4,'Dari lokasi Anda','Rp 10rb-16rb',0),
(36,1,'Koridor 1 Palur-Gladag','Rp 3.700',0),
(36,4,'Dari lokasi Anda','Rp 9rb-15rb',0),
(37,1,'Koridor 1 Palur-Sriwedari','Rp 3.700',0),
(37,4,'Dari lokasi Anda','Rp 10rb-16rb',0),
(38,1,'Koridor 1 Palur-Sriwedari','Rp 3.700',0),
(38,4,'Dari lokasi Anda','Rp 10rb-16rb',0),
(39,1,'Koridor 1 Palur-Gladag','Rp 3.700',0),
(39,4,'Dari lokasi Anda','Rp 9rb-15rb',0),
(40,1,'Koridor 2 Kartasura-Gladag','Rp 3.700',0),
(40,4,'Dari lokasi Anda','Rp 10rb-16rb',0),
(41,1,'Koridor 2 Kartasura-Laweyan','Rp 3.700',0),
(41,4,'Dari lokasi Anda','Rp 12rb-18rb',0),
(42,1,'Koridor 1 Palur-Mangkunegaran','Rp 3.700',0),
(42,2,'Stasiun Solo Balapan + jalan kaki','Rp 8.000',0),
(42,4,'Dari lokasi Anda','Rp 9rb-15rb',0),
(43,1,'Koridor 2 Kartasura-Gladag','Rp 3.700',0),
(43,4,'Dari lokasi Anda','Rp 9rb-15rb',0);

-- ---------------------------------------------------------------------
-- Cek hasil (hasil yang benar: 43 destinasi, 3 moda, 93 rute)
-- ---------------------------------------------------------------------
SELECT (SELECT COUNT(*) FROM destinations)    AS jumlah_destinasi,
       (SELECT COUNT(*) FROM transport_modes) AS jumlah_moda,
       (SELECT COUNT(*) FROM routes)          AS jumlah_rute;
