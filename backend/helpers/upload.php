<?php

declare(strict_types=1);

const UPLOAD_MAX_BYTES = 2 * 1024 * 1024; // 2 MB

const UPLOAD_ALLOWED_MIMES = [
    'image/jpeg' => 'jpg',
    'image/png' => 'png',
    'image/webp' => 'webp',
    'image/gif' => 'gif',
];

if (!function_exists('envValue')) {
    function envValue(string $key, string $default = ''): string
    {
        if (array_key_exists($key, $_ENV) && $_ENV[$key] !== null && $_ENV[$key] !== '') {
            return (string) $_ENV[$key];
        }

        if (array_key_exists($key, $_SERVER) && $_SERVER[$key] !== null && $_SERVER[$key] !== '') {
            return (string) $_SERVER[$key];
        }

        $value = getenv($key);
        if ($value !== false && $value !== '') {
            return (string) $value;
        }

        if (array_key_exists($key, $_ENV) && $_ENV[$key] !== null) {
            return (string) $_ENV[$key];
        }

        if (array_key_exists($key, $_SERVER) && $_SERVER[$key] !== null) {
            return (string) $_SERVER[$key];
        }

        if ($value !== false) {
            return (string) $value;
        }

        return $default;
    }
}

function getCloudinaryConfig(): array
{
    return [
        'cloud_name' => trim(envValue('CLOUDINARY_CLOUD_NAME', '')),
        'api_key' => trim(envValue('CLOUDINARY_API_KEY', '')),
        'api_secret' => trim(envValue('CLOUDINARY_API_SECRET', '')),
    ];
}

function isCloudinaryConfigured(): bool
{
    $cfg = getCloudinaryConfig();
    return $cfg['cloud_name'] !== '' && $cfg['api_key'] !== '' && $cfg['api_secret'] !== '';
}

function buildCloudinarySignature(array $params, string $apiSecret): string
{
    ksort($params);
    $pairs = [];
    foreach ($params as $key => $value) {
        $stringValue = (string) $value;
        if ($stringValue !== '') {
            $pairs[] = $key . '=' . $stringValue;
        }
    }

    return sha1(implode('&', $pairs) . $apiSecret);
}

function resolveCloudinaryFolder(string $safeSubdir): string
{
    if ($safeSubdir === 'avatars') {
        return 'sahabat-digital/avatars';
    }

    if ($safeSubdir === 'chat') {
        return 'sahabat-digital/chat';
    }

    return 'sahabat-digital/' . $safeSubdir;
}

function uploadImageToCloudinary(
    string $tmpPath,
    string $mime,
    string $filename,
    string $safeSubdir,
    string $publicId,
    int $size,
    int $width,
    int $height
): array {
    if (!function_exists('curl_init') || !class_exists('CURLFile')) {
        sendJson([
            'status' => 'ERROR',
            'message' => 'Ekstensi PHP cURL tidak tersedia untuk unggah gambar ke Cloudinary',
        ], 500);
    }

    $cfg = getCloudinaryConfig();
    $folder = resolveCloudinaryFolder($safeSubdir);
    $timestamp = (string) time();

    $signParams = [
        'folder' => $folder,
        'public_id' => $publicId,
        'timestamp' => $timestamp,
    ];
    $signature = buildCloudinarySignature($signParams, $cfg['api_secret']);

    $endpoint = sprintf(
        'https://api.cloudinary.com/v1_1/%s/image/upload',
        rawurlencode($cfg['cloud_name'])
    );

    $postFields = [
        'file' => new CURLFile($tmpPath, $mime, $filename),
        'api_key' => $cfg['api_key'],
        'timestamp' => $timestamp,
        'folder' => $folder,
        'public_id' => $publicId,
        'signature' => $signature,
    ];

    $ch = curl_init($endpoint);
    if ($ch === false) {
        sendJson([
            'status' => 'ERROR',
            'message' => 'Gagal menginisialisasi koneksi ke Cloudinary',
        ], 502);
    }

    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $postFields,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 30,
        CURLOPT_CONNECTTIMEOUT => 10,
    ]);

    $responseBody = curl_exec($ch);
    $curlError = curl_error($ch);
    $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    unset($ch);

    if ($responseBody === false) {
        sendJson([
            'status' => 'ERROR',
            'message' => 'Gagal menghubungi Cloudinary: ' . ($curlError !== '' ? $curlError : 'Koneksi terputus'),
        ], 502);
    }

    $decoded = json_decode((string) $responseBody, true);
    if ($httpCode < 200 || $httpCode >= 300 || !is_array($decoded) || empty($decoded['secure_url'])) {
        $cloudError = is_array($decoded) && isset($decoded['error']['message'])
            ? (string) $decoded['error']['message']
            : 'Respons Cloudinary tidak valid (HTTP ' . $httpCode . ')';
        sendJson([
            'status' => 'ERROR',
            'message' => 'Gagal mengunggah gambar ke Cloudinary: ' . $cloudError,
        ], 502);
    }

    $secureUrl = (string) $decoded['secure_url'];

    return [
        'relative_path' => $secureUrl,
        'full_url' => $secureUrl,
        'secure_url' => $secureUrl,
        'storage' => 'cloudinary',
        'public_id' => (string) ($decoded['public_id'] ?? ($folder . '/' . $publicId)),
        'filename' => $filename,
        'mime' => $mime,
        'size' => (int) ($decoded['bytes'] ?? $size),
        'width' => (int) ($decoded['width'] ?? $width),
        'height' => (int) ($decoded['height'] ?? $height),
    ];
}

