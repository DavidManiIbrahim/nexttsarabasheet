<?php
/**
 * Cell Controller
 * 
 * Handles all cell-related operations within sheets.
 */

class CellController {
    /**
     * Get a cell's value
     * @param string $workbookId
     * @param string $sheetId
     * @param string $cellAddress
     * @param array $user
     */
    public static function get(string $workbookId, string $sheetId, string $cellAddress, array $user): void {
        $db = getDB();
        
        $stmt = $db->prepare("SELECT data FROM workbooks WHERE id = ? AND user_id = ?");
        $stmt->execute([$workbookId, $user['id']]);
        $workbook = $stmt->fetch();
        
        if (!$workbook) {
            throw new NotFoundException('Workbook not found');
        }
        
        $data = json_decode($workbook['data'], true);
        $sheets = $data['sheets'] ?? [];
        
        $sheet = null;
        foreach ($sheets as $s) {
            if ($s['id'] === $sheetId) {
                $sheet = $s;
                break;
            }
        }
        
        if (!$sheet) {
            throw new NotFoundException('Sheet not found');
        }
        
        $cells = $sheet['cells'] ?? [];
        $cell = $cells[$cellAddress] ?? null;
        
        Response::success([
            'address' => $cellAddress,
            'cell' => $cell
        ]);
    }
    
    /**
     * Update a cell's value
     * @param string $workbookId
     * @param string $sheetId
     * @param string $cellAddress
     * @param array $user
     */
    public static function update(string $workbookId, string $sheetId, string $cellAddress, array $user): void {
        $data = Validator::getJsonBody();
        
        if (!isset($data['value'])) {
            throw new ValidationException('Value is required');
        }
        
        $db = getDB();
        
        $stmt = $db->prepare("SELECT data FROM workbooks WHERE id = ? AND user_id = ?");
        $stmt->execute([$workbookId, $user['id']]);
        $workbook = $stmt->fetch();
        
        if (!$workbook) {
            throw new NotFoundException('Workbook not found');
        }
        
        $wbData = json_decode($workbook['data'], true);
        $sheets = $wbData['sheets'] ?? [];
        
        $sheetIndex = null;
        foreach ($sheets as $index => $s) {
            if ($s['id'] === $sheetId) {
                $sheetIndex = $index;
                break;
            }
        }
        
        if ($sheetIndex === null) {
            throw new NotFoundException('Sheet not found');
        }
        
        // Check if sheet is locked
        if (!empty($sheets[$sheetIndex]['is_locked'])) {
            throw new ForbiddenException('Sheet is locked');
        }
        
        // Admin-only check for formula columns
        if (!AuthMiddleware::isAdmin($user)) {
            $columns = $sheets[$sheetIndex]['columns'] ?? [];
            $colIndex = self::getColumnIndex($cellAddress);
            
            if ($colIndex !== null && isset($columns[$colIndex])) {
                if ($columns[$colIndex]['type'] === 'formula') {
                    throw new ForbiddenException('Only admins can edit formula columns');
                }
            }
        }
        
        // Update the cell
        $cells = $sheets[$sheetIndex]['cells'] ?? [];
        $value = $data['value'];
        
        if ($value === '' || $value === null) {
            unset($cells[$cellAddress]);
        } else {
            $cells[$cellAddress] = [
                'v' => $value,
                'f' => $data['format'] ?? null
            ];
        }
        
        $sheets[$sheetIndex]['cells'] = $cells;
        $wbData['sheets'] = $sheets;
        
        $stmt = $db->prepare("UPDATE workbooks SET data = ? WHERE id = ?");
        $stmt->execute([json_encode($wbData), $workbookId]);
        
        // Log the change
        self::logAudit($workbookId, $user, 'cell.update', 
            "Updated cell {$cellAddress} to \"{$value}\"");
        
        Response::success([
            'address' => $cellAddress,
            'cell' => $cells[$cellAddress] ?? null
        ]);
    }
    
