<?php
/**
 * User Controller
 * 
 * Handles user authentication and profile management.
 */

class UserController {
    /**
     * Login user
     */
    public static function login(): void {
        $data = Validator::getJsonBody();
        Validator::required($data, ['email', 'password']);
        
        $db = getDB();
        
        $stmt = $db->prepare("SELECT id, email, name, password_hash, role FROM users WHERE email = ?");
        $stmt->execute([$data['email']]);
        $user = $stmt->fetch();
        
        if (!$user || !password_verify($data['password'], $user['password_hash'])) {
            throw new UnauthorizedException('Invalid email or password');
        }
        
        // Create session token
        $token = AuthMiddleware::createToken($user['id']);
        
        Response::success([
            'token' => $token,
            'user' => [
                'id' => $user['id'],
                'email' => $user['email'],
                'name' => $user['name'],
                'role' => $user['role']
            ]
        ]);
    }
    
    /**
     * Register new user
     */
    public static function register(): void {
        $data = Validator::getJsonBody();
        Validator::required($data, ['email', 'password', 'name']);
        
        if (!Validator::isEmail($data['email'])) {
            throw new ValidationException('Invalid email format');
        }
        
        if (!Validator::isStrongPassword($data['password'])) {
            throw new ValidationException('Password must be at least 6 characters');
        }
        
        $db = getDB();
        
        // Check if email already exists
        $stmt = $db->prepare("SELECT id FROM users WHERE email = ?");
        $stmt->execute([$data['email']]);
        
        if ($stmt->fetch()) {
            throw new ValidationException('Email already registered');
        }
        
        // Create user
        $id = UUID::generate();
        $passwordHash = password_hash($data['password'], PASSWORD_DEFAULT);
        $name = Validator::sanitize($data['name']);
        // First registered user becomes admin so the app can be bootstrapped.
        $count = (int)$db->query("SELECT COUNT(*) AS c FROM users")->fetch()['c'];
        $role = $count === 0 ? 'admin' : 'user';
        
        $stmt = $db->prepare("
            INSERT INTO users (id, email, name, password_hash, role) 
            VALUES (?, ?, ?, ?, ?)
        ");
        $stmt->execute([$id, $data['email'], $name, $passwordHash, $role]);
        
        // Create session token
        $token = AuthMiddleware::createToken($id);
        
        Response::success([
            'token' => $token,
            'user' => [
                'id' => $id,
                'email' => $data['email'],
                'name' => $name,
                'role' => $role
            ]
        ], 201);
    }
    
    /**
     * Get current user profile
     * @param array $user
     */
    public static function getProfile(array $user): void {
        $db = getDB();
        
        $stmt = $db->prepare("SELECT id, email, name, role, created_at FROM users WHERE id = ?");
        $stmt->execute([$user['id']]);
        $userData = $stmt->fetch();
        
        if (!$userData) {
            throw new NotFoundException('User not found');
        }
        
        Response::success($userData);
    }
    
    /**
     * Update user profile
     * @param array $user
     */
    public static function updateProfile(array $user): void {
        $data = Validator::getJsonBody();
        
        $db = getDB();
        
        $updates = [];
        $params = [];
        
        if (isset($data['name'])) {
            $updates[] = 'name = ?';
            $params[] = Validator::sanitize($data['name']);
        }
        
        if (isset($data['password'])) {
            if (!Validator::isStrongPassword($data['password'])) {
                throw new ValidationException('Password must be at least 6 characters');
            }
            $updates[] = 'password_hash = ?';
            $params[] = password_hash($data['password'], PASSWORD_DEFAULT);
        }
        
        if (empty($updates)) {
            Response::success(['message' => 'No changes to update']);
            return;
        }
        
        $params[] = $user['id'];
        
        $stmt = $db->prepare("
            UPDATE users 
            SET " . implode(', ', $updates) . " 
            WHERE id = ?
        ");
        $stmt->execute($params);
        
        Response::success(['message' => 'Profile updated successfully']);
    }
    
    /**
     * Logout user (destroy token)
     */
    public static function logout(): void {
        $token = self::getBearerToken();
        
        if ($token) {
            AuthMiddleware::destroyToken($token);
        }
        
        Response::success(['message' => 'Logged out successfully']);
    }
    
    /**
     * Get Bearer token from Authorization header
     */
    private static function getBearerToken(): ?string {
        $headers = getallheaders();
        $authHeader = $headers['Authorization'] ?? $headers['authorization'] ?? '';
        
        if (preg_match('/Bearer\s+(.+)$/i', $authHeader, $matches)) {
            return $matches[1];
        }
        
        return null;
    }
}