function extractCloudinaryPublicId(string $url, string $cloudName): ?string
{
    if ($cloudName === '') {
        return null;
    }

    $pattern = '~^https?://res\.cloudinary\.com/'
        . preg_quote($cloudName, '~')
        . '/image/upload/(?:[^/]+/)*?(sahabat-digital/[^?#]+)\.[a-z0-9]+(?:[?#].*)?$~i';

    if (preg_match($pattern, $url, $matches) === 1 && !empty($matches[1])) {
        return rawurldecode($matches[1]);
    }

    return null;
}

function destroyCloudinaryImage(string $publicId): void
{
    if ($publicId === '' || !function_exists('curl_init') || !isCloudinaryConfigured()) {
        return;
    }

    $cfg = getCloudinaryConfig();
    $timestamp = (string) time();
    $signature = buildCloudinarySignature([
        'public_id' => $publicId,
        'timestamp' => $timestamp,
    ], $cfg['api_secret']);

    $endpoint = sprintf(
        'https://api.cloudinary.com/v1_1/%s/image/destroy',
        rawurlencode($cfg['cloud_name'])
    );

    $ch = curl_init($endpoint);
    if ($ch === false) {
        return;
    }

    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => [
            'public_id' => $publicId,
            'timestamp' => $timestamp,
            'api_key' => $cfg['api_key'],
            'signature' => $signature,
        ],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 5,
        CURLOPT_CONNECTTIMEOUT => 3,
    ]);

    @curl_exec($ch);
    unset($ch);
}

function getUploadsRootPath(): string
{
    return dirname(__DIR__) . DIRECTORY_SEPARATOR . 'uploads';
}

