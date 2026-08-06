# NextTsaraba Sheet

A powerful, multi-sheet spreadsheet application built with React, TypeScript, and Tailwind CSS. Features cross-sheet formulas, role-based access control, audit logging, analytics, and a PHP REST API backend.


## 📋 Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [Routes](#routes)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [API Backend](#api-backend)
- [Database Schema](#database-schema)
- [Keyboard Shortcuts](#keyboard-shortcuts)
- [Contributing](#contributing)

## ✨ Features

### Spreadsheet Core
- **Multi-sheet workbook** with tab navigation
- **Cross-sheet formulas** (e.g., `='A.CASH SUMMARY'!B4`)
- **Cell referencing** with `A1` notation
- **Formula evaluation** with automatic recalculation
- **Merge/unmerge cells** with value preservation
- **Cell formatting** (bold, italic, colors, alignment)
- **Borders** with customizable styles
- **Column resize** by dragging

### Data Management
- **Date filtering** - filter rows by day with navigation controls
- **Drag & drop** - move cells by dragging
- **Copy/Cut/Paste** with Ctrl+C/X/V
- **Undo/Redo** with Ctrl+Z/Y
- **Save** to localStorage with Ctrl+S

### Role-Based Access Control (RBAC)
- **Admin role** - full access to all features
- **Standard user role** - can add data but not modify existing values
- **Sheet locking** - lock sheets to prevent edits
- **Header protection** - coded headers are admin-only

### Analytics Dashboard
- **Activity charts** - daily, weekly, monthly, yearly views
- **Monthly logs** - expandable monthly activity breakdown
- **Top actions** - most frequent audit events
- **User statistics** - events per contributor
- **KPI cards** - total events, active users, sheets, cells

### Additional Features
- **Audit logging** - track all changes with timestamps
- **Color picker** - advanced color selection for text and cells
- **Keyboard navigation** - arrow keys, Tab, Enter for cell movement
- **Responsive design** - works on desktop and mobile
- **Progressive Web App** - installable with service worker

## 🛠️ Tech Stack

### Frontend
| Technology | Purpose |
|------------|---------|
| React 19 | UI framework |
| TypeScript | Type safety |
| Tailwind CSS 4 | Styling |
| TanStack Router | File-based routing |
| TanStack Query | Data fetching |
| Radix UI | Accessible components |
| Recharts | Charts & graphs |
| Lucide React | Icons |
| Zod | Schema validation |

### Backend (PHP REST API)
| Technology | Purpose |
|------------|---------|
| PHP 7.4+ | Server-side logic |
| MySQL 5.7+ | Database |
| PDO | Database connection |
| Composer | Dependency management |

### Development Tools
| Tool | Purpose |
|------|---------|
| Vite 8 | Build tool |
| ESLint | Code linting |
| Prettier | Code formatting |
| TypeScript 5.8 | Type checking |

## 🛤️ Routes

| Route | Description | Auth Required |
|-------|-------------|---------------|
| `/` | Main spreadsheet view | Yes |
| `/analytics` | Analytics dashboard | Yes |

### Route Details

#### `/` - Spreadsheet
The main application view with:
- Sheet tabs for navigation
- Full spreadsheet grid with editing capabilities
- Toolbar with formatting options
- Admin panels (audit log, users)

#### `/analytics` - Analytics Dashboard
Comprehensive analytics with:
- Overview tab with charts and KPIs
- Monthly logs tab with expandable activity breakdown
- Period selector (daily/weekly/monthly/yearly)

## 📁 Project Structure

```
├── api/                          # PHP REST API backend
│   ├── controllers/              # API controllers
│   │   ├── CellController.php    # Cell CRUD operations
│   │   ├── SheetController.php   # Sheet management
│   │   ├── UserController.php    # Authentication
│   │   └── WorkbookController.php # Workbook operations
│   ├── helpers/                  # Utility classes
│   │   ├── Response.php          # HTTP response helper
│   │   ├── UUID.php              # UUID generator
│   │   └── Validator.php         # Input validation
│   ├── middleware/               # Request middleware
│   │   ├── AuthMiddleware.php    # Token authentication
│   │   ├── CorsMiddleware.php    # CORS handling
│   │   └── RateLimitMiddleware.php # Rate limiting
│   ├── config.php                # Database configuration
│   ├── index.php                 # API router
│   ├── schema.sql                # Database schema
│   ├── composer.json             # PHP dependencies
│   └── README.md                 # API documentation
│
├── src/                          # React frontend
│   ├── components/
│   │   ├── admin/                # Admin panels
│   │   │   ├── AuditPanel.tsx    # Audit log viewer
│   │   │   └── UsersPanel.tsx    # User management
│   │   ├── analytics/            # Analytics dashboard
│   │   │   └── AnalyticsPage.tsx # Analytics main view
│   │   ├── auth/                 # Authentication
│   │   │   └── LoginScreen.tsx   # Login form
│   │   ├── spreadsheet/          # Core spreadsheet
│   │   │   ├── Grid.tsx          # Spreadsheet grid
│   │   │   ├── SheetTabs.tsx     # Sheet tab navigation
│   │   │   ├── Spreadsheet.tsx   # Main spreadsheet wrapper
│   │   │   └── Toolbar.tsx       # Formatting toolbar
│   │   └── ui/                   # Reusable UI components
│   │       ├── button.tsx        # Button component
│   │       ├── card.tsx          # Card component
│   │       ├── color-picker.tsx  # Color picker
│   │       ├── dialog.tsx        # Dialog/modal
│   │       ├── input.tsx         # Input field
│   │       ├── select.tsx        # Dropdown select
│   │       ├── table.tsx         # Table component
│   │       ├── tabs.tsx          # Tab component
│   │       └── ...               # 40+ UI components
│   │
│   ├── hooks/                    # Custom React hooks
│   │   └── use-mobile.tsx        # Mobile detection
│   │
│   ├── lib/                      # Utilities & stores
│   │   ├── analytics.ts          # Analytics calculations
│   │   ├── auth/                 # Authentication
│   │   │   └── auth-store.tsx    # Auth state management
│   │   ├── error-capture.ts      # Error handling
│   │   ├── spreadsheet/          # Spreadsheet engine
│   │   │   ├── engine.ts         # Formula parser & evaluator
│   │   │   ├── reference-sheets.ts # Pre-built sheets
│   │   │   ├── templates.ts      # Sheet templates
│   │   │   ├── types.ts          # TypeScript types
│   │   │   └── workbook-store.tsx # Workbook state management
│   │   └── utils.ts              # Utility functions
│   │
│   ├── routes/                   # File-based routing
│   │   ├── __root.tsx            # Root layout
│   │   ├── index.tsx             # Home page (spreadsheet)
│   │   ├── analytics.tsx         # Analytics page
│   │   └── routeTree.gen.ts      # Auto-generated route tree
│   │
│   ├── router.tsx                # Router configuration
│   ├── server.ts                 # Server entry
│   ├── start.ts                  # App entry
│   └── styles.css                # Global styles
│
├── public/                       # Static assets
│   ├── manifest.webmanifest      # PWA manifest
│   ├── robots.txt                # Robots file
│   └── sw.js                     # Service worker
│
├── components.json               # shadcn/ui config
├── eslint.config.js              # ESLint config
├── package.json                  # Node dependencies
├── tsconfig.json                 # TypeScript config
└── vite.config.ts                # Vite config
```

## 🚀 Getting Started

### Prerequisites

- Node.js 18+ (recommended: install with [nvm](https://github.com/nvm-sh/nvm))
- npm, yarn, or pnpm
- PHP 7.4+ (for API backend)
- MySQL 5.7+ (for API backend)

### Frontend Setup

```bash
# Clone the repository
git clone https://github.com/Mhanee001/nexttsarabasheet.git
cd nexttsarabasheet

# Install dependencies
npm install

# Start development server
npm run dev
```

The app will be available at `http://localhost:3000`

### Backend Setup

The app is backed by the PHP API at `http://localhost/web/next-tsaraba-sheets-backend`.
The frontend points to `<backend>/api` while running in dev mode, so start
XAMPP (Apache + MySQL) before using sign-up/sign-in. If the API is unreachable,
sign-up falls back to creating a local account and sign-in uses the local
fallback.

Backend requirements: PHP 7.4+, MySQL 5.7+, Apache with mod_rewrite. The
database tables (including the `sessions` table used for tokens) are created
automatically on first request via `config.php`.

```bash
# Backend location (XAMPP)
C:\xampp\htdocs\web\next-tsaraba-sheets-backend

# Optional: run without Apache
cd C:\xampp\htdocs\web\next-tsaraba-sheets-backend
php -S localhost:8081
```

### Account Setup

There are no seeded accounts. Register your account via `POST /api/auth/register`
(or the in-app sign-up page); the **first** registered user is granted the
`admin` role, and subsequent sign-ups get the standard `user` role.

## 🔌 API Backend

### API Endpoints

#### Authentication
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/auth/login` | Login user |
| POST | `/auth/register` | Register new user |

#### Workbooks
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/workbook` | List all workbooks |
| POST | `/workbook` | Create new workbook |
| GET | `/workbook/:id` | Get workbook |
| PUT | `/workbook/:id` | Update workbook |
| DELETE | `/workbook/:id` | Delete workbook |

#### Sheets
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/workbook/:id/sheets` | List sheets |
| POST | `/workbook/:id/sheets` | Create sheet |
| GET | `/workbook/:id/sheet/:sheetId` | Get sheet |
| PUT | `/workbook/:id/sheet/:sheetId` | Update sheet |
| DELETE | `/workbook/:id/sheet/:sheetId` | Delete sheet |

#### Cells
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/workbook/:id/sheet/:sheetId/cell/:address` | Get cell |
| PUT | `/workbook/:id/sheet/:sheetId/cell/:address` | Update cell |
| DELETE | `/workbook/:id/sheet/:sheetId/cell/:address` | Delete cell |
| PUT | `/workbook/:id/sheet/:sheetId/cells` | Batch update cells |

### Example Requests

```bash
# Register (the first registered user becomes admin)
curl -X POST http://localhost/web/next-tsaraba-sheets-backend/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name": "Your Name", "email": "you@example.com", "password": "yourpassword"}'

# Login
curl -X POST http://localhost/web/next-tsaraba-sheets-backend/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email": "you@example.com", "password": "yourpassword"}'

# Get workbook
curl -X GET http://localhost/web/next-tsaraba-sheets-backend/api/workbook/abc123 \
  -H "Authorization: Bearer <token>"
```

## 🗄️ Database Schema

### Tables

#### `users`
| Column | Type | Description |
|--------|------|-------------|
| id | VARCHAR(36) | Primary key |
| email | VARCHAR(255) | Unique email |
| name | VARCHAR(255) | Display name |
| password_hash | VARCHAR(255) | Bcrypt hash |
| role | ENUM | 'admin' or 'user' |
| created_at | TIMESTAMP | Creation time |
| updated_at | TIMESTAMP | Last update |

#### `workbooks`
| Column | Type | Description |
|--------|------|-------------|
| id | VARCHAR(36) | Primary key |
| user_id | VARCHAR(36) | Owner foreign key |
| name | VARCHAR(255) | Workbook name |
| data | JSON | Workbook data |
| created_at | TIMESTAMP | Creation time |
| updated_at | TIMESTAMP | Last update |

#### `audit_log`
| Column | Type | Description |
|--------|------|-------------|
| id | VARCHAR(36) | Primary key |
| workbook_id | VARCHAR(36) | Workbook foreign key |
| user_id | VARCHAR(36) | User foreign key |
| user_name | VARCHAR(255) | User display name |
| user_role | ENUM | 'admin' or 'user' |
| action | VARCHAR(100) | Action type |
| detail | TEXT | Action details |
| created_at | TIMESTAMP | Action time |

#### `sessions`
| Column | Type | Description |
|--------|------|-------------|
| id | VARCHAR(36) | Primary key |
| user_id | VARCHAR(36) | User foreign key |
| token | VARCHAR(255) | Session token |
| expires_at | TIMESTAMP | Expiration time |
| created_at | TIMESTAMP | Creation time |

## ⌨️ Keyboard Shortcuts

### Navigation
| Shortcut | Action |
|----------|--------|
| Arrow Keys | Move between cells |
| Tab | Move right |
| Shift+Tab | Move left |
| Enter | Start editing / move down |
| Escape | Cancel selection |

### Editing
| Shortcut | Action |
|----------|--------|
| Ctrl+C | Copy |
| Ctrl+X | Cut |
| Ctrl+V | Paste |
| Ctrl+Z | Undo |
| Ctrl+Y | Redo |
| Ctrl+S | Save |
| Delete / Backspace | Clear cells |

### Formatting (Admin)
| Shortcut | Action |
|----------|--------|
| Ctrl+E | Center align |
| Ctrl+L | Left align |
| Ctrl+R | Right align |
| Ctrl+M | Merge cells |

## 🎨 UI Components

Built with [shadcn/ui](https://ui.shadcn.com/) - a collection of re-usable components built with Radix UI and Tailwind CSS.

### Available Components
- Accordion, Alert, Alert Dialog
- Avatar, Badge, Breadcrumb
- Button, Calendar, Card
- Carousel, Chart, Checkbox
- Collapsible, Command, Context Menu
- Dialog, Drawer, Dropdown Menu
- Form, Hover Card, Input
- Input OTP, Label, Menubar
- Navigation Menu, Pagination, Popover
- Progress, Radio Group, Resizable
- Scroll Area, Select, Separator
- Sheet, Sidebar, Skeleton
- Slider, Sonner, Switch
- Table, Tabs, Textarea
- Toggle, Toggle Group, Tooltip

## 📊 Analytics Features

### Overview Tab
- **KPI Cards**: Total events, events today, active users, most active user, sheets, cells
- **Activity Chart**: Area chart showing admin vs user activity over time
- **Top Actions**: Bar chart of most frequent audit actions
- **User Activity**: Pie chart of events per contributor
- **Recent Activity**: List of latest audit events

### Monthly Logs Tab
- **Expandable cards** for each month
- **Monthly statistics**: total events, admin/user breakdown
- **Top user & action** per month
- **Detailed event table** with timestamp, user, role, action, detail

## 🔒 Security Features

- **Password hashing** with bcrypt
- **Token-based authentication**
- **Role-based access control**
- **Rate limiting** on API endpoints
- **CORS configuration**
- **Input validation** on all endpoints

## 📱 PWA Support

- **Installable** on desktop and mobile
- **Offline support** with service worker
- **App manifest** for native-like experience

## 🛠️ Development

### Available Scripts

```bash
npm run dev        # Start development server
npm run build      # Build for production
npm run preview    # Preview production build
npm run lint       # Run ESLint
npm run format     # Format with Prettier
```

### Code Quality

- **ESLint** for code linting
- **Prettier** for code formatting
- **TypeScript** for type safety

## 📄 License

This project is close source and available under the [MIT License](LICENSE).

## 🙏 Acknowledgments

- Built with [Lovable](https://lovable.dev) - AI-powered development platform
- UI components from [shadcn/ui](https://ui.shadcn.com/)
- Icons from [Lucide](https://lucide.dev/)
- Charts from [Recharts](https://recharts.org/)

## 📞 Support

For support, email support@nexttsarabasheet.com or create an issue on GitHub.

---

**Made with ❤️ by abelov international ltd**
