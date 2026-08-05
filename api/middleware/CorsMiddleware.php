<?php
/**
 * CORS Middleware
 * 
 * Handles Cross-Origin Resource Sharing headers.
 */

class CorsMiddleware {
    /**
     * Handle CORS headers
     */
    public static function handle(): void {
        // Set CORS headers
        header('Access-Control-Allow-Origin: ' . CORS_ORIGIN);
        header('Access-Control-Allow-Methods: ' . CORS_METHODS);
        header('Access-Control-Allow-Headers: ' . CORS_HEADERS);
        header('Access-Control-Allow-Credentials: true');
        header('Access-Control-Max-Age: 86400');
        
        // Handle preflight requests
        if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
            http_response_code(204);
            exit;
        }
    }
}
