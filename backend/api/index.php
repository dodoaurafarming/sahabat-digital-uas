<?php

declare(strict_types=1);

$allowedRoutes = [
    'auth',
    'users',
    'quiz',
    'chats',
    'messages',
    'notifications',
    'upload',
    'admin',
];

$rawRoute = $_GET['__route'] ?? '';
$route = is_string($rawRoute) ? strtolower(trim($rawRoute)) : '';

if ($route === '' || $route === 'health') {
    require __DIR__ . '/../index.php';
    exit;
}

if (in_array($route, $allowedRoutes, true)) {
    $targetFile = __DIR__ . '/../routes/' . $route . '.php';
    if (is_file($targetFile)) {
        require $targetFile;
        exit;
    }
}

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../helpers/response.php';

loadEnv(__DIR__ . '/../.env');
applyCorsHeaders();

sendJson([
    'status' => 'ERROR',
    'message' => 'Endpoint API tidak ditemukan',
], 404);
