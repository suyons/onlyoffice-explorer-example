import fs from "fs";
import jwt from "jsonwebtoken";
import path from "path";
import { env } from "@/config/env";
import logger from "@/config/logger";
import { touchFileItem } from "@/services/file.service";

// ── Document key helpers ─────────────────────────────────────────────────────

const hashCode = (s: string): number => {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  }
  return h;
};

export const generateRevisionId = (expectedKey: string): string => {
  const maxKeyLength = 128;
  let expKey = expectedKey;
  if (expKey.length > maxKeyLength) expKey = hashCode(expKey).toString();
  const key = expKey.replace(/[^0-9\-.a-zA-Z_=]/g, "_");
  return key.substring(0, Math.min(key.length, maxKeyLength));
};

export const getDocumentKey = (storageId: string, filename: string): string => {
  const filePath = path.join(process.cwd(), "storage", storageId, filename);
  try {
    const stat = fs.statSync(filePath);
    return generateRevisionId(`${storageId}_${filename}_${stat.mtime.getTime()}`);
  } catch {
    return generateRevisionId(`${storageId}_${filename}_${Date.now()}`);
  }
};

// ── JWT helpers ──────────────────────────────────────────────────────────────

const jwtEnabled = !!env.onlyofficeJwtSecret;

export const signToken = (data: object): string =>
  jwt.sign(data, env.onlyofficeJwtSecret, { algorithm: "HS256", expiresIn: "5m" });

export const verifyToken = (token: string): object | null => {
  try {
    return jwt.verify(token, env.onlyofficeJwtSecret) as object;
  } catch {
    return null;
  }
};

export const checkJwtHeader = (authHeader: string | undefined): object | null => {
  if (!authHeader?.startsWith("Bearer ")) return null;
  return verifyToken(authHeader.substring(7));
};

// ── HTTP helpers ─────────────────────────────────────────────────────────────

export const downloadUrl = async (url: string): Promise<Buffer> => {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`Download failed with status: ${resp.status}`);
  return Buffer.from(await resp.arrayBuffer());
};

// ── OnlyOffice server API ────────────────────────────────────────────────────

export const commandRequest = async (
  method: string,
  documentRevisionId: string,
): Promise<void> => {
  const revisionId = generateRevisionId(documentRevisionId);
  const params: Record<string, string> = { c: method, key: revisionId };
  const uri = `${env.onlyofficeServer}/command`;
  const headers: Record<string, string> = { "Content-Type": "application/json" };

  if (jwtEnabled) {
    const token = signToken(params);
    headers["Authorization"] = `Bearer ${token}`;
    params.token = token;
  }

  const resp = await fetch(uri, { method: "POST", headers, body: JSON.stringify(params) });
  if (!resp.ok) throw new Error(`Command request failed: ${resp.status}`);
};

export const getConvertedUri = async (
  documentUri: string,
  fromExtension: string,
  toExtension: string,
  documentRevisionId: string,
): Promise<string | null> => {
  const revisionId = generateRevisionId(documentRevisionId);
  const params: Record<string, unknown> = {
    url: documentUri,
    outputtype: toExtension.replace(".", ""),
    filetype: fromExtension.replace(".", ""),
    key: revisionId,
    async: false,
  };
  const uri = `${env.onlyofficeServer}/converter`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };

  if (jwtEnabled) {
    const token = signToken(params as object);
    headers["Authorization"] = `Bearer ${token}`;
    params.token = token;
  }

  const resp = await fetch(uri, { method: "POST", headers, body: JSON.stringify(params) });
  if (!resp.ok) throw new Error(`Conversion request failed: ${resp.status}`);

  const data = (await resp.json()) as { error?: number; endConvert?: boolean; fileUrl?: string };
  if (data.error) throw new Error(`Conversion service error: ${data.error}`);
  if (!data.endConvert || !data.fileUrl) return null;
  return data.fileUrl;
};

