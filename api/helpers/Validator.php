<?php
/**
 * Validator Helper
 * 
 * Provides methods for validating input data.
 */

class Validator {
    /**
     * Validate required fields
     * @param array $data
     * @param array $requiredFields
     * @throws ValidationException
     */
    public static function required(array $data, array $requiredFields): void {
        foreach ($requiredFields as $field) {
            if (!isset($data[$field]) || (is_string($data[$field]) && trim($data[$field]) === '')) {
                throw new ValidationException("Field '{$field}' is required");
            }
        }
    }
    
    /**
     * Validate email format
     * @param string $email
     * @return bool
     */
    public static function isEmail(string $email): bool {
        return filter_var($email, FILTER_VALIDATE_EMAIL) !== false;
    }
    
    /**
     * Validate password strength
     * @param string $password
     * @param int $minLength
     * @return bool
     */
    public static function isStrongPassword(string $password, int $minLength = 6): bool {
        return strlen($password) >= $minLength;
    }
    
    /**
     * Sanitize string input
     * @param string $input
     * @return string
     */
    public static function sanitize(string $input): string {
        return htmlspecialchars(trim($input), ENT_QUOTES, 'UTF-8');
    }
    
    /**
     * Sanitize array of inputs
     * @param array $data
     * @return array
     */
    public static function sanitizeArray(array $data): array {
        $sanitized = [];
        foreach ($data as $key => $value) {
            if (is_string($value)) {
                $sanitized[$key] = self::sanitize($value);
            } elseif (is_array($value)) {
                $sanitized[$key] = self::sanitizeArray($value);
            } else {
                $sanitized[$key] = $value;
            }
        }
        return $sanitized;
    }
    
    /**
     * Get JSON request body
     * @return array
     * @throws ValidationException
     */
    public static function getJsonBody(): array {
        $contentType = $_SERVER['CONTENT_TYPE'] ?? '';
        
        if (strpos($contentType, 'application/json') === false) {
            throw new ValidationException('Content-Type must be application/json');
        }
        
        $rawBody = file_get_contents('php://input');
        $data = json_decode($rawBody, true);
        
        if (json_last_error() !== JSON_ERROR_NONE) {
            throw new ValidationException('Invalid JSON: ' . json_last_error_msg());
        }
        
        return $data ?? [];
    }
    
    /**
     * Validate cell address format (e.g., A1, B2, AA100)
     * @param string $address
     * @return bool
     */
    public static function isValidCellAddress(string $address): bool {
        return preg_match('/^[A-Z]+\d+$/', $address) === 1;
    }
    
    /**
     * Validate sheet name
     * @param string $name
     * @return bool
     */
    public static function isValidSheetName(string $name): bool {
        // Sheet names must be 1-31 characters, cannot contain: \ / * ? : [ ]
        return strlen($name) >= 1 && strlen($name) <= 31 && 
               preg_match('/^[^\\\\\\/*?:\\[\\]]+$/', $name) === 1;
    }
}
