<?php
/**
 * Rate Limit Middleware
 * 
 * Limits the number of requests per IP address.
 */

class RateLimitMiddleware {
    private static $maxRequests = 100; // requests per window
    private static $windowSeconds = 60; // 1 minute window
    
    /**
     * Handle rate limiting
     * @throws Exception if rate limit exceeded
     */
    public static function handle(): void {
        $clientIp = self::getClientIp();
        $key = "rate_limit:" . $clientIp;
        
        // Use file-based rate limiting for simplicity
        $rateDir = sys_get_temp_dir() . '/api_rate_limits';
        if (!is_dir($rateDir)) {
            mkdir($rateDir, 0755, true);
        }
        
        $rateFile = $rateDir . '/' . md5($key) . '.json';
        $now = time();
        
        $data = ['count' => 0, 'window_start' => $now];
        
        if (file_exists($rateFile)) {
            $existing = json_decode(file_get_contents($rateFile), true);
            if ($existing && ($now - $existing['window_start']) < self::$windowSeconds) {
                $data = $existing;
                $data['count']++;
            }
            // If window expired, reset
        }
        
        if ($data['count'] > self::$maxRequests) {
            header('X-RateLimit-Limit: ' . self::$maxRequests);
            header('X-RateLimit-Remaining: 0');
            header('X-RateLimit-Reset: ' . ($data['window_start'] + self::$windowSeconds));
            Response::tooManyRequests('Rate limit exceeded. Please try again later.');
            exit;
        }
        
        // Save updated count
        file_put_contents($rateFile, json_encode($data));
        
        // Set rate limit headers
        $remaining = self::$maxRequests - $data['count'];
        header('X-RateLimit-Limit: ' . self::$maxRequests);
        header('X-RateLimit-Remaining: ' . max(0, $remaining));
        header('X-RateLimit-Reset: ' . ($data['window_start'] + self::$windowSeconds));
    }
    
    /**
     * Get client IP address
     * @return string
     */
    private static function getClientIp(): string {
        $headers = [
            'HTTP_CF_CONNECTING_IP',     // Cloudflare
            'HTTP_X_FORWARDED_FOR',      // Load balancer
            'HTTP_X_REAL_IP',           // Nginx
            'REMOTE_ADDR'               // Direct
        ];
        
        foreach ($headers as $header) {
            if (!empty($_SERVER[$header])) {
                $ip = explode(',', $_SERVER[$header])[0];
                return trim($ip);
            }
        }
        
        return '127.0.0.1';
    }
}
