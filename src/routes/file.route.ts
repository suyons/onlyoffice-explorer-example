import { FileController } from "@/controllers/file.controller";
import { requireAuth } from "@/middlewares/auth.middleware";
import { Router } from "express";
import multer from "multer";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 100 * 1024 * 1024 } });

router.get("/list",                            requireAuth, FileController.getFilesList);
router.post("/create",                         requireAuth, FileController.newFile);
router.post("/upload",                         requireAuth, upload.single("file"), FileController.uploadFile);
// editor-url must be declared before /:storage_id/:filename to avoid conflict
router.get("/editor-url/:storage_id/:filename",requireAuth, FileController.getEditorUrl);
router.get("/:file_id/permissions",            requireAuth, FileController.getPermissions);
router.put("/:file_id/permissions",            requireAuth, FileController.setPermission);
router.delete("/:file_id",                     requireAuth, FileController.deleteFile);
// Served to OnlyOffice server — uses OnlyOffice JWT, not user JWT
router.get("/:storage_id/:filename",                        FileController.serveFile);

export default router;

