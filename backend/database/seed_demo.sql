-- ============================================================================
-- Seeder Demo UAS — Sahabat Digital (SD Negeri 03 Pontianak Timur)
-- Idempoten: aman dijalankan berulang kali (INSERT IGNORE + cek eksistensi).
-- Pastikan schema.sql (dan migration_tahap_2.sql jika upgrade) sudah dijalankan.
--
-- Daftar Akun Demo:
--   1. Admin        : admin@sdn03.sch.id      | Sandi: AdminSDN03!
--   2. Guru (Aktif) : sari@sdn03.sch.id       | Sandi: GuruSDN03!
--   3. Guru (Aktif) : budi.guru@sdn03.sch.id  | Sandi: GuruSDN03!
--   4. Guru (Pending): andi.guru@sdn03.sch.id | Sandi: GuruSDN03!
--   5. Siswa Kelas 5: raka@sdn03.sch.id       | Sandi: SiswaSDN03!
--   6. Siswa Kelas 2: dina@sdn03.sch.id       | Sandi: SiswaSDN03!
-- ============================================================================

USE sahabat_digital;

-- 1. Akun pengguna demo (bcrypt cost=10 valid untuk PHP password_verify)
-- Seluruh akun demo dimulai dengan is_online = 0 dan last_seen_at = NULL
INSERT IGNORE INTO users (
  name,
  email,
  password_hash,
  role,
  status,
  avatar_url,
  is_online,
  last_seen_at,
  kelas,
  gender,
  frame_color,
  nip,
  subject,
  color_theme
) VALUES
  (
    'Admin SD Negeri 03 Pontianak Timur',
    'admin@sdn03.sch.id',
    '$2y$10$UpYXzr1FCauDMHj.W5Su4eOSGeQrsrmS2CTLNfvZAf.um79MTsQqy',
    'admin',
    'active',
    NULL,
    0,
    NULL,
    NULL,
    NULL,
    '#00B5D8',
    NULL,
    'Administrator Sekolah',
    '#2B569A'
  ),
  (
    'Ibu Sari Wulandari, S.Pd.',
    'sari@sdn03.sch.id',
    '$2y$10$Lw0OTsLSD2idsmKz3SRiS.160BGN79pGw6JwcnYR2mfU4UEVdoWPe',
    'guru',
    'active',
    NULL,
    0,
    NULL,
    NULL,
    'Perempuan',
    '#00B5D8',
    '198704122011012008',
    'Bimbingan & Wali Kelas 5',
    '#2B569A'
  ),
  (
    'Pak Budi Santoso, S.Pd.',
    'budi.guru@sdn03.sch.id',
    '$2y$10$Lw0OTsLSD2idsmKz3SRiS.160BGN79pGw6JwcnYR2mfU4UEVdoWPe',
    'guru',
    'active',
    NULL,
    0,
    NULL,
    NULL,
    'Laki-laki',
    '#00B5D8',
    '198409252009031004',
    'Pendidikan Pancasila & Karakter',
    '#0F766E'
  ),
  (
    'Pak Andi Pratama, S.Pd.',
    'andi.guru@sdn03.sch.id',
    '$2y$10$Lw0OTsLSD2idsmKz3SRiS.160BGN79pGw6JwcnYR2mfU4UEVdoWPe',
    'guru',
    'pending',
    NULL,
    0,
    NULL,
    NULL,
    'Laki-laki',
    '#00B5D8',
    '199302182022031009',
    'Guru PJOK & Pendamping Siswa',
    '#6D28D9'
  ),
  (
    'Raka Pratama',
    'raka@sdn03.sch.id',
    '$2y$10$KgPmV.s5wmweioYltYcX2.yKIUwxkTQLH0Y5mayrmYq3yj18GrCaW',
    'siswa',
    'active',
    NULL,
    0,
    NULL,
    5,
    'Laki-laki',
    '#00B5D8',
    NULL,
    NULL,
    '#2B569A'
  ),
  (
    'Dina Aulia',
    'dina@sdn03.sch.id',
    '$2y$10$KgPmV.s5wmweioYltYcX2.yKIUwxkTQLH0Y5mayrmYq3yj18GrCaW',
    'siswa',
    'active',
    NULL,
    0,
    NULL,
    2,
    'Perempuan',
    '#F472B6',
    NULL,
    NULL,
    '#2B569A'
  );

