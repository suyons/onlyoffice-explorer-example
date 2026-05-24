import { Request, Response } from "express";
import {
  CallbackBody,
  EditorParams,
  generateEditorHtml,
  getEditorUrl,
  handleCallback,
} from "@/services/office.service";

export class OfficeController {
  // GET /api/office?factory_code=&storage_id=&menu_id=&file_id=&action_type=&user_id=&language_code=
  static async getEditorUrl(req: Request, res: Response) {
    try {
      const params = req.query as unknown as EditorParams;
      const appUrl = `${req.protocol}://${req.get("host")}`;
      const result = getEditorUrl(params, appUrl);
      res.json(result);
    } catch (error) {
      res
        .status(501)
        .json({ status: false, message: (error as Error).message });
    }
  }

  // GET /api/office/editor?factory_code=&storage_id=&menu_id=&file_id=&action_type=&user_id=&language_code=
  static async openEditor(req: Request, res: Response) {
    try {
      const params = req.query as unknown as EditorParams;
      const appUrl = `${req.protocol}://${req.get("host")}`;
      const html = generateEditorHtml(params, appUrl);
      res.set("Content-Type", "text/html").send(html);
    } catch (error) {
      res.status(400).send((error as Error).message);
    }
  }

  // POST /callback/:storage_id/:menu_id/:file_id
  static async callback(req: Request, res: Response) {
    try {
      const { storage_id, file_id } = req.params as Record<string, string>;
      await handleCallback(storage_id, file_id, req.body as CallbackBody);
      res.json({ error: 0 });
    } catch (error) {
      res.status(500).json({ error: 1, message: (error as Error).message });
    }
  }
}
