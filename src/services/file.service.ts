import fs from "fs";
import path from "path";
import db from "@/config/database";
import { env } from "@/config/env";

export interface FileEntry {
  file_id: number;
  name: string;
  display_name: string;
  storage_id: string; // owner_id as string — physical folder name
  size: number;
  modifiedAt: string;
  ext: string;
  is_owner: boolean;
  can_write: boolean;
  can_delete: boolean;
}

export interface StorageDir {
  storage_id: string;
  owner_name: string;
  files: FileEntry[];
}

export interface PermissionEntry {
  account_id: number;
  username: string;
  can_read: number;
  can_write: number;
  can_delete: number;
}

const STORAGE_ROOT = path.join(process.cwd(), "storage");

/** Returns the file_id and whether the given account can write a specific file. */
export const getFileMeta = async (
  storageId: number,
  filename: string,
  accountId: number,
): Promise<{ file_id: number; can_write: boolean } | null> => {
  const rows = await db.raw<{ file_id: number; can_write: number }[]>(
    `SELECT fi.file_id,
       CASE WHEN fi.owner_id = ? THEN 1 ELSE COALESCE(fp.can_write, 0) END AS can_write
     FROM file_items fi
     LEFT JOIN file_permissions fp ON fp.file_id = fi.file_id AND fp.account_id = ?
     WHERE fi.owner_id = ? AND fi.file_name = ? AND fi.is_deleted = 0`,
    [accountId, accountId, storageId, filename],
  );
  if (!rows.length) return null;
  return { file_id: rows[0].file_id, can_write: rows[0].can_write === 1 };
};

export const listStorageFiles = async (accountId: number): Promise<StorageDir[]> => {
  type Row = {
    file_id: number;
    file_name: string;
    display_name: string;
    owner_id: number;
    owner_name: string;
    can_write: number;
    can_delete: number;
  };

  const rows = await db.raw<Row[]>(`
    SELECT
      fi.file_id, fi.file_name, fi.display_name, fi.owner_id,
      ua.username AS owner_name,
      CASE WHEN fi.owner_id = ? THEN 1 ELSE COALESCE(fp.can_write, 0) END AS can_write,
      CASE WHEN fi.owner_id = ? THEN 1 ELSE COALESCE(fp.can_delete, 0) END AS can_delete
    FROM file_items fi
    INNER JOIN user_accounts ua ON fi.owner_id = ua.account_id
    LEFT JOIN file_permissions fp ON fp.file_id = fi.file_id AND fp.account_id = ?
    WHERE fi.is_deleted = 0
      AND (fi.owner_id = ? OR fp.can_read = 1)
    ORDER BY fi.owner_id, fi.file_id
  `, [accountId, accountId, accountId, accountId]);

  const groups = new Map<number, StorageDir>();
  for (const row of rows) {
    if (!groups.has(row.owner_id)) {
      groups.set(row.owner_id, {
        storage_id: String(row.owner_id),
        owner_name: row.owner_name,
        files: [],
      });
    }
    const filePath = path.join(STORAGE_ROOT, String(row.owner_id), row.file_name);
    const stat = fs.existsSync(filePath) ? fs.statSync(filePath) : null;
    const ext = path.extname(row.file_name).toLowerCase();
    groups.get(row.owner_id)!.files.push({
      file_id: row.file_id,
      name: row.file_name,
      display_name: row.display_name,
      storage_id: String(row.owner_id),
      size: stat?.size ?? 0,
      modifiedAt: stat?.mtime.toISOString() ?? new Date().toISOString(),
      ext,
      is_owner: row.owner_id === accountId,
      can_write: row.can_write === 1,
      can_delete: row.can_delete === 1,
    });
  }
  return Array.from(groups.values());
};

const TEMPLATE_PATHS: Record<string, string> = {
  ".docx": "/web-apps/apps/documenteditor/main/app/template/new.docx",
  ".xlsx": "/web-apps/apps/spreadsheeteditor/main/app/template/new.xlsx",
  ".pptx": "/web-apps/apps/presentationeditor/main/app/template/new.pptx",
};

const fetchBlankTemplate = async (ext: string): Promise<Buffer | null> => {
  const tpl = TEMPLATE_PATHS[ext.toLowerCase()];
  if (!tpl) return null;
  try {
    const resp = await fetch(`${env.onlyofficeServer}${tpl}`);
    if (!resp.ok) return null;
    return Buffer.from(await resp.arrayBuffer());
  } catch {
    return null;
  }
};

export const createNewFile = async (accountId: number, filename: string): Promise<number> => {
  const dir = path.join(STORAGE_ROOT, String(accountId));
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const dest = path.join(dir, filename);
  if (fs.existsSync(dest)) throw new Error("File already exists.");

  const ext = path.extname(filename);
  const template = await fetchBlankTemplate(ext);
  fs.writeFileSync(dest, template ?? Buffer.alloc(0));

  await db.raw(
    "INSERT INTO file_items (owner_id, file_name, display_name) VALUES (?, ?, ?)",
    [accountId, filename, filename],
  );
  const idRow = await db.raw<{ file_id: number }[]>("SELECT last_insert_rowid() AS file_id");
  const fileId = idRow[0].file_id;

  // Owner gets full permissions
  await db.raw(
    "INSERT INTO file_permissions (file_id, account_id, can_read, can_write, can_delete) VALUES (?, ?, 1, 1, 1)",
    [fileId, accountId],
  );

  return fileId;
};

