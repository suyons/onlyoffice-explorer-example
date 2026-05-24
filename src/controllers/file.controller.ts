import { Request, Response } from "express";
import fs from "fs";
import path from "path";
import { checkJwtHeader, verifyToken, getEditorUrl } from "@/services/office.service";
import {
  listStorageFiles,
  createNewFile,
  uploadFile,
  deleteFile,
  getFilePermissions,
  setFilePermission,
  getFileMeta,
} from "@/services/file.service";
import type { AuthUser } from "@/middlewares/auth.middleware";
import { env } from "@/config/env";

// Static params shared across all editor opens from the Explorer
const EXPLORER_DEFAULTS = {
  factory_code: "explorer",
  menu_id: "explorer",
  language_code: "ko-KR",
};

export class FileController {
  // GET /api/file/list  (requires auth)
  static async getFilesList(req: Request, res: Response) {
    try {
      const user = res.locals.user as AuthUser;
      const data = await listStorageFiles(user.accountId);
      res.json({ status: true, data });
    } catch (error) {
      res.status(500).json({ status: false, message: (error as Error).message });
    }
  }

  // POST /api/file/create  body: { filename }  (requires auth)
  static async newFile(req: Request, res: Response) {
    try {
      const user = res.locals.user as AuthUser;
      const { filename } = req.body as Record<string, string>;
      if (!filename)
        return res.status(400).json({ status: false, message: "filename is required." });

      const storage_id = String(user.accountId);
      await createNewFile(user.accountId, filename);

      const appUrl = `${req.protocol}://${req.get("host")}`;
      const result = getEditorUrl(
        { ...EXPLORER_DEFAULTS, storage_id, file_id: filename, action_type: "editor", user_id: String(user.accountId) },
        appUrl,
      );
      res.json(result);
    } catch (error) {
      res.status(400).json({ status: false, message: (error as Error).message });
    }
  }

  // DELETE /api/file/:file_id  (requires auth)
  static async deleteFile(req: Request, res: Response) {
    try {
      const user = res.locals.user as AuthUser;
      const fileId = parseInt(req.params.file_id as string, 10);
      if (isNaN(fileId)) return res.status(400).json({ status: false, message: "Invalid file_id." });
      await deleteFile(fileId, user.accountId);
      res.json({ status: true });
    } catch (error) {
      const msg = (error as Error).message;
      const status = msg === "Permission denied." ? 403 : 404;
      res.status(status).json({ status: false, message: msg });
    }
  }

  // POST /api/file/upload  multipart: field "file"  (requires auth)
  static async uploadFile(req: Request, res: Response) {
    try {
      const user = res.locals.user as AuthUser;
      const file = req.file;
      if (!file) return res.status(400).json({ status: false, message: "No file provided." });

      const filename = Buffer.from(file.originalname, "latin1").toString("utf8");
      const fileId = await uploadFile(user.accountId, filename, file.buffer);
      res.json({ status: true, file_id: fileId, filename });
    } catch (error) {
      const msg = (error as Error).message;
      const status = msg === "File already exists." ? 409 : 400;
      res.status(status).json({ status: false, message: msg });
    }
  }

  // GET /api/file/editor-url/:storage_id/:filename  (requires auth)
  static async getEditorUrl(req: Request, res: Response) {
    try {
      const user = res.locals.user as AuthUser;
      const storage_id = req.params.storage_id as string;
      const filename = req.params.filename as string;

      // Determine edit vs. view based on the user's actual write permission
      const meta = await getFileMeta(parseInt(storage_id, 10), filename, user.accountId);
      const action_type = meta?.can_write ? "editor" : "viewer";

      const appUrl = `${req.protocol}://${req.get("host")}`;
      const result = getEditorUrl(
        { ...EXPLORER_DEFAULTS, storage_id, file_id: filename, action_type, user_id: String(user.accountId) },
        appUrl,
      );
      res.json(result);
    } catch (error) {
      res.status(400).json({ status: false, message: (error as Error).message });
    }
  }

  // GET /api/file/:file_id/permissions  (requires auth, owner only)
  static async getPermissions(req: Request, res: Response) {
    try {
      const user = res.locals.user as AuthUser;
      const fileId = parseInt(req.params.file_id as string, 10);
      if (isNaN(fileId)) return res.status(400).json({ status: false, message: "Invalid file_id." });
      const data = await getFilePermissions(fileId, user.accountId);
      res.json({ status: true, data });
    } catch (error) {
      const msg = (error as Error).message;
      res.status(msg === "Permission denied." ? 403 : 500).json({ status: false, message: msg });
    }
  }

  // PUT /api/file/:file_id/permissions  body: { username, can_read, can_write, can_delete }  (requires auth, owner only)
  static async setPermission(req: Request, res: Response) {
    try {
      const user = res.locals.user as AuthUser;
      const fileId = parseInt(req.params.file_id as string, 10);
      if (isNaN(fileId)) return res.status(400).json({ status: false, message: "Invalid file_id." });
      const { username, can_read, can_write, can_delete } = req.body ?? {};
      if (!username) return res.status(400).json({ status: false, message: "username is required." });
      await setFilePermission(fileId, user.accountId, username as string, {
        can_read: can_read ? 1 : 0,
        can_write: can_write ? 1 : 0,
        can_delete: can_delete ? 1 : 0,
      });
      res.json({ status: true });
    } catch (error) {
      const msg = (error as Error).message;
      const status = msg === "Permission denied." ? 403 : msg.startsWith("User") ? 404 : 400;
      res.status(status).json({ status: false, message: msg });
    }
  }

  // GET /api/file/:storage_id/:filename
  // Serves a file from storage so the OnlyOffice document server can fetch it.
  // Accepts JWT via Authorization header (OnlyOffice JWT mode) OR ?token= query param
  // (embedded in the document URL at editor config build time).
  static serveFile(req: Request, res: Response) {
    try {
      if (env.onlyofficeJwtSecret) {
        const fromHeader = checkJwtHeader(req.get("Authorization"));
        const fromQuery  = req.query.token ? verifyToken(req.query.token as string) : null;
        if (!fromHeader && !fromQuery) {
          res.status(403).json({ error: 1, message: "Forbidden: invalid or missing JWT" });
          return;
        }
      }

      const { storage_id, filename } = req.params as Record<string, string>;
      const filePath = path.join(process.cwd(), "storage", storage_id, filename);

      if (!fs.existsSync(filePath)) {
        res.status(404).json({ error: 1, message: "File not found" });
        return;
      }

      res.sendFile(filePath);
    } catch (error) {
      res.status(500).json({ error: 1, message: (error as Error).message });
    }
  }
}

