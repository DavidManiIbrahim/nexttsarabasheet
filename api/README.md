# Saraba Sheet API

REST API backend for the Saraba Sheet spreadsheet application.

## Requirements

- PHP 7.4 or higher
- MySQL 5.7 or higher
- Apache with mod_rewrite (or Nginx with appropriate config)

## Installation

1. Clone the repository
2. Navigate to the `api` directory
3. Run `composer install`
4. Configure database settings in `config.php`
5. The database tables will be created automatically on first run

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| DB_HOST | MySQL host | localhost |
| DB_NAME | Database name | spreadsheet_app |
| DB_USER | Database user | root |
| DB_PASS | Database password | (empty) |
| CORS_ORIGIN | Allowed CORS origin | * |
| APP_DEBUG | Enable debug mode | false |

## API Endpoints

### Authentication

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | /auth/login | Login user |
| POST | /auth/register | Register new user |

### Workbooks

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /workbook | Get all workbooks |
| POST | /workbook | Create new workbook |
| GET | /workbook/:id | Get workbook |
| PUT | /workbook/:id | Update workbook |
| DELETE | /workbook/:id | Delete workbook |

### Sheets

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /workbook/:id/sheets | Get all sheets |
| POST | /workbook/:id/sheets | Create new sheet |
| GET | /workbook/:id/sheet/:sheetId | Get sheet |
| PUT | /workbook/:id/sheet/:sheetId | Update sheet |
| DELETE | /workbook/:id/sheet/:sheetId | Delete sheet |

### Cells

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /workbook/:id/sheet/:sheetId/cell/:address | Get cell |
| PUT | /workbook/:id/sheet/:sheetId/cell/:address | Update cell |
| DELETE | /workbook/:id/sheet/:sheetId/cell/:address | Delete cell |
| PUT | /workbook/:id/sheet/:sheetId/cells | Batch update cells |

### Audit

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /workbook/:id/audit | Get audit log |

## Authentication

All protected endpoints require a Bearer token in the Authorization header:

```
Authorization: Bearer <token>
```

## Example Requests

### Login

```bash
curl -X POST http://localhost/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email": "user@example.com", "password": "password123"}'
```

### Get Workbook

```bash
curl -X GET http://localhost/api/workbook/abc123 \
  -H "Authorization: Bearer <token>"
```

### Update Cell

```bash
curl -X PUT http://localhost/api/workbook/abc123/sheet/def456/cell/A1 \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"value": "Hello World"}'
```

## Error Codes

| Code | Description |
|------|-------------|
| 400 | Bad Request - Invalid input |
| 401 | Unauthorized - No token or invalid token |
| 403 | Forbidden - Insufficient permissions |
| 404 | Not Found - Resource doesn't exist |
| 405 | Method Not Allowed |
| 429 | Too Many Requests - Rate limit exceeded |
| 500 | Internal Server Error |

## Security Notes

- Passwords are hashed using bcrypt
- Rate limiting is applied to prevent abuse
- Admin-only operations are protected
- Sheet locking prevents unauthorized modifications
