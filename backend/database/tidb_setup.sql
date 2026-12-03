-- ============================================================================
-- Setup Lengkap TiDB Cloud Serverless — Sahabat Digital (SD Negeri 03 Pontianak Timur)
-- Siap dijalankan langsung di TiDB Cloud SQL Editor (idempoten).
--
-- Catatan TiDB Cloud:
--   - Seluruh tabel memakai AUTO_ID_CACHE = 1 (khususnya `messages` & `notifications`)
--     agar ID AUTO_INCREMENT selalu naik monotonik dan kompatibel dengan HTTP polling `after_id`.
--   - Seluruh akun demo dimulai dengan is_online = 0 dan last_seen_at = NULL.
--
-- Daftar Akun Demo:
--   1. Admin         : admin@sdn03.sch.id      | Sandi: AdminSDN03!
--   2. Guru (Aktif)  : sari@sdn03.sch.id       | Sandi: GuruSDN03!
--   3. Guru (Aktif)  : budi.guru@sdn03.sch.id  | Sandi: GuruSDN03!
--   4. Guru (Pending): andi.guru@sdn03.sch.id  | Sandi: GuruSDN03!
--   5. Siswa Kelas 5 : raka@sdn03.sch.id       | Sandi: SiswaSDN03!
--   6. Siswa Kelas 2 : dina@sdn03.sch.id       | Sandi: SiswaSDN03!
-- ============================================================================

CREATE DATABASE IF NOT EXISTS sahabat_digital
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE sahabat_digital;

-- ============================================================================
-- BAGIAN 1: STRUKTUR TABEL (SCHEMA TERBARU + AUTO_ID_CACHE = 1)
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('siswa', 'guru', 'admin') NOT NULL DEFAULT 'siswa',
  status ENUM('pending', 'active', 'rejected') NOT NULL DEFAULT 'active',
  reject_reason VARCHAR(255) DEFAULT NULL,
  avatar_url VARCHAR(255) DEFAULT NULL,
  is_online TINYINT(1) NOT NULL DEFAULT 0,
  last_seen_at TIMESTAMP NULL DEFAULT NULL,
  kelas TINYINT UNSIGNED DEFAULT NULL,
  gender VARCHAR(20) DEFAULT NULL,
  frame_color VARCHAR(20) NOT NULL DEFAULT '#00B5D8',
  nip VARCHAR(30) DEFAULT NULL,
  subject VARCHAR(100) DEFAULT NULL,
  color_theme VARCHAR(20) NOT NULL DEFAULT '#2B569A',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_role_status (role, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_ID_CACHE = 1;

CREATE TABLE IF NOT EXISTS chat_rooms (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  student_id INT UNSIGNED NOT NULL,
  teacher_id INT UNSIGNED NOT NULL,
  status ENUM('active', 'closed') NOT NULL DEFAULT 'active',
  theme VARCHAR(30) NOT NULL DEFAULT 'default',
  is_important TINYINT(1) NOT NULL DEFAULT 0,
  hidden_by_teacher TINYINT(1) NOT NULL DEFAULT 0,
  hidden_by_student TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_student_teacher (student_id, teacher_id),
  INDEX idx_chat_rooms_teacher_updated (teacher_id, updated_at),
  INDEX idx_chat_rooms_student_updated (student_id, updated_at),
  CONSTRAINT fk_chat_rooms_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_chat_rooms_teacher FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_ID_CACHE = 1;

CREATE TABLE IF NOT EXISTS messages (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  room_id INT UNSIGNED NOT NULL,
  sender_id INT UNSIGNED NOT NULL,
  content TEXT DEFAULT NULL,
  image_url VARCHAR(255) DEFAULT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  hidden_by_teacher TINYINT(1) NOT NULL DEFAULT 0,
  hidden_by_student TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_messages_room_created (room_id, created_at),
  INDEX idx_messages_room_id (room_id, id),
  CONSTRAINT fk_messages_room FOREIGN KEY (room_id) REFERENCES chat_rooms(id) ON DELETE CASCADE,
  CONSTRAINT fk_messages_sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_ID_CACHE = 1;

CREATE TABLE IF NOT EXISTS notifications (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  room_id INT UNSIGNED DEFAULT NULL,
  title VARCHAR(150) NOT NULL,
  body TEXT NOT NULL,
  type ENUM('chat', 'material', 'system') NOT NULL DEFAULT 'chat',
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notifications_user_read (user_id, is_read),
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_notifications_room FOREIGN KEY (room_id) REFERENCES chat_rooms(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_ID_CACHE = 1;

CREATE TABLE IF NOT EXISTS quiz_scores (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  student_id INT UNSIGNED NOT NULL,
  module_slug VARCHAR(100) NOT NULL DEFAULT 'cyberbullying-dasar',
  score TINYINT UNSIGNED NOT NULL,
  total_questions TINYINT UNSIGNED NOT NULL DEFAULT 10,
  completed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_quiz_scores_student (student_id, module_slug),
  CONSTRAINT fk_quiz_scores_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_ID_CACHE = 1;

-- ============================================================================
-- BAGIAN 2: SEEDER AKUN DEMO & DATA AWAL (IDEMPOTEN)
-- ============================================================================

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
