<?php
/**
 * Database configuration for the spreadsheet application
 */

// Database configuration
define('DB_HOST', getenv('DB_HOST') ?: 'localhost');
define('DB_NAME', getenv('DB_NAME') ?: 'spreadsheet_app');
define('DB_USER', getenv('DB_USER') ?: 'root');
define('DB_PASS', getenv('DB_PASS') ?: '');

// Application settings
define('APP_NAME', 'Saraba Sheet API');
define('APP_VERSION', '1.0.0');
define('APP_DEBUG', getenv('APP_DEBUG') ?: false);

// CORS settings
define('CORS_ORIGIN', getenv('CORS_ORIGIN') ?: '*');
define('CORS_METHODS', 'GET, POST, PUT, DELETE, OPTIONS');
define('CORS_HEADERS', 'Content-Type, Authorization, X-Requested-With');

// Session settings
define('SESSION_LIFETIME', 86400 * 7); // 7 days

/**
 * Get database connection
 * @return PDO
 */
function getDB(): PDO {
    static $pdo = null;
    
    if ($pdo === null) {
        $dsn = "mysql:host=" . DB_HOST . ";dbname=" . DB_NAME . ";charset=utf8mb4";
        $options = [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ];
        
        try {
            $pdo = new PDO($dsn, DB_USER, DB_PASS, $options);
        } catch (PDOException $e) {
            // If database doesn't exist, try to create it
            if ($e->getCode() == 1049) {
                $dsn = "mysql:host=" . DB_HOST . ";charset=utf8mb4";
                $tempPdo = new PDO($dsn, DB_USER, DB_PASS, $options);
                $tempPdo->exec("CREATE DATABASE IF NOT EXISTS `" . DB_NAME . "` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
                $tempPdo = null;
                $pdo = new PDO($dsn, DB_USER, DB_PASS, $options);
            } else {
                throw $e;
            }
        }
    }
    
    return $pdo;
}

/**
 * Initialize database tables
 */
function initDatabase(): void {
    $db = getDB();
    
    // Create workbook table
    $db->exec("
        CREATE TABLE IF NOT EXISTS `workbooks` (
            `id` VARCHAR(36) PRIMARY KEY,
            `user_id` VARCHAR(36) NOT NULL,
            `name` VARCHAR(255) NOT NULL DEFAULT 'Untitled Workbook',
            `data` JSON NOT NULL,
            `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX `idx_user_id` (`user_id`),
            INDEX `idx_updated_at` (`updated_at`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    
    // Create audit_log table
    $db->exec("
        CREATE TABLE IF NOT EXISTS `audit_log` (
            `id` VARCHAR(36) PRIMARY KEY,
            `workbook_id` VARCHAR(36) NOT NULL,
            `user_id` VARCHAR(36) NOT NULL,
            `user_name` VARCHAR(255),
            `user_role` ENUM('admin', 'user') DEFAULT 'user',
            `action` VARCHAR(100) NOT NULL,
            `detail` TEXT,
            `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX `idx_workbook_id` (`workbook_id`),
            INDEX `idx_user_id` (`user_id`),
            INDEX `idx_created_at` (`created_at`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    
    // Create users table
    $db->exec("
        CREATE TABLE IF NOT EXISTS `users` (
            `id` VARCHAR(36) PRIMARY KEY,
            `email` VARCHAR(255) NOT NULL UNIQUE,
            `name` VARCHAR(255) NOT NULL,
            `password_hash` VARCHAR(255) NOT NULL,
            `role` ENUM('admin', 'user') DEFAULT 'user',
            `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX `idx_email` (`email`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
}

// Initialize database on first run
if (file_exists(__DIR__ . '/config.php')) {
    try {
        initDatabase();
    } catch (Exception $e) {
        error_log("Database initialization failed: " . $e->getMessage());
    }
}