const WORD_EXTS = [".doc", ".docm", ".docx", ".dot", ".dotm", ".dotx", ".epub", ".fb2", ".fodt", ".hml", ".htm", ".html", ".hwp", ".hwpx", ".md", ".mht", ".mhtml", ".odt", ".ott", ".pages", ".rtf", ".stw", ".sxw", ".txt", ".wps", ".wpt", ".xml"];
const CELL_EXTS = [".csv", ".et", ".ett", ".fods", ".numbers", ".ods", ".ots", ".sxc", ".xls", ".xlsb", ".xlsm", ".xlsx", ".xlt", ".xltm", ".xltx"];
const SLIDE_EXTS = [".dps", ".dpt", ".fodp", ".key", ".odg", ".odp", ".otp", ".pot", ".potm", ".potx", ".pps", ".ppsm", ".ppsx", ".ppt", ".pptm", ".pptx", ".sxi"];
const PDF_EXTS = [".djvu", ".oxps", ".pdf", ".xps"];
const DIAGRAM_EXTS = [".vsdm", ".vsdx", ".vssm", ".vssx", ".vstm", ".vstx"];

export const getDocumentTypeByFileExt = (fileExt: string): string | null => {
  if (WORD_EXTS.includes(fileExt)) return "word";
  if (CELL_EXTS.includes(fileExt)) return "cell";
  if (SLIDE_EXTS.includes(fileExt)) return "slide";
  if (PDF_EXTS.includes(fileExt)) return "pdf";
  if (DIAGRAM_EXTS.includes(fileExt)) return "diagram";
  return null;
};

const LANG_MAP: Record<string, string> = {
  "ko-KR": "ko",
  "en-US": "en",
  "de-DE": "de",
  "fr-FR": "fr",
  "es-ES": "es",
  "es-US": "es",
  "it-IT": "it",
  "ja-JP": "ja",
  "nl-NL": "nl",
  "pt-BR": "pt-BR",
  "ru-RU": "ru",
  "th-TH": "th",
  "zh-CN": "zh",
  "zh-TW": "zh-TW",
};

export const getOnlyOfficeLang = (langCode: string): string =>
  LANG_MAP[langCode] ?? "en";

export interface EditorParams {
  factory_code: string;
  storage_id: string;
  menu_id: string;
  file_id: string;
  action_type: string;
  user_id: string;
  language_code: string;
}

export interface EditorUrlResult {
  status: boolean;
  url?: string;
  message?: string;
}

// Step 1: Returns the URL that the frontend should open to launch the editor.
export const getEditorUrl = (
  params: EditorParams,
  appUrl: string,
): EditorUrlResult => {
  const {
    factory_code,
    storage_id,
    menu_id,
    file_id,
    action_type,
    user_id,
    language_code,
  } = params;

  const fileExt = file_id.substring(file_id.lastIndexOf(".")).toLowerCase();

  if (!getDocumentTypeByFileExt(fileExt))
    return { status: false, message: "지원하지 않는 확장자입니다." };

  if (action_type !== "editor" && action_type !== "viewer")
    return {
      status: false,
      message: "잘못된 권한입니다. 편집 또는 읽기 권한만 가능합니다.",
    };

  const query = new URLSearchParams({
    factory_code,
    storage_id,
    menu_id,
    file_id,
    action_type,
    user_id,
    language_code,
  }).toString();
  const url = `${appUrl}/api/office/editor?${query}`;
  return { status: true, url };
};