function buildUploadFullUrl(?string $relativePath): ?string
{
    if ($relativePath === null || trim($relativePath) === '') {
        return null;
    }

    $trimmed = trim($relativePath);
    if (preg_match('#^https?://#i', $trimmed) === 1) {
        return $trimmed;
    }

    $cleanPath = ltrim(str_replace('\\', '/', $trimmed), '/');

    $appUrl = trim(envValue('APP_URL', ''));
    if ($appUrl !== '') {
        return rtrim($appUrl, '/') . '/' . $cleanPath;
    }

    $forwardedProto = strtolower(trim((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')));
    $isHttps = $forwardedProto === 'https'
        || (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
    $scheme = $isHttps ? 'https' : 'http';
    $host = $_SERVER['HTTP_HOST'] ?? 'localhost';
    $scriptName = str_replace('\\', '/', $_SERVER['SCRIPT_NAME'] ?? '');

    // Hapus segmen /api/index.php, /routes/nama_file.php, atau /index.php untuk memperoleh URL dasar folder backend
    $backendBase = preg_replace('#/(api/index\.php|routes/[^/]+|index\.php)$#', '', $scriptName);
    $backendBase = rtrim((string) $backendBase, '/');

    return sprintf('%s://%s%s/%s', $scheme, $host, $backendBase, $cleanPath);
}

function saveUploadedImage(
    string $fieldName,
    string $subdir,
    string $prefix,
    int $ownerId
): array {
    if (!isset($_FILES[$fieldName]) || !is_array($_FILES[$fieldName])) {
        sendJson(['status' => 'ERROR', 'message' => 'File gambar wajib diunggah'], 422);
    }

    $file = $_FILES[$fieldName];
    $errorCode = (int) ($file['error'] ?? UPLOAD_ERR_NO_FILE);

    if ($errorCode !== UPLOAD_ERR_OK) {
        $errorMessages = [
            UPLOAD_ERR_INI_SIZE => 'Ukuran file melebihi batas konfigurasi server (maksimal 2 MB)',
            UPLOAD_ERR_FORM_SIZE => 'Ukuran file melebihi batas maksimal 2 MB',
            UPLOAD_ERR_PARTIAL => 'File hanya terunggah sebagian, silakan coba lagi',
            UPLOAD_ERR_NO_FILE => 'Tidak ada file gambar yang dipilih',
            UPLOAD_ERR_NO_TMP_DIR => 'Direktori sementara server tidak tersedia',
            UPLOAD_ERR_CANT_WRITE => 'Server gagal menulis file ke penyimpanan',
            UPLOAD_ERR_EXTENSION => 'Unggahan file dihentikan oleh ekstensi server',
        ];

        $message = $errorMessages[$errorCode] ?? 'Gagal mengunggah file gambar';
        $statusCode = in_array($errorCode, [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) ? 413 : 422;
        sendJson(['status' => 'ERROR', 'message' => $message], $statusCode);
    }

    $size = (int) ($file['size'] ?? 0);
    if ($size <= 0) {
        sendJson(['status' => 'ERROR', 'message' => 'File gambar tidak boleh kosong'], 422);
    }

    if ($size > UPLOAD_MAX_BYTES) {
        sendJson(['status' => 'ERROR', 'message' => 'Ukuran gambar maksimal 2 MB'], 413);
    }

    $tmpPath = (string) ($file['tmp_name'] ?? '');
    if ($tmpPath === '' || !is_uploaded_file($tmpPath)) {
        sendJson(['status' => 'ERROR', 'message' => 'Sumber file unggahan tidak valid'], 400);
    }

    // Validasi isi biner gambar secara nyata menggunakan getimagesize()
    $imageInfo = @getimagesize($tmpPath);
    if ($imageInfo === false || empty($imageInfo['mime'])) {
        sendJson(['status' => 'ERROR', 'message' => 'File yang diunggah bukan gambar yang valid'], 422);
    }

    $width = (int) ($imageInfo[0] ?? 0);
    $height = (int) ($imageInfo[1] ?? 0);
    $mime = strtolower((string) $imageInfo['mime']);

    if ($width <= 0 || $height <= 0 || !array_key_exists($mime, UPLOAD_ALLOWED_MIMES)) {
        sendJson([
            'status' => 'ERROR',
            'message' => 'Format gambar tidak didukung. Gunakan JPG, PNG, WEBP, atau GIF',
        ], 422);
    }

    $safeSubdir = preg_replace('/[^a-z0-9_-]/i', '', $subdir) ?: 'media';
    $safePrefix = preg_replace('/[^a-z0-9_-]/i', '', $prefix) ?: 'img';
    $extension = UPLOAD_ALLOWED_MIMES[$mime];
    $randomSuffix = bin2hex(random_bytes(8));
    $publicId = sprintf('%s_%d_%s_%s', $safePrefix, $ownerId, date('YmdHis'), $randomSuffix);
    $filename = $publicId . '.' . $extension;

    // Mode Cloud (Vercel / Produksi): unggah langsung ke Cloudinary via PHP cURL
    if (isCloudinaryConfigured()) {
        return uploadImageToCloudinary(
            $tmpPath,
            $mime,
            $filename,
            $safeSubdir,
            $publicId,
            $size,
            $width,
            $height
        );
    }

    // Mode Lokal (Laragon): simpan ke folder backend/uploads/
    $targetDir = getUploadsRootPath() . DIRECTORY_SEPARATOR . $safeSubdir;
    if (!is_dir($targetDir) && !mkdir($targetDir, 0755, true) && !is_dir($targetDir)) {
        sendJson(['status' => 'ERROR', 'message' => 'Gagal menyiapkan direktori unggahan'], 500);
    }

    $destinationPath = $targetDir . DIRECTORY_SEPARATOR . $filename;

    if (!move_uploaded_file($tmpPath, $destinationPath)) {
        sendJson(['status' => 'ERROR', 'message' => 'Gagal menyimpan file gambar ke server'], 500);
    }

    $relativePath = 'uploads/' . $safeSubdir . '/' . $filename;

    return [
        'relative_path' => $relativePath,
        'full_url' => buildUploadFullUrl($relativePath),
        'storage' => 'local',
        'filename' => $filename,
        'mime' => $mime,
        'size' => $size,
        'width' => $width,
        'height' => $height,
    ];
}

function deleteUploadedImage(?string $relativePath): void
{
    if ($relativePath === null || trim($relativePath) === '') {
        return;
    }

    $trimmed = trim($relativePath);

    // Jika media lama berupa URL eksternal (mis. Cloudinary), jangan pernah crash/unlink lokal
    if (preg_match('#^https?://#i', $trimmed) === 1) {
        if (isCloudinaryConfigured()) {
            $cfg = getCloudinaryConfig();
            $publicId = extractCloudinaryPublicId($trimmed, $cfg['cloud_name']);
            if ($publicId !== null) {
                destroyCloudinaryImage($publicId);
            }
        }
        return;
    }

    $normalized = ltrim(str_replace('\\', '/', $trimmed), '/');
    if (!str_starts_with($normalized, 'uploads/')) {
        return;
    }

    $uploadsRoot = realpath(getUploadsRootPath());
    if ($uploadsRoot === false) {
        return;
    }

    $fullPath = dirname(__DIR__) . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $normalized);
    $resolvedFile = realpath($fullPath);

    if ($resolvedFile === false || !is_file($resolvedFile)) {
        return;
    }

    // Pastikan file benar-benar berada di dalam folder backend/uploads/
    if (!str_starts_with($resolvedFile, $uploadsRoot . DIRECTORY_SEPARATOR)) {
        return;
    }

    @unlink($resolvedFile);
}

function deleteLocalUploadedFile(?string $relativePath): void
{
    deleteUploadedImage($relativePath);
}
