<?php
/**
 * Response Helper
 * 
 * Provides methods for sending consistent JSON responses.
 */

class Response {
    /**
     * Send a success response
     * @param mixed $data
     * @param int $statusCode
     */
    public static function success($data = null, int $statusCode = 200): void {
        http_response_code($statusCode);
        echo json_encode([
            'success' => true,
            'data' => $data
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }
    
    /**
     * Send an error response
     * @param string $message
     * @param int $statusCode
     * @param mixed $errors
     */
    public static function error(string $message, int $statusCode = 400, $errors = null): void {
        http_response_code($statusCode);
        $response = [
            'success' => false,
            'message' => $message
        ];
        
        if ($errors !== null) {
            $response['errors'] = $errors;
        }
        
        echo json_encode($response, JSON_UNESCAPED_UNICODE);
        exit;
    }
    
    /**
     * Send a 400 Bad Request response
     */
    public static function badRequest(string $message = 'Bad request'): void {
        self::error($message, 400);
    }
    
    /**
     * Send a 401 Unauthorized response
     */
    public static function unauthorized(string $message = 'Unauthorized'): void {
        self::error($message, 401);
    }
    
    /**
     * Send a 403 Forbidden response
     */
    public static function forbidden(string $message = 'Forbidden'): void {
        self::error($message, 403);
    }
    
    /**
     * Send a 404 Not Found response
     */
    public static function notFound(string $message = 'Not found'): void {
        self::error($message, 404);
    }
    
    /**
     * Send a 405 Method Not Allowed response
     */
    public static function methodNotAllowed(): void {
        self::error('Method not allowed', 405);
    }
    
    /**
     * Send a 429 Too Many Requests response
     */
    public static function tooManyRequests(string $message = 'Too many requests'): void {
        self::error($message, 429);
    }
    
    /**
     * Send a 500 Internal Server Error response
     */
    public static function serverError(string $message = 'Internal server error'): void {
        self::error($message, 500);
    }
}

/**
 * Custom Exception Classes
 */
class ValidationException extends Exception {}
class NotFoundException extends Exception {}
class UnauthorizedException extends Exception {}
class ForbiddenException extends Exception {}