// Step 2: Builds the ONLYOFFICE editor HTML page with a signed JWT config.
export const generateEditorHtml = (
  params: EditorParams,
  appUrl: string,
): string => {
  const { storage_id, menu_id, file_id, action_type, user_id, language_code } =
    params;

  const lastDot = file_id.lastIndexOf(".");
  const fileExt = file_id.substring(lastDot).toLowerCase();
  const documentType = getDocumentTypeByFileExt(fileExt);

  if (!documentType) throw new Error("지원하지 않는 확장자입니다.");
  if (action_type !== "editor" && action_type !== "viewer")
    throw new Error("잘못된 권한입니다. 편집 또는 읽기 권한만 가능합니다.");

  const docKey = getDocumentKey(storage_id, file_id);
  const documentUrlBase = `${appUrl}/api/file/${storage_id}/${encodeURIComponent(file_id)}`;
  // Embed a 1-hour access token so the OnlyOffice server can fetch the file
  // even when it is not configured with JWT on its own side.
  const documentUrl = jwtEnabled
    ? `${documentUrlBase}?token=${jwt.sign({ url: documentUrlBase }, env.onlyofficeJwtSecret, { algorithm: "HS256", expiresIn: "1h" })}`
    : documentUrlBase;
  const callbackUrl = `${appUrl}/api/office/callback/${storage_id}/${menu_id}/${encodeURIComponent(file_id)}`;
  const mode = action_type === "editor" ? "edit" : "view";
  const lang = getOnlyOfficeLang(language_code);

  const editorConfig = {
    mode,
    lang,
    user: { id: user_id, name: user_id },
    ...(mode === "edit" && { callbackUrl }),
    customization: { autosave: true, forcesave: true },
  };

  const document = {
    fileType: fileExt.replace(".", ""),
    key: docKey,
    title: file_id,
    url: documentUrl,
  };

  const config = {
    document,
    documentType,
    editorConfig,
    token: jwt.sign({ document, documentType, editorConfig }, env.onlyofficeJwtSecret, {
      algorithm: "HS256",
    }),
  };

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${file_id}</title>
  <style>
    html, body { width: 100%; height: 100%; margin: 0; padding: 0; overflow: hidden; }
    #placeholder { width: 100%; height: 100%; }
  </style>
</head>
<body>
  <div id="placeholder"></div>
  <script type="text/javascript" src="${env.onlyofficeServer}/web-apps/apps/api/documents/api.js"></script>
  <script type="text/javascript">
    const docEditor = new DocsAPI.DocEditor("placeholder", ${JSON.stringify(config, null, 2)});
  </script>
</body>
</html>`;
};

export interface CallbackBody {
  status: number;
  url?: string;
  key?: string;
  filetype?: string;
  changesurl?: string;
  history?: unknown;
  actions?: Array<{ type: number; userid: string }>;
  users?: string[];
}

// ── History helpers ──────────────────────────────────────────────────────────

const historyDir = (storageId: string, filename: string): string =>
  path.join(process.cwd(), "storage", storageId, `${filename}-history`);

const versionPath = (storageId: string, filename: string, version: number): string =>
  path.join(historyDir(storageId, filename), String(version));

const forcesavePath = (storageId: string, filename: string): string =>
  path.join(historyDir(storageId, filename), `${filename}-forcesave`);

const countVersion = (storageId: string, filename: string): number => {
  let i = 0;
  const dir = historyDir(storageId, filename);
  while (fs.existsSync(path.join(dir, String(i + 1)))) i++;
  return i;
};

// ── Save helpers ─────────────────────────────────────────────────────────────

const callbackProcessSave = async (
  downloadUri: string,
  body: CallbackBody,
  storageId: string,
  filename: string,
  saveAs: string,
) => {
  const currentPath = path.join(process.cwd(), "storage", storageId, filename);
  if (!fs.existsSync(currentPath)) {
    throw new Error(`File not found: ${filename}`);
  }

  const data = await downloadUrl(downloadUri);
  const savePath = path.join(process.cwd(), "storage", storageId, saveAs);

  // Prepare history directory and version folder
  const hDir = historyDir(storageId, saveAs);
  if (!fs.existsSync(hDir)) fs.mkdirSync(hDir, { recursive: true });

  const version = countVersion(storageId, saveAs) + 1;
  const vDir = versionPath(storageId, saveAs, version);
  fs.mkdirSync(vDir, { recursive: true });

  // Save diff.zip if provided
  if (body.changesurl) {
    try {
      const zipData = await downloadUrl(body.changesurl);
      fs.writeFileSync(path.join(vDir, "diff.zip"), zipData);
    } catch (e) {
      logger.warn(`Failed to download diff.zip: ${e}`);
    }
  }

  // Save history JSON (changes)
  if (body.history) {
    fs.writeFileSync(path.join(vDir, "changes.json"), JSON.stringify(body.history));
  }

  // Save document key used for this version
  if (body.key) {
    fs.writeFileSync(path.join(vDir, "key.txt"), body.key);
  }

  // Move current file to prev<ext> inside version folder
  const ext = path.extname(filename);
  fs.renameSync(currentPath, path.join(vDir, `prev${ext}`));

  // Write the new saved file
  fs.writeFileSync(savePath, data);

  // Update DB timestamp
  await touchFileItem(storageId, saveAs).catch(() => {/* non-critical */});

  // Remove forcesave temp file if present
  const fp = forcesavePath(storageId, saveAs);
  if (fs.existsSync(fp)) fs.unlinkSync(fp);
};

const processSave = async (
  storageId: string,
  filename: string,
  body: CallbackBody,
) => {
  const downloadUri = body.url!;
  const curExt = path.extname(filename).toLowerCase();
  const downloadExt = body.filetype ? `.${body.filetype}` : curExt;

  if (downloadExt !== curExt) {
    // Try to convert back to the original extension
    const revId = generateRevisionId(downloadUri);
    try {
      const convertedUri = await getConvertedUri(downloadUri, downloadExt, curExt, revId);
      if (convertedUri) {
        await callbackProcessSave(convertedUri, body, storageId, filename, filename);
        return;
      }
    } catch (e) {
      logger.warn(`Conversion failed, saving with new extension: ${e}`);
    }
    // If conversion fails, save with the new extension as a new filename
    const nameNoExt = path.basename(filename, curExt);
    const newFilename = `${nameNoExt}${downloadExt}`;
    await callbackProcessSave(downloadUri, body, storageId, filename, newFilename);
    return;
  }

  await callbackProcessSave(downloadUri, body, storageId, filename, filename);
};

const processForceSave = async (
  storageId: string,
  filename: string,
  body: CallbackBody,
) => {
  const downloadUri = body.url!;
  const data = await downloadUrl(downloadUri);

  const hDir = historyDir(storageId, filename);
  if (!fs.existsSync(hDir)) fs.mkdirSync(hDir, { recursive: true });

  const fp = forcesavePath(storageId, filename);
  fs.writeFileSync(fp, data);
};

// Step 3: Handle ONLYOFFICE document server callbacks.
// status 1 = editing, 2 = ready to save, 3 = corrupted save, 6 = force save, 7 = corrupted force save
export const handleCallback = async (
  storage_id: string,
  file_id: string,
  body: CallbackBody,
): Promise<void> => {
  // Status 1: user is editing — if a user disconnected, trigger forcesave
  if (body.status === 1) {
    if (body.actions && body.actions[0]?.type === 0) {
      const userId = body.actions[0].userid;
      if (!(body.users ?? []).includes(userId) && body.key) {
        try {
          await commandRequest("forcesave", body.key);
        } catch (e) {
          logger.warn(`forcesave command failed: ${e}`);
        }
      }
    }
    return;
  }

  if (!body.url) throw new Error("콜백에 파일 URL이 없습니다.");

  // Status 2/3: MustSave / Corrupted — save file with history
  if (body.status === 2 || body.status === 3) {
    await processSave(storage_id, file_id, body);
    return;
  }

  // Status 6/7: MustForceSave / CorruptedForceSave — save to forcesave path
  if (body.status === 6 || body.status === 7) {
    await processForceSave(storage_id, file_id, body);
    return;
  }
};

