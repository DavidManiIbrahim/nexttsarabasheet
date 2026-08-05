<?php
/**
 * Saraba Sheet API - Main Router
 * 
 * This is the main entry point for all API requests.
 * It handles routing, authentication, and error handling.
 */

// Enable error reporting in development
if (getenv('APP_DEBUG') === 'true') {
    error_reporting(E_ALL);
    ini_set('display_errors', 1);
} else {
    error_reporting(0);
    ini_set('display_errors', 0);
}

// Load configuration
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/middleware/CorsMiddleware.php';
require_once __DIR__ . '/middleware/AuthMiddleware.php';
require_once __DIR__ . '/middleware/RateLimitMiddleware.php';
require_once __DIR__ . '/controllers/WorkbookController.php';
require_once __DIR__ . '/controllers/SheetController.php';
require_once __DIR__ . '/controllers/CellController.php';
require_once __DIR__ . '/controllers/UserController.php';
require_once __DIR__ . '/helpers/Response.php';
require_once __DIR__ . '/helpers/Validator.php';
require_once __DIR__ . '/helpers/UUID.php';

// Set response headers
header('Content-Type: application/json; charset=utf-8');

// Apply CORS middleware
CorsMiddleware::handle();

// Handle preflight requests
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

// Parse the request
$method = $_SERVER['REQUEST_METHOD'];
$uri = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$uri = rtrim($uri, '/');

// Remove /api prefix if present
if (strpos($uri, '/api') === 0) {
    $uri = substr($uri, 4);
}

// Route the request
try {
    // Public routes (no auth required)
    if ($uri === '/auth/login' && $method === 'POST') {
        UserController::login();
        exit;
    }
    
    if ($uri === '/auth/register' && $method === 'POST') {
        UserController::register();
        exit;
    }
    
    if ($uri === '/health' && $method === 'GET') {
        Response::success(['status' => 'ok', 'version' => APP_VERSION]);
        exit;
    }
    
    // Apply rate limiting to all other routes
    RateLimitMiddleware::handle();
    
    // Apply authentication to protected routes
    $user = AuthMiddleware::authenticate();
    
    // Workbook routes
    if ($uri === '/workbook' || $uri === '/workbooks') {
        switch ($method) {
            case 'GET':
                WorkbookController::getAll($user);
                break;
            case 'POST':
                WorkbookController::create($user);
                break;
            default:
                Response::methodNotAllowed();
        }
        exit;
    }
    
    // Single workbook routes
    if (preg_match('#^/workbooks?/([a-f0-9-]+)$#', $uri, $matches)) {
        $workbookId = $matches[1];
        
        switch ($method) {
            case 'GET':
                WorkbookController::get($workbookId, $user);
                break;
            case 'PUT':
                WorkbookController::update($workbookId, $user);
                break;
            case 'DELETE':
                WorkbookController::delete($workbookId, $user);
                break;
            default:
                Response::methodNotAllowed();
        }
        exit;
    }
    
    // Sheet routes within a workbook
    if (preg_match('#^/workbooks?/([a-f0-9-]+)/sheets$#', $uri, $matches)) {
        $workbookId = $matches[1];
        
        switch ($method) {
            case 'GET':
                SheetController::getAll($workbookId, $user);
                break;
            case 'POST':
                SheetController::create($workbookId, $user);
                break;
            default:
                Response::methodNotAllowed();
        }
        exit;
    }
    
    // Single sheet routes
    if (preg_match('#^/workbooks?/([a-f0-9-]+)/sheets?/([a-f0-9-]+)$#', $uri, $matches)) {
        $workbookId = $matches[1];
        $sheetId = $matches[2];
        
        switch ($method) {
            case 'GET':
                SheetController::get($workbookId, $sheetId, $user);
                break;
            case 'PUT':
                SheetController::update($workbookId, $sheetId, $user);
                break;
            case 'DELETE':
                SheetController::delete($workbookId, $sheetId, $user);
                break;
            default:
                Response::methodNotAllowed();
        }
        exit;
    }
    
    // Cell routes within a sheet
    if (preg_match('#^/workbooks?/([a-f0-9-]+)/sheets?/([a-f0-9-]+)/cells$#', $uri, $matches)) {
        $workbookId = $matches[1];
        $sheetId = $matches[2];
        
        if ($method === 'PUT') {
            CellController::batchUpdate($workbookId, $sheetId, $user);
        } else {
            Response::methodNotAllowed();
        }
        exit;
    }
    
    // Single cell routes
    if (preg_match('#^/workbooks?/([a-f0-9-]+)/sheets?/([a-f0-9-]+)/cells?/([A-Z]+\d+)$#', $uri, $matches)) {
        $workbookId = $matches[1];
        $sheetId = $matches[2];
        $cellAddress = $matches[3];
        
        switch ($method) {
            case 'GET':
                CellController::get($workbookId, $sheetId, $cellAddress, $user);
                break;
            case 'PUT':
                CellController::update($workbookId, $sheetId, $cellAddress, $user);
                break;
            case 'DELETE':
                CellController::delete($workbookId, $sheetId, $cellAddress, $user);
                break;
            default:
                Response::methodNotAllowed();
        }
        exit;
    }
    
    // Audit log routes
    if (preg_match('#^/workbooks?/([a-f0-9-]+)/audit$#', $uri, $matches)) {
        $workbookId = $matches[1];
        
        if ($method === 'GET') {
            WorkbookController::getAuditLog($workbookId, $user);
        } else {
            Response::methodNotAllowed();
        }
        exit;
    }
    
    // User profile routes
    if ($uri === '/me' && $method === 'GET') {
        UserController::getProfile($user);
        exit;
    }
    
    // 404 Not Found
    Response::notFound('Endpoint not found');
    
} catch (Exception $e) {
    error_log("API Error: " . $e->getMessage());
    
    if ($e instanceof ValidationException) {
        Response::badRequest($e->getMessage());
    } elseif ($e instanceof NotFoundException) {
        Response::notFound($e->getMessage());
    } elseif ($e instanceof UnauthorizedException) {
        Response::unauthorized($e->getMessage());
    } elseif ($e instanceof ForbiddenException) {
        Response::forbidden($e->getMessage());
    } else {
        Response::serverError('An unexpected error occurred');
    }
}
