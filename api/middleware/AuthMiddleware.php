<?php
/**
 * Auth Middleware
 * 
 * Handles user authentication via session tokens.
 */

class AuthMiddleware {
    /**
     * Authenticate the current request
     * @return array User data
     * @throws UnauthorizedException
     */
    public static function authenticate(): array {
        $token = self::getBearerToken();
        
        if (!$token) {
            throw new UnauthorizedException('No authentication token provided');
        }
        
        $user = self::validateToken($token);
        
        if (!$user) {
            throw new UnauthorizedException('Invalid or expired token');
        }
        
        return $user;
    }
    
    /**
     * Get Bearer token from Authorization header
     * @return string|null
     */
    private static function getBearerToken(): ?string {
        $headers = getallheaders();
        $authHeader = $headers['Authorization'] ?? $headers['authorization'] ?? '';
        
        if (preg_match('/Bearer\s+(.+)$/i', $authHeader, $matches)) {
            return $matches[1];
        }
        
        return null;
    }
    
    /**
     * Validate a session token
     * @param string $token
     * @return array|null User data or null if invalid
     */
    private static function validateToken(string $token): ?array {
        $db = getDB();
        
        // Check session table
        $stmt = $db->prepare("
            SELECT s.user_id, u.email, u.name, u.role 
            FROM sessions s 
            JOIN users u ON s.user_id = u.id 
            WHERE s.token = ? AND s.expires_at > NOW()
        ");
        $stmt->execute([$token]);
        $session = $stmt->fetch();
        
        if ($session) {
            return [
                'id' => $session['user_id'],
                'email' => $session['email'],
                'name' => $session['name'],
                'role' => $session['role']
            ];
        }
        
        return null;
    }
    
    /**
     * Create a new session token for a user
     * @param string $userId
     * @return string Token
     */
    public static function createToken(string $userId): string {
        $db = getDB();
        $token = bin2hex(random_bytes(32));
        $expiresAt = date('Y-m-d H:i:s', time() + SESSION_LIFETIME);
        
        $stmt = $db->prepare("
            INSERT INTO sessions (user_id, token, expires_at) 
            VALUES (?, ?, ?)
        ");
        $stmt->execute([$userId, $token, $expiresAt]);
        
        return $token;
    }
    
    /**
     * Destroy a session token (logout)
     * @param string $token
     */
    public static function destroyToken(string $token): void {
        $db = getDB();
        $stmt = $db->prepare("DELETE FROM sessions WHERE token = ?");
        $stmt->execute([$token]);
    }
    
    /**
     * Check if user is admin
     * @param array $user
     * @return bool
     */
    public static function isAdmin(array $user): bool {
        return ($user['role'] ?? '') === 'admin';
    }
}