-- Ambil ID dinamis berdasarkan email agar aman meski database sudah berisi data lain
SET @admin_id := (SELECT id FROM users WHERE email = 'admin@sdn03.sch.id' LIMIT 1);
SET @sari_id  := (SELECT id FROM users WHERE email = 'sari@sdn03.sch.id' LIMIT 1);
SET @raka_id  := (SELECT id FROM users WHERE email = 'raka@sdn03.sch.id' LIMIT 1);

-- 2. Contoh 1 riwayat skor kuis untuk Raka (kelas 5)
INSERT INTO quiz_scores (student_id, module_slug, score, total_questions)
SELECT @raka_id, 'cyberbullying-dasar', 9, 10
FROM DUAL
WHERE @raka_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM quiz_scores
    WHERE student_id = @raka_id
      AND module_slug = 'cyberbullying-dasar'
  );

-- 3. Contoh 1 ruang percakapan awal antara Raka dan Ibu Sari
INSERT IGNORE INTO chat_rooms (student_id, teacher_id, status, theme, is_important)
SELECT @raka_id, @sari_id, 'active', 'default', 0
FROM DUAL
WHERE @raka_id IS NOT NULL AND @sari_id IS NOT NULL;

SET @room_raka_sari_id := (
  SELECT id
  FROM chat_rooms
  WHERE student_id = @raka_id
    AND teacher_id = @sari_id
  LIMIT 1
);

-- Pesan awal percakapan Raka <-> Ibu Sari (hanya dibuat jika ruang masih kosong)
INSERT INTO messages (room_id, sender_id, content, is_read)
SELECT @room_raka_sari_id,
       @raka_id,
       'Halo Ibu Sari, saya Raka dari kelas 5. Saya ingin bercerita tentang pesan ejekan di grup belajar kelas kemarin.',
       1
FROM DUAL
WHERE @room_raka_sari_id IS NOT NULL
  AND @raka_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM messages
    WHERE room_id = @room_raka_sari_id
      AND sender_id = @raka_id
  );

INSERT INTO messages (room_id, sender_id, content, is_read)
SELECT @room_raka_sari_id,
       @sari_id,
       'Halo Raka, terima kasih sudah berani bercerita ya. Ibu siap mendengarkan, silakan ceritakan perlahan apa yang terjadi.',
       0
FROM DUAL
WHERE @room_raka_sari_id IS NOT NULL
  AND @sari_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM messages
    WHERE room_id = @room_raka_sari_id
      AND sender_id = @sari_id
  );

-- 4. Notifikasi awal untuk Admin (guru pending) & Raka (balasan Ibu Sari)
INSERT INTO notifications (user_id, room_id, title, body, type, is_read)
SELECT @admin_id,
       NULL,
       'Guru baru menunggu persetujuan: Pak Andi Pratama, S.Pd.',
       'Email: andi.guru@sdn03.sch.id • NIP: 199302182022031009',
       'system',
       0
FROM DUAL
WHERE @admin_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM notifications
    WHERE user_id = @admin_id
      AND title = 'Guru baru menunggu persetujuan: Pak Andi Pratama, S.Pd.'
  );

INSERT INTO notifications (user_id, room_id, title, body, type, is_read)
SELECT @raka_id,
       @room_raka_sari_id,
       'Pesan baru dari Ibu Sari Wulandari, S.Pd.',
       'Halo Raka, terima kasih sudah berani bercerita ya. Ibu siap mendengarkan...',
       'chat',
       0
FROM DUAL
WHERE @raka_id IS NOT NULL
  AND @room_raka_sari_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM notifications
    WHERE user_id = @raka_id
      AND room_id = @room_raka_sari_id
      AND type = 'chat'
  );
