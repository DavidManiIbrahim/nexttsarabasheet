<?php
/**
 * Sheet Controller
 * 
 * Handles all sheet-related operations within workbooks.
 */

class SheetController {
    /**
     * Get all sheets in a workbook
     * @param string $workbookId
     * @param array $user
     */
    public static function getAll(string $workbookId, array $user): void {
        $db = getDB();
        
        // Get workbook data
        $stmt = $db->prepare("SELECT data FROM workbooks WHERE id = ? AND user_id = ?");
        $stmt->execute([$workbookId, $user['id']]);
        $workbook = $stmt->fetch();
        
        if (!$workbook) {
            throw new NotFoundException('Workbook not found');
        }
        
        $data = json_decode($workbook['data'], true);
        $sheets = $data['sheets'] ?? [];
        
        // Return sheet metadata (without full cell data)
        $sheetList = array_map(function($sheet) {
            return [
                'id' => $sheet['id'],
                'name' => $sheet['name'],
                'templateId' => $sheet['templateId'] ?? null,
                'headerRows' => $sheet['headerRows'] ?? 1,
                'rowCount' => $sheet['rowCount'] ?? 0,
                'columnCount' => count($sheet['columns'] ?? []),
                'is_locked' => $sheet['is_locked'] ?? false
            ];
        }, $sheets);
        
        Response::success($sheetList);
    }
    
    /**
     * Get a single sheet with full data
     * @param string $workbookId
     * @param string $sheetId
     * @param array $user
     */
    public static function get(string $workbookId, string $sheetId, array $user): void {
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
        
        Response::success($sheet);
    }
    
    /**
     * Create a new sheet in a workbook
     * @param string $workbookId
     * @param array $user
     */
    public static function create(string $workbookId, array $user): void {
        if (!AuthMiddleware::isAdmin($user)) {
            throw new ForbiddenException('Only admins can create sheets');
        }
        
        $data = Validator::getJsonBody();
        Validator::required($data, ['name']);
        
        $db = getDB();
        
        $stmt = $db->prepare("SELECT data FROM workbooks WHERE id = ? AND user_id = ?");
        $stmt->execute([$workbookId, $user['id']]);
        $workbook = $stmt->fetch();
        
        if (!$workbook) {
            throw new NotFoundException('Workbook not found');
        }
        
        $wbData = json_decode($workbook['data'], true);
        $sheets = $wbData['sheets'] ?? [];
        
        // Create new sheet
        $newSheet = [
            'id' => UUID::generate(),
            'name' => Validator::sanitize($data['name']),
            'templateId' => $data['templateId'] ?? 'blank',
            'headerRows' => $data['headerRows'] ?? 1,
            'rowCount' => $data['rowCount'] ?? 50,
            'columns' => $data['columns'] ?? [],
            'cells' => $data['cells'] ?? [],
            'merges' => $data['merges'] ?? [],
            'is_locked' => false
        ];
        
        $sheets[] = $newSheet;
        $wbData['sheets'] = $sheets;
        
        $stmt = $db->prepare("UPDATE workbooks SET data = ? WHERE id = ?");
        $stmt->execute([json_encode($wbData), $workbookId]);
        
        Response::success($newSheet, 201);
    }
    
    /**
     * Update a sheet
     * @param string $workbookId
     * @param string $sheetId
     * @param array $user
     */
    public static function update(string $workbookId, string $sheetId, array $user): void {
        if (!AuthMiddleware::isAdmin($user)) {
            throw new ForbiddenException('Only admins can update sheets');
        }
        
        $data = Validator::getJsonBody();
        
        $db = getDB();
        
        $stmt = $db->prepare("SELECT data FROM workbooks WHERE id = ? AND user_id = ?");
        $stmt->execute([$workbookId, $user['id']]);
        $workbook = $stmt->fetch();
        
        if (!$workbook) {
            throw new NotFoundException('Workbook not found');
        }
        
        $wbData = json_decode($workbook['data'], true);
        $sheets = $wbData['sheets'] ?? [];
        
        $found = false;
        foreach ($sheets as &$sheet) {
            if ($sheet['id'] === $sheetId) {
                // Update sheet properties
                foreach ($data as $key => $value) {
                    if ($key !== 'id') {
                        $sheet[$key] = $value;
                    }
                }
                $found = true;
                break;
            }
        }
        unset($sheet);
        
        if (!$found) {
            throw new NotFoundException('Sheet not found');
        }
        
        $stmt = $db->prepare("UPDATE workbooks SET data = ? WHERE id = ?");
        $stmt->execute([json_encode($wbData), $workbookId]);
        
        Response::success(['message' => 'Sheet updated successfully']);
    }
    
    /**
     * Delete a sheet
     * @param string $workbookId
     * @param string $sheetId
     * @param array $user
     */
    public static function delete(string $workbookId, string $sheetId, array $user): void {
        if (!AuthMiddleware::isAdmin($user)) {
            throw new ForbiddenException('Only admins can delete sheets');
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
        
        if (count($sheets) <= 1) {
            throw new ValidationException('Cannot delete the last sheet');
        }
        
        $wbData['sheets'] = array_values(array_filter($sheets, function($s) use ($sheetId) {
            return $s['id'] !== $sheetId;
        }));
        
        $stmt = $db->prepare("UPDATE workbooks SET data = ? WHERE id = ?");
        $stmt->execute([json_encode($wbData), $workbookId]);
        
        Response::success(['message' => 'Sheet deleted successfully']);
    }
}