export const uploadFile = async (
  accountId: number,
  filename: string,
  data: Buffer,
): Promise<number> => {
  const dir = path.join(STORAGE_ROOT, String(accountId));
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const dest = path.join(dir, filename);
  if (fs.existsSync(dest)) throw new Error("File already exists.");

  fs.writeFileSync(dest, data);

  await db.raw(
    "INSERT INTO file_items (owner_id, file_name, display_name) VALUES (?, ?, ?)",
    [accountId, filename, filename],
  );
  const idRow = await db.raw<{ file_id: number }[]>("SELECT last_insert_rowid() AS file_id");
  const fileId = idRow[0].file_id;

  await db.raw(
    "INSERT INTO file_permissions (file_id, account_id, can_read, can_write, can_delete) VALUES (?, ?, 1, 1, 1)",
    [fileId, accountId],
  );

  return fileId;
};

export const deleteFile = async (fileId: number, accountId: number): Promise<void> => {
  type Row = { file_name: string; owner_id: number; can_delete: number };
  const rows = await db.raw<Row[]>(`
    SELECT fi.file_name, fi.owner_id,
      CASE WHEN fi.owner_id = ? THEN 1 ELSE COALESCE(fp.can_delete, 0) END AS can_delete
    FROM file_items fi
    LEFT JOIN file_permissions fp ON fp.file_id = fi.file_id AND fp.account_id = ?
    WHERE fi.file_id = ? AND fi.is_deleted = 0
  `, [accountId, accountId, fileId]);

  const file = rows[0];
  if (!file) throw new Error("File not found.");
  if (!file.can_delete) throw new Error("Permission denied.");

  const filePath = path.join(STORAGE_ROOT, String(file.owner_id), file.file_name);
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);

  const historyDir = path.join(STORAGE_ROOT, String(file.owner_id), `${file.file_name}-history`);
  if (fs.existsSync(historyDir)) fs.rmSync(historyDir, { recursive: true, force: true });

  await db.raw("UPDATE file_items SET is_deleted = 1 WHERE file_id = ?", [fileId]);
};

export const getFilePermissions = async (fileId: number, accountId: number): Promise<PermissionEntry[]> => {
  const ownerRows = await db.raw<{ owner_id: number }[]>(
    "SELECT owner_id FROM file_items WHERE file_id = ? AND is_deleted = 0",
    [fileId],
  );
  if (!ownerRows[0] || ownerRows[0].owner_id !== accountId) throw new Error("Permission denied.");

  return db.raw<PermissionEntry[]>(`
    SELECT fp.account_id, ua.username, fp.can_read, fp.can_write, fp.can_delete
    FROM file_permissions fp
    INNER JOIN user_accounts ua ON ua.account_id = fp.account_id
    WHERE fp.file_id = ?
    ORDER BY fp.account_id
  `, [fileId]);
};

export const setFilePermission = async (
  fileId: number,
  ownerAccountId: number,
  targetUsername: string,
  perms: { can_read: number; can_write: number; can_delete: number },
): Promise<void> => {
  const ownerRows = await db.raw<{ owner_id: number }[]>(
    "SELECT owner_id FROM file_items WHERE file_id = ? AND is_deleted = 0",
    [fileId],
  );
  if (!ownerRows[0] || ownerRows[0].owner_id !== ownerAccountId) throw new Error("Permission denied.");

  const userRows = await db.raw<{ account_id: number }[]>(
    "SELECT account_id FROM user_accounts WHERE username = ?",
    [targetUsername],
  );
  if (!userRows[0]) throw new Error(`User "${targetUsername}" not found.`);
  const targetId = userRows[0].account_id;
  if (targetId === ownerAccountId) throw new Error("Cannot change owner permissions.");

  const existing = await db.raw<{ permission_id: number }[]>(
    "SELECT permission_id FROM file_permissions WHERE file_id = ? AND account_id = ?",
    [fileId, targetId],
  );
  if (existing[0]) {
    await db.raw(
      "UPDATE file_permissions SET can_read = ?, can_write = ?, can_delete = ?, updated_at = CURRENT_TIMESTAMP WHERE file_id = ? AND account_id = ?",
      [perms.can_read, perms.can_write, perms.can_delete, fileId, targetId],
    );
  } else {
    await db.raw(
      "INSERT INTO file_permissions (file_id, account_id, can_read, can_write, can_delete) VALUES (?, ?, ?, ?, ?)",
      [fileId, targetId, perms.can_read, perms.can_write, perms.can_delete],
    );
  }
};

/** Called by OnlyOffice callback after a file is saved — updates DB timestamp. */
export const touchFileItem = async (storageId: string, filename: string): Promise<void> => {
  await db.raw(
    "UPDATE file_items SET updated_at = CURRENT_TIMESTAMP WHERE owner_id = ? AND file_name = ? AND is_deleted = 0",
    [Number(storageId), filename],
  );
};

