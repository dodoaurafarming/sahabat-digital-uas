<?php

declare(strict_types=1);

function loadEnv(string $path): void
{
    if (!is_file($path) || !is_readable($path)) {
        return;
    }

    $lines = @file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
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

function getEnvValue(string $key, string $default = ''): string
{
    return envValue($key, $default);
}

function detectSystemCaBundlePath(): string
{
    $candidates = [
        '/etc/pki/tls/certs/ca-bundle.crt',
        '/etc/ssl/certs/ca-certificates.crt',
        '/etc/ssl/cert.pem',
    ];

    foreach ($candidates as $candidate) {
        if (is_file($candidate) && is_readable($candidate)) {
            return $candidate;
        }
    }

    return '';
}

function getDbConnection(): PDO
{
    loadEnv(__DIR__ . '/../.env');

    $host = trim(getEnvValue('DB_HOST', '127.0.0.1'));
    if ($host === '') {
        $host = '127.0.0.1';
    }

    $port = trim(getEnvValue('DB_PORT', '3306'));
    if ($port === '') {
        $port = '3306';
    }

    $name = trim(getEnvValue('DB_NAME', 'sahabat_digital'));
    if ($name === '') {
        $name = 'sahabat_digital';
    }

    $user = getEnvValue('DB_USER', 'root');
    $pass = getEnvValue('DB_PASS', '');

    $sslEnabledRaw = strtolower(trim(getEnvValue('DB_SSL', '')));
    $sslEnabled = in_array($sslEnabledRaw, ['1', 'true', 'yes', 'on'], true);
    $sslCa = trim(getEnvValue('DB_SSL_CA', ''));
    $sslVerifyRaw = strtolower(trim(getEnvValue('DB_SSL_VERIFY', 'true')));
    $disableSslVerify = in_array($sslVerifyRaw, ['0', 'false', 'no', 'off'], true);

    $useSsl = $sslEnabled
        || ($sslCa !== '' && !in_array(strtolower($sslCa), ['0', 'false', 'no', 'off'], true));

    $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', $host, $port, $name);

    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ];

    if ($useSsl) {
        $resolvedSslCa = '';

        if ($sslCa === '' || strtolower($sslCa) === 'auto') {
            $resolvedSslCa = detectSystemCaBundlePath();
        } else {
            $resolvedSslCa = $sslCa;
            if (!is_file($resolvedSslCa)) {
                $relativeCandidate = dirname(__DIR__) . DIRECTORY_SEPARATOR . ltrim($sslCa, '/\\');
                if (is_file($relativeCandidate)) {
                    $resolvedSslCa = $relativeCandidate;
                }
            }
        }

        $sslCaAttr = defined('Pdo\\Mysql::ATTR_SSL_CA')
            ? constant('Pdo\\Mysql::ATTR_SSL_CA')
            : (defined('PDO::MYSQL_ATTR_SSL_CA') ? PDO::MYSQL_ATTR_SSL_CA : null);

        if ($sslCaAttr !== null && $resolvedSslCa !== '') {
            $options[$sslCaAttr] = $resolvedSslCa;
        }

        $sslVerifyAttr = defined('Pdo\\Mysql::ATTR_SSL_VERIFY_SERVER_CERT')
            ? constant('Pdo\\Mysql::ATTR_SSL_VERIFY_SERVER_CERT')
            : (defined('PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT') ? PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT : null);

        if ($sslVerifyAttr !== null) {
            if ($disableSslVerify) {
                $options[$sslVerifyAttr] = false;
            } elseif ($resolvedSslCa !== '') {
                $options[$sslVerifyAttr] = true;
            }
        }
    }

    return new PDO($dsn, $user, $pass, $options);
}
