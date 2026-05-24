CREATE TABLE
  user_accounts (
    account_id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL, -- Never store plain text!
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

CREATE TABLE
  file_items (
    file_id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL,
    file_name TEXT NOT NULL,
    display_name TEXT NOT NULL, -- The name the user sees (e.g., "Invoice.pdf")
    is_deleted INTEGER DEFAULT 0, -- Soft delete flag
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (owner_id) REFERENCES user_accounts (account_id)
  );

CREATE TABLE
  file_permissions (
    permission_id INTEGER PRIMARY KEY AUTOINCREMENT,
    file_id INTEGER NOT NULL,
    account_id INTEGER NOT NULL,
    can_read INTEGER DEFAULT 0,
    can_write INTEGER DEFAULT 0,
    can_delete INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (file_id) REFERENCES file_items (file_id),
    FOREIGN KEY (account_id) REFERENCES user_accounts (account_id)
  );