import { OfficeController } from "@/controllers/office.controller";
import { Router } from "express";

const router = Router();

// Step 1: Return editor page URL as JSON
router.get("/", OfficeController.getEditorUrl);

// Step 2: Serve ONLYOFFICE editor HTML page
router.get("/editor", OfficeController.openEditor);

// Step 3: Handle ONLYOFFICE save callback (file overwrite)
router.post("/callback/:storage_id/:menu_id/:file_id", OfficeController.callback);

export default router;

