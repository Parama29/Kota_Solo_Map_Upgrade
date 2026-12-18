<?php
/**
 * RuteSolo Database Connection Module
 * 
 * Provides PDO singleton connection with error handling and timeout configuration.
 * Uses configuration from config.php with environment variable fallbacks.
 * 
 * Connection Features:
 * - PDO singleton pattern (one connection per request)
 * - UTF-8 MB4 charset for full Unicode support
 * - 5-second connection timeout to prevent hanging
 * - Exception mode for error handling
 * - Prepared statement emulation disabled for security
 * 
 * Requirements Validation:
 * - Requirement 4.1.1: Connection failure triggers fallback
 * - Proper error logging without exposing details to frontend
 * 
 * @package RuteSolo
 * @subpackage API
 * @throws RuntimeException if config file is missing
 * @throws PDOException if database connection fails
 */

// Load database configuration from config.php
$configFile = __DIR__ . '/config.php';
if (!is_file($configFile)) {
    throw new RuntimeException('Database configuration missing.');
}
$config = require $configFile;
$GLOBALS['_dbConfig'] = isset($config['db']) ? $config['db'] : array();

/**
 * Get PDO database connection (singleton)
 * 
 * Returns the same PDO instance for all calls within a single request.
 * Throws PDOException on connection failure, which triggers fallback layer.
 * 
 * @return PDO Database connection instance
 * @throws PDOException if connection fails or times out
 */
function db()
{
    static $pdo = null;
    
    // Return existing connection if already established
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    
    // Extract database configuration
    $db = $GLOBALS['_dbConfig'];
    $charset = isset($db['charset']) ? $db['charset'] : 'utf8mb4';
    
    // Build DSN string
    $dsn = 'mysql:host=' . $db['host'] . ';port=' . (int)$db['port'] . ';dbname=' . $db['name'] . ';charset=' . $charset;
    
    // Create PDO connection with secure options
    $pdo = new PDO($dsn, $db['user'], $db['password'], array(
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,  // Throw exceptions on errors
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,        // Return associative arrays
        PDO::ATTR_EMULATE_PREPARES   => false,                   // Use real prepared statements
        PDO::ATTR_TIMEOUT            => 5,                       // 5-second connection timeout
    ));
    
    // Explicitly set charset and collation for the session
    $pdo->exec("SET NAMES 'utf8mb4' COLLATE 'utf8mb4_unicode_ci'");
    $pdo->exec("SET CHARACTER SET utf8mb4");
    
    return $pdo;
}
