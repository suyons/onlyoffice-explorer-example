# Web Office Demo

A proof-of-concept project for a web-based office editor solution, built as an alternative to legacy desktop office suites.
This repository integrates with [OnlyOffice Document Server](https://www.onlyoffice.com/office-suite.aspx) to provide browser-based document editing, and includes example code and setup guides.

---

## Tech Stack

| Category         | Library                               |
| ---------------- | ------------------------------------- |
| Runtime          | Node.js + TypeScript                  |
| Web Framework    | Express 5                             |
| Database         | SQLite (`better-sqlite3`) + Knex ORM  |
| Authentication   | JWT (`jsonwebtoken`) + bcrypt         |
| File Upload      | Multer (memory storage, max 100 MB)   |
| Logging          | Winston                               |
| Process Manager  | PM2 (`ecosystem.config.js`)           |

---

## Project Structure

```
weboffice-demo/
├── src/
│   ├── app.ts                  # Server entry point
│   ├── config/
│   │   ├── database.ts         # Knex + SQLite connection
│   │   ├── env.ts              # Environment variable loader
│   │   └── logger.ts           # Winston logger
│   ├── routes/
│   │   ├── user.route.ts       # Register / Login
│   │   ├── file.route.ts       # File CRUD + permission management
│   │   └── office.route.ts     # OnlyOffice editor integration
│   ├── controllers/            # Request / response handlers
│   ├── services/               # Business logic
│   └── middlewares/
│       └── auth.middleware.ts  # JWT auth middleware
├── public/
│   └── explorer/               # File explorer UI (index.html)
├── data/
│   ├── ddl.sql                 # DB schema
│   └── wof.sqlite              # SQLite DB file
├── storage/                    # Uploaded file storage (created at runtime)
│   └── <account_id>/
│       └── <filename>
│           └── <filename>-history/   # Version history
├── .env.example                # Environment variable template
├── ecosystem.config.js         # PM2 configuration
└── tsconfig.json
```

---

## Environment Setup

The app loads environment variables from a file named `.env.<NODE_ENV>` at startup (e.g. `.env.local`, `.env.dev`, `.env.test`, `.env.prod`).

### Quick Start

Copy the provided template and fill in the values for the target environment:

```bash
# Local development
cp .env.example .env.local

# Other environments
cp .env.example .env.dev
cp .env.example .env.test
cp .env.example .env.prod
```

### Variables

```dotenv
HTTP_PORT=8000
JWT_SECRET=<any random secret>
ONLYOFFICE_SERVER=http://<OnlyOffice server address>
ONLYOFFICE_JWT_SECRET=<OnlyOffice JWT secret>
SQLITE_PATH=data/wof.sqlite
```

| Variable                | Description                                                                |
| ----------------------- | -------------------------------------------------------------------------- |
| `HTTP_PORT`             | HTTP server port                                                           |
| `JWT_SECRET`            | Signing key for user-auth JWTs                                             |
| `ONLYOFFICE_SERVER`     | OnlyOffice Document Server base URL                                        |
| `ONLYOFFICE_JWT_SECRET` | Signing key for OnlyOffice integration JWTs (leave empty to disable JWT)  |
| `SQLITE_PATH`           | Path to the SQLite database file                                           |

> Each environment file is loaded automatically based on `NODE_ENV`. The dev script sets `NODE_ENV=local`; PM2 sets it via `env_dev`, `env_test`, or `env_prod` in `ecosystem.config.js`.

---

## Database Schema

The schema lives in `data/ddl.sql`. Apply it once before first run if the SQLite file does not yet exist:

```bash
sqlite3 data/wof.sqlite < data/ddl.sql
```

```sql
-- User accounts
CREATE TABLE user_accounts (
  account_id    INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- File metadata
CREATE TABLE file_items (
  file_id      INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id     INTEGER NOT NULL,
  file_name    TEXT NOT NULL,
  display_name TEXT NOT NULL,
  is_deleted   INTEGER DEFAULT 0,
  created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (owner_id) REFERENCES user_accounts (account_id)
);

-- File access permissions
CREATE TABLE file_permissions (
  permission_id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_id       INTEGER NOT NULL,
  account_id    INTEGER NOT NULL,
  can_read      INTEGER DEFAULT 0,
  can_write     INTEGER DEFAULT 0,
  can_delete    INTEGER DEFAULT 0,
  created_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (file_id)    REFERENCES file_items (file_id),
  FOREIGN KEY (account_id) REFERENCES user_accounts (account_id)
);
```

---

## OnlyOffice Docs API

This project uses the [OnlyOffice Docs API](https://api.onlyoffice.com/docs/docs-api/get-started/basic-concepts/) to embed and control the editor inside the browser.

> **Self-hosted OnlyOffice Docs is required.**
> You must have OnlyOffice Docs (Document Server) installed and running on your own server before this application will work.
> The `ONLYOFFICE_SERVER` environment variable must point to that server's base URL.
>
> See the official installation guide: https://helpcenter.onlyoffice.com/installation/docs-community-install-ubuntu.aspx

---

## Installation & Running

### Prerequisites

- Node.js 18+
- pnpm 10+
- A self-hosted OnlyOffice Docs (Document Server) instance — see [OnlyOffice Docs API: Basic Concepts](https://api.onlyoffice.com/docs/docs-api/get-started/basic-concepts/)

### Install Dependencies

```bash
pnpm install
```

### Local Development (hot reload)

```bash
cp .env.example .env.local   # configure your local env first
pnpm run dev
# NODE_ENV=local — runs via nodemon + ts-node with hot reload
```

### Production Build & PM2

```bash
cp .env.example .env.prod    # configure production env first
pnpm run build               # compile TypeScript → dist/
pm2 start ecosystem.config.js --env prod
```

---

## API Reference

### Authentication (`/api/user`)

| Method | Path                 | Description                                             |
| ------ | -------------------- | ------------------------------------------------------- |
| POST   | `/api/user/register` | Register a new account `{ username, password }`         |
| POST   | `/api/user/login`    | Log in and receive a JWT `{ username, password }`       |

> Include the returned JWT in all subsequent requests as `Authorization: Bearer <token>`.

---

### File Management (`/api/file`) — auth required

| Method | Path                                         | Description                                                              |
| ------ | -------------------------------------------- | ------------------------------------------------------------------------ |
| GET    | `/api/file/list`                             | List all files accessible to the current user                            |
| POST   | `/api/file/create`                           | Create an empty file `{ filename }`                                      |
| POST   | `/api/file/upload`                           | Upload a file (multipart, field: `file`)                                 |
| GET    | `/api/file/editor-url/:storage_id/:filename` | Get editor URL (edit or view mode chosen automatically based on permissions) |
| GET    | `/api/file/:file_id/permissions`             | List permissions for a file (owner only)                                 |
| PUT    | `/api/file/:file_id/permissions`             | Set permissions `{ username, can_read, can_write, can_delete }`          |
| DELETE | `/api/file/:file_id`                         | Delete a file (owner only)                                               |
| GET    | `/api/file/:storage_id/:filename`            | Serve raw file binary (used by OnlyOffice server, JWT-verified)          |

---

### OnlyOffice Editor (`/api/office`)

| Method | Path                                                 | Description                                  |
| ------ | ---------------------------------------------------- | -------------------------------------------- |
| GET    | `/api/office/`                                       | Return editor page URL as JSON               |
| GET    | `/api/office/editor`                                 | Render the OnlyOffice editor HTML page       |
| POST   | `/api/office/callback/:storage_id/:menu_id/:file_id` | Handle OnlyOffice save callback              |

**Editor query parameters** (`/api/office/editor?...`):

| Parameter       | Description                              |
| --------------- | ---------------------------------------- |
| `storage_id`    | `account_id` of the file owner           |
| `file_id`       | Filename including extension             |
| `action_type`   | `editor` or `viewer`                     |
| `user_id`       | Current user ID                          |
| `language_code` | UI language (e.g. `en-US`, `ko-KR`)      |
| `menu_id`       | Callback URL identifier                  |
| `factory_code`  | Entry point identifier                   |

---

### File Explorer UI

Access the web-based file explorer at `http://<host>/explorer/`.

Supports: file listing, new file creation, upload, and opening the editor.

---

## Supported File Formats

| Type                 | Extensions                                                        |
| -------------------- | ----------------------------------------------------------------- |
| Word (documents)     | `.docx` `.doc` `.odt` `.rtf` `.txt` `.html` `.md` and more       |
| Cell (spreadsheets)  | `.xlsx` `.xls` `.csv` `.ods` and more                             |
| Slide (presentations)| `.pptx` `.ppt` `.odp` and more                                    |
| PDF                  | `.pdf` `.djvu` `.xps`                                             |
| Diagram              | `.vsdx` `.vsdm` and more                                          |

---

## File Version History

Every time a document is saved in OnlyOffice, the previous version is automatically archived:

```
storage/<account_id>/<filename>-history/
└── 1/
    ├── prev<ext>       # previous version file
    ├── key.txt         # OnlyOffice document key
    ├── changes.json    # change history JSON
    └── diff.zip        # change diff (provided by OnlyOffice)
```