    /**
     * Delete a cell's value
     * @param string $workbookId
     * @param string $sheetId
     * @param string $cellAddress
     * @param array $user
     */
    public static function delete(string $workbookId, string $sheetId, string $cellAddress, array $user): void {
        if (!AuthMiddleware::isAdmin($user)) {
            throw new ForbiddenException('Only admins can delete cells');
        }
        
        $db = getDB();
        
        $stmt = $db->prepare("SELECT data FROM workbooks WHERE id = ? AND user_id = ?");
        $stmt->execute([$workbookId, $user['id']]);
        $workbook = $stmt->fetch();
        
        if (!$workbook) {
            throw new NotFoundException('Workbook not found');
        }
        
        $wbData = json_decode($workbook['data'], true);
        $sheets = $wbData['sheets'] ?? [];
        
        $sheetIndex = null;
        foreach ($sheets as $index => $s) {
            if ($s['id'] === $sheetId) {
                $sheetIndex = $index;
                break;
            }
        }
        
        if ($sheetIndex === null) {
            throw new NotFoundException('Sheet not found');
        }
        
        if (!empty($sheets[$sheetIndex]['is_locked'])) {
            throw new ForbiddenException('Sheet is locked');
        }
        
        $cells = $sheets[$sheetIndex]['cells'] ?? [];
        unset($cells[$cellAddress]);
        $sheets[$sheetIndex]['cells'] = $cells;
        $wbData['sheets'] = $sheets;
        
        $stmt = $db->prepare("UPDATE workbooks SET data = ? WHERE id = ?");
        $stmt->execute([json_encode($wbData), $workbookId]);
        
        Response::success(['message' => 'Cell deleted']);
    }
    
    /**
     * Batch update multiple cells
     * @param string $workbookId
     * @param string $sheetId
     * @param array $user
     */
    public static function batchUpdate(string $workbookId, string $sheetId, array $user): void {
        if (!AuthMiddleware::isAdmin($user)) {
            throw new ForbiddenException('Only admins can batch update cells');
        }
        
        $data = Validator::getJsonBody();
        
        if (!isset($data['cells']) || !is_array($data['cells'])) {
            throw new ValidationException('Cells array is required');
        }
        
        $db = getDB();
        
        $stmt = $db->prepare("SELECT data FROM workbooks WHERE id = ? AND user_id = ?");
        $stmt->execute([$workbookId, $user['id']]);
        $workbook = $stmt->fetch();
        
        if (!$workbook) {
            throw new NotFoundException('Workbook not found');
        }
        
        $wbData = json_decode($workbook['data'], true);
        $sheets = $wbData['sheets'] ?? [];
        
        $sheetIndex = null;
        foreach ($sheets as $index => $s) {
            if ($s['id'] === $sheetId) {
                $sheetIndex = $index;
                break;
            }
        }
        
        if ($sheetIndex === null) {
            throw new NotFoundException('Sheet not found');
        }
        
        if (!empty($sheets[$sheetIndex]['is_locked'])) {
            throw new ForbiddenException('Sheet is locked');
        }
        
        $cells = $sheets[$sheetIndex]['cells'] ?? [];
        
        foreach ($data['cells'] as $address => $cellData) {
            if (!Validator::isValidCellAddress($address)) {
                continue;
            }
            
            $value = $cellData['value'] ?? $cellData['v'] ?? '';
            $format = $cellData['format'] ?? $cellData['f'] ?? null;
            
            if ($value === '' || $value === null) {
                unset($cells[$address]);
            } else {
                $cells[$address] = [
                    'v' => $value,
                    'f' => $format
                ];
            }
        }
        
        $sheets[$sheetIndex]['cells'] = $cells;
        $wbData['sheets'] = $sheets;
        
        $stmt = $db->prepare("UPDATE workbooks SET data = ? WHERE id = ?");
        $stmt->execute([json_encode($wbData), $workbookId]);
        
        Response::success([
            'message' => 'Batch update completed',
            'updated' => count($data['cells'])
        ]);
    }
    
    /**
     * Get column index from cell address (e.g., "A1" -> 0, "B1" -> 1)
     */
    private static function getColumnIndex(string $address): ?int {
        if (!preg_match('/^([A-Z]+)/', $address, $matches)) {
            return null;
        }
        
        $colStr = $matches[1];
        $index = 0;
        for ($i = 0; $i < strlen($colStr); $i++) {
            $index = $index * 26 + (ord($colStr[$i]) - 64);
        }
        
        return $index - 1;
    }
    
    /**
     * Log an audit entry
     */
    private static function logAudit(string $workbookId, array $user, string $action, string $detail): void {
        $db = getDB();
        
        $stmt = $db->prepare("
            INSERT INTO audit_log (id, workbook_id, user_id, user_name, user_role, action, detail) 
            VALUES (?, ?, ?, ?, ?, ?, ?)
        ");
        $stmt->execute([
            UUID::generate(),
            $workbookId,
            $user['id'],
            $user['name'] ?? 'Unknown',
            $user['role'] ?? 'user',
            $action,
            $detail
        ]);
    }
}
