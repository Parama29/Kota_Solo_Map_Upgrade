-- RuteSolo: hapus moda Angkot dari database LIVE (aman dijalankan berulang).
-- Jalankan di phpMyAdmin > pilih database > tab SQL.
-- Urutan penting: rute dulu, baru moda (FK routes.mode_id = RESTRICT).

DELETE FROM routes
 WHERE mode_id IN (SELECT id FROM (SELECT id FROM transport_modes WHERE slug = 'angkot') AS t);

DELETE FROM transport_modes WHERE slug = 'angkot';

-- Rapikan teks rute KRL yang menyebut angkot (jika ada).
UPDATE routes
   SET description = 'Stasiun Purwosari menuju Klewer'
 WHERE description = 'Stasiun Purwosari ke lanjut angkot 10 menit';

-- Cek hasil: harus 0 baris.
SELECT * FROM transport_modes WHERE slug = 'angkot';
