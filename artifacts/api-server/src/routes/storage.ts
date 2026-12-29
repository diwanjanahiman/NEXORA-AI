import { Router, type IRouter } from "express";
import { requireAuth, type AuthLocals } from "../middlewares/require-auth";
import { getSupabaseConfig, RequestValidationError } from "../lib/supabase";
const router: IRouter = Router();
router.use("/v1/storage", requireAuth);
router.post("/v1/storage/upload", async (req, res, next) => {
  try {
    const { accessToken, user } = res.locals as AuthLocals;
    const bucket = typeof req.body?.bucket === "string" ? req.body.bucket.trim() : "nexora-projects";
    const filename = typeof req.body?.filename === "string" ? req.body.filename.trim().replace(/[^a-zA-Z0-9._-]/g, "_") : "";
    const mime = typeof req.body?.mimeType === "string" ? req.body.mimeType : "application/octet-stream";
    const encoded = typeof req.body?.base64 === "string" ? req.body.base64 : "";
    if (!/^[a-z0-9_-]{2,60}$/i.test(bucket) || !filename || filename.length > 120 || !encoded || encoded.length > 12_000_000 || !/^[\w.+-]+\/[\w.+-]+$/.test(mime)) throw new RequestValidationError(400, "INVALID_UPLOAD", "Provide a valid file name, MIME type and file up to 9 MB.");
    const config = getSupabaseConfig();
    const path = `${user.id}/${Date.now()}-${filename}`;
    const bytes = Buffer.from(encoded, "base64");
    const response = await fetch(`${config.url}/storage/v1/object/${encodeURIComponent(bucket)}/${path.split("/").map(encodeURIComponent).join("/")}`, {
      method: "POST", headers: { apikey: config.anonKey, authorization: `Bearer ${accessToken}`, "content-type": mime, "x-upsert": "false" }, body: bytes, signal: AbortSignal.timeout(60000)
    });
    const result: any = await response.json().catch(() => ({}));
    if (!response.ok) { res.status(response.status >= 500 ? 502 : response.status).json({ error: { code: "STORAGE_UPLOAD_FAILED", message: result?.message || result?.error || "Cloud upload failed. Check the Supabase bucket and storage policies." } }); return; }
    res.status(201).json({ bucket, path, key: result.Key || `${bucket}/${path}` });
  } catch (e) { next(e); }
});
router.get("/v1/storage/download-url", async (req, res) => {
  const { accessToken } = res.locals as AuthLocals;
  const bucket = typeof req.query.bucket === "string" ? req.query.bucket : "nexora-projects";
  const path = typeof req.query.path === "string" ? req.query.path : "";
  if (!/^[a-z0-9_-]{2,60}$/i.test(bucket) || !path || path.includes("..")) { res.status(400).json({ error: { code: "INVALID_STORAGE_PATH", message: "Invalid storage path." } }); return; }
  const config = getSupabaseConfig();
  const response = await fetch(`${config.url}/storage/v1/object/sign/${encodeURIComponent(bucket)}/${path.split("/").map(encodeURIComponent).join("/")}`, { method: "POST", headers: { apikey: config.anonKey, authorization: `Bearer ${accessToken}`, "content-type": "application/json" }, body: JSON.stringify({ expiresIn: 3600 }) });
  const data: any = await response.json().catch(() => ({}));
  if (!response.ok) { res.status(response.status).json({ error: { code: "SIGNED_URL_FAILED", message: data?.message || "Could not create a download link." } }); return; }
  res.json({ signedURL: data.signedURL?.startsWith("http") ? data.signedURL : `${config.url}/storage/v1${data.signedURL}` });
});
export default router;
