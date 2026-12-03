<?php

declare(strict_types=1);

function loadEnv(string $path): void
{
    if (!file_exists($path)) {
        return;
    }

    $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if ($lines === false) {
        return;
    }

    foreach ($lines as $line) {
        $trimmed = trim($line);
        if ($trimmed === '' || str_starts_with($trimmed, '#') || !str_contains($trimmed, '=')) {
            continue;
        }

        [$key, $value] = explode('=', $trimmed, 2);
        $key = trim($key);
        $value = trim($value, " \t\n\r\0\x0B\"'");

        if (!array_key_exists($key, $_ENV)) {
            $_ENV[$key] = $value;
        }
    }
}

function getEnvValue(string $key, string $default = ''): string
{
    if (array_key_exists($key, $_ENV) && $_ENV[$key] !== null) {
        return (string) $_ENV[$key];
    }

    if (array_key_exists($key, $_SERVER) && $_SERVER[$key] !== null) {
        return (string) $_SERVER[$key];
    }

    $value = getenv($key);
    if ($value !== false) {
        return (string) $value;
    }

    return $default;
}

function getDbConnection(): PDO
{
    loadEnv(__DIR__ . '/../.env');

    $host = getEnvValue('DB_HOST', '127.0.0.1');
    $port = getEnvValue('DB_PORT', '3309');
    $name = getEnvValue('DB_NAME', 'sahabat_digital');
    $user = getEnvValue('DB_USER', 'root');
    $pass = getEnvValue('DB_PASS', '');
    $sslCa = trim(getEnvValue('DB_SSL_CA', ''));
    $sslVerifyRaw = strtolower(trim(getEnvValue('DB_SSL_VERIFY', 'true')));

    $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', $host, $port, $name);

    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ];

    if ($sslCa !== '') {
        $resolvedSslCa = $sslCa;
        if (!file_exists($resolvedSslCa)) {
            $relativeCandidate = dirname(__DIR__) . DIRECTORY_SEPARATOR . ltrim($sslCa, '/\\');
            if (file_exists($relativeCandidate)) {
                $resolvedSslCa = $relativeCandidate;
            }
        }

        $sslCaAttr = defined('Pdo\\Mysql::ATTR_SSL_CA')
            ? constant('Pdo\\Mysql::ATTR_SSL_CA')
            : (defined('PDO::MYSQL_ATTR_SSL_CA') ? PDO::MYSQL_ATTR_SSL_CA : null);

        if ($sslCaAttr !== null) {
            $options[$sslCaAttr] = $resolvedSslCa;
        }

        $sslVerifyAttr = defined('Pdo\\Mysql::ATTR_SSL_VERIFY_SERVER_CERT')
            ? constant('Pdo\\Mysql::ATTR_SSL_VERIFY_SERVER_CERT')
            : (defined('PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT') ? PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT : null);

        if ($sslVerifyAttr !== null) {
            $options[$sslVerifyAttr] = !in_array($sslVerifyRaw, ['0', 'false', 'no', 'off'], true);
        }
    }

    return new PDO($dsn, $user, $pass, $options);
}