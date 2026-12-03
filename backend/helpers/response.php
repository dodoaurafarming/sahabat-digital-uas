<?php

declare(strict_types=1);

function normalizeCorsOrigin(string $origin): string
{
    $trimmed = trim($origin);
    if ($trimmed === '' || $trimmed === '*') {
        return $trimmed;
    }

    return rtrim($trimmed, '/');
}

function applyCorsHeaders(): void
{
    if (function_exists('envValue')) {
        $rawConfigured = envValue('CORS_ORIGIN', '');
    } else {
        $envRaw = $_ENV['CORS_ORIGIN'] ?? null;
        $serverRaw = $_SERVER['CORS_ORIGIN'] ?? null;
        $getenvRaw = getenv('CORS_ORIGIN');

        if ($envRaw !== null && trim((string) $envRaw) !== '') {
            $rawConfigured = (string) $envRaw;
        } elseif ($serverRaw !== null && trim((string) $serverRaw) !== '') {
            $rawConfigured = (string) $serverRaw;
        } elseif ($getenvRaw !== false && trim((string) $getenvRaw) !== '') {
            $rawConfigured = (string) $getenvRaw;
        } else {
            $rawConfigured = '';
        }
    }

    $configured = trim($rawConfigured) !== '' ? $rawConfigured : 'http://localhost:5173';

    $parsedOrigins = array_values(array_filter(
        array_map('normalizeCorsOrigin', explode(',', $configured)),
        static fn(string $item): bool => $item !== ''
    ));

    $allowAnyOrigin = in_array('*', $parsedOrigins, true);
    $allowedOrigins = array_values(array_filter(
        $parsedOrigins,
        static fn(string $item): bool => $item !== '*'
    ));

    $defaultDevOrigins = [
        'http://localhost:5173',
        'http://127.0.0.1:5173',
        'http://localhost:5174',
        'http://127.0.0.1:5174',
    ];
    foreach ($defaultDevOrigins as $devOrigin) {
        if (!in_array($devOrigin, $allowedOrigins, true)) {
            $allowedOrigins[] = $devOrigin;
        }
    }

    $requestOrigin = normalizeCorsOrigin((string) ($_SERVER['HTTP_ORIGIN'] ?? ''));

    if ($requestOrigin !== '' && ($allowAnyOrigin || in_array($requestOrigin, $allowedOrigins, true))) {
        $originToSend = $requestOrigin;
    } else {
        $originToSend = $allowedOrigins[0] ?? 'http://localhost:5173';
    }

    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header('Vary: Origin');
    header('Access-Control-Allow-Origin: ' . $originToSend);
    header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With, Accept');
    header('Access-Control-Allow-Credentials: true');
    header('Access-Control-Max-Age: 86400');

    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

function getJsonInput(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }

    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function sendJson(array $payload, int $statusCode = 200): void
{
    http_response_code($statusCode);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}
