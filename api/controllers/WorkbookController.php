<?php
/**
 * Workbook Controller
 * 
 * Handles all workbook-related operations.
 */

class WorkbookController {
    /**
     * Get all workbooks for the current user
     * @param array $user
     */
    public static function getAll(array $user): void {
        $db = getDB();
        
        $stmt = $db->prepare("
            SELECT id, name, created_at, updated_at 
            FROM workbooks 
            WHERE user_id = ? 
            ORDER BY updated_at DESC
        ");
        $stmt->execute([$user['id']]);
        $workbooks = $stmt->fetchAll();
        
        Response::success($workbooks);
    }
    
    /**
     * Get a single workbook
     * @param string $id
     * @param array $user
     */
    public static function get(string $id, array $user): void {
        $db = getDB();
        
        $stmt = $db->prepare("
            SELECT id, name, data, created_at, updated_at 
            FROM workbooks 
            WHERE id = ? AND user_id = ?
        ");
        $stmt->execute([$id, $user['id']]);
        $workbook = $stmt->fetch();
        
        if (!$workbook) {
            throw new NotFoundException('Workbook not found');
        }
        
        // Decode JSON data
        $workbook['data'] = json_decode($workbook['data'], true);
        
        Response::success($workbook);
    }
    
    /**
     * Create a new workbook
     * @param array $user
     */
    public static function create(array $user): void {
        $data = Validator::getJsonBody();
        Validator::required($data, ['name']);
        
        $db = getDB();
        $id = UUID::generate();
        $name = Validator::sanitize($data['name']);
        $workbookData = $data['data'] ?? [];
        
        $stmt = $db->prepare("
            INSERT INTO workbooks (id, user_id, name, data) 
            VALUES (?, ?, ?, ?)
        ");
        $stmt->execute([$id, $user['id'], $name, json_encode($workbookData)]);
        
        Response::success([
            'id' => $id,
            'name' => $name,
            'created_at' => date('Y-m-d H:i:s')
        ], 201);
    }
    
    /**
     * Update a workbook
     * @param string $id
     * @param array $user
     */
    public static function update(string $id, array $user): void {
        $data = Validator::getJsonBody();
        
        $db = getDB();
        
        // Check if workbook exists and user has access
        $stmt = $db->prepare("SELECT id FROM workbooks WHERE id = ? AND user_id = ?");
        $stmt->execute([$id, $user['id']]);
        
        if (!$stmt->fetch()) {
            throw new NotFoundException('Workbook not found');
        }
        
        // Build update query dynamically
        $updates = [];
        $params = [];
        
        if (isset($data['name'])) {
            $updates[] = 'name = ?';
            $params[] = Validator::sanitize($data['name']);
        }
        
        if (isset($data['data'])) {
            $updates[] = 'data = ?';
            $params[] = json_encode($data['data']);
        }
        
        if (empty($updates)) {
            Response::success(['message' => 'No changes to update']);
            return;
        }
        
        $params[] = $id;
        $params[] = $user['id'];
        
        $stmt = $db->prepare("
            UPDATE workbooks 
            SET " . implode(', ', $updates) . " 
            WHERE id = ? AND user_id = ?
        ");
        $stmt->execute($params);
        
        Response::success(['message' => 'Workbook updated successfully']);
    }
    
    /**
     * Delete a workbook
     * @param string $id
     * @param array $user
     */
    public static function delete(string $id, array $user): void {
        if (!AuthMiddleware::isAdmin($user)) {
            throw new ForbiddenException('Only admins can delete workbooks');
        }
        
        $db = getDB();
        
        $stmt = $db->prepare("DELETE FROM workbooks WHERE id = ? AND user_id = ?");
        $stmt->execute([$id, $user['id']]);
        
        if ($stmt->rowCount() === 0) {
            throw new NotFoundException('Workbook not found');
        }
        
        Response::success(['message' => 'Workbook deleted successfully']);
    }
    
    /**
     * Get audit log for a workbook
     * @param string $workbookId
     * @param array $user
     */
    public static function getAuditLog(string $workbookId, array $user): void {
        $db = getDB();
        
        // Check access
        $stmt = $db->prepare("SELECT id FROM workbooks WHERE id = ? AND user_id = ?");
        $stmt->execute([$workbookId, $user['id']]);
        
        if (!$stmt->fetch()) {
            throw new NotFoundException('Workbook not found');
        }
        
        $stmt = $db->prepare("
            SELECT id, user_id, user_name, user_role, action, detail, created_at 
            FROM audit_log 
            WHERE workbook_id = ? 
            ORDER BY created_at DESC 
            LIMIT 100
        ");
        $stmt->execute([$workbookId]);
        $entries = $stmt->fetchAll();
        
        Response::success($entries);
    }
}
