<?php

declare(strict_types=1);

function base64UrlEncode(string $data): string
{
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function base64UrlDecode(string $data): string
{
    $remainder = strlen($data) % 4;
    if ($remainder !== 0) {
        $data .= str_repeat('=', 4 - $remainder);
    }

    $decoded = base64_decode(strtr($data, '-_', '+/'), true);
    return $decoded === false ? '' : $decoded;
}

function getJwtSecret(): string
{
    if (function_exists('envValue')) {
        $secret = trim(envValue('JWT_SECRET', ''));
        if ($secret !== '') {
            return $secret;
        }
    } else {
        foreach ([$_ENV['JWT_SECRET'] ?? null, $_SERVER['JWT_SECRET'] ?? null, getenv('JWT_SECRET')] as $candidate) {
            if ($candidate !== false && $candidate !== null && trim((string) $candidate) !== '') {
                return trim((string) $candidate);
            }
        }
    }

    return 'sahabat_digital_default_secret';
}

function generateToken(array $user): string
{
    $header = base64UrlEncode(json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
    $payload = base64UrlEncode(json_encode([
        'sub' => (int) $user['id'],
        'name' => $user['name'],
        'email' => $user['email'],
        'role' => $user['role'],
        'iat' => time(),
        'exp' => time() + (60 * 60 * 24 * 7),
    ]));

    $signature = hash_hmac('sha256', "$header.$payload", getJwtSecret(), true);
    return "$header.$payload." . base64UrlEncode($signature);
}

function verifyToken(string $token): ?array
{
    $parts = explode('.', $token);
    if (count($parts) !== 3) {
        return null;
    }

    [$header, $payload, $signature] = $parts;
    $expected = base64UrlEncode(hash_hmac('sha256', "$header.$payload", getJwtSecret(), true));

    if (!hash_equals($expected, $signature)) {
        return null;
    }

    $data = json_decode(base64UrlDecode($payload), true);
    if (!is_array($data) || ($data['exp'] ?? 0) < time()) {
        return null;
    }

    return $data;
}

function getBearerToken(): ?string
{
    $authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';

    if ($authHeader === '' && function_exists('getallheaders')) {
        $headers = getallheaders();
        foreach ($headers as $key => $value) {
            if (strtolower((string) $key) === 'authorization') {
                $authHeader = (string) $value;
                break;
            }
        }
    }

    if (preg_match('/Bearer\s+(\S+)/i', $authHeader, $matches)) {
        return $matches[1];
    }

    return null;
}

const PRESENCE_TTL_SECONDS = 45;
const PRESENCE_TOUCH_THROTTLE_SECONDS = 10;

function onlineSqlCondition(string $tableAlias = ''): string
{
    $prefix = $tableAlias !== '' ? $tableAlias . '.' : '';
    return sprintf(
        '(%1$sis_online = 1 AND %1$slast_seen_at IS NOT NULL AND %1$slast_seen_at >= (NOW() - INTERVAL %2$d SECOND))',
        $prefix,
        PRESENCE_TTL_SECONDS
    );
}

function onlineSqlSelect(string $tableAlias = '', string $columnAlias = 'is_online'): string
{
    return sprintf('CASE WHEN %s THEN 1 ELSE 0 END AS %s', onlineSqlCondition($tableAlias), $columnAlias);
}

function touchUserPresence(PDO $pdo, int $userId, bool $force = false): void
{
    if ($userId <= 0) {
        return;
    }

    if ($force) {
        $stmt = $pdo->prepare('UPDATE users SET is_online = 1, last_seen_at = NOW() WHERE id = ?');
        $stmt->execute([$userId]);
        return;
    }

    // Perbarui secara efisien agar polling sering tidak memicu tulis DB berlebihan
    $stmt = $pdo->prepare(
        sprintf(
            'UPDATE users
             SET is_online = 1, last_seen_at = NOW()
             WHERE id = ?
               AND (is_online = 0 OR last_seen_at IS NULL OR last_seen_at < (NOW() - INTERVAL %d SECOND))',
            PRESENCE_TOUCH_THROTTLE_SECONDS
        )
    );
    $stmt->execute([$userId]);
}

function requireAuth(?array $allowedRoles = null, ?PDO $pdo = null, bool $touchPresence = true): array
{
    $token = getBearerToken();
    if ($token === null) {
        sendJson(['status' => 'ERROR', 'message' => 'Token autentikasi diperlukan'], 401);
    }

    $payload = verifyToken($token);
    if ($payload === null) {
        sendJson(['status' => 'ERROR', 'message' => 'Token tidak valid atau sudah kedaluwarsa'], 401);
    }

    if ($allowedRoles !== null && !in_array($payload['role'] ?? '', $allowedRoles, true)) {
        sendJson(['status' => 'ERROR', 'message' => 'Akses ditolak untuk peran ini'], 403);
    }

    if ($pdo !== null && $touchPresence && isset($payload['sub'])) {
        touchUserPresence($pdo, (int) $payload['sub']);
    }

    return $payload;
}