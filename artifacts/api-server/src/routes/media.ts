import { Router, type IRouter } from "express";
import { requireAuth } from "../middlewares/require-auth";
import { RequestValidationError } from "../lib/supabase";
import { protectAssistantRoute } from "../middlewares/assistant-protection";

const router: IRouter = Router();
const key = () => process.env.GEMINI_API_KEY?.trim();
const jsonError = (res: any, status: number, code: string, message: string) => res.status(status).json({ error: { code, message } });
function promptOf(body: any) {
  const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt || prompt.length > 4000) throw new RequestValidationError(400, "INVALID_PROMPT", "Enter a prompt up to 4000 characters.");
  return prompt;
}
router.post("/v1/media/image", protectAssistantRoute, async (req, res, next) => {
  try {
    const prompt = promptOf(req.body);
    if (!key()) return jsonError(res, 503, "IMAGE_PROVIDER_NOT_CONFIGURED", "Add GEMINI_API_KEY to the server secrets to enable image generation.");
    const model = process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image";
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key()! },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ["TEXT", "IMAGE"] } }), signal: AbortSignal.timeout(120000)
    });
    const payload: any = await response.json().catch(() => ({}));
    if (!response.ok) return jsonError(res, 502, "IMAGE_PROVIDER_ERROR", payload?.error?.message || "The image provider request failed.");
    const parts = payload?.candidates?.flatMap((c: any) => c?.content?.parts || []) || [];
    const image = parts.find((p: any) => p?.inlineData?.data && p?.inlineData?.mimeType);
    if (!image) return jsonError(res, 502, "IMAGE_NOT_RETURNED", "The provider did not return an image. Try another prompt or model.");
    res.json({ image: `data:${image.inlineData.mimeType};base64,${image.inlineData.data}`, text: parts.find((p: any) => p.text)?.text || "Image generated." });
  } catch (e) { next(e); }
});
router.post("/v1/media/video", protectAssistantRoute, async (req, res, next) => {
  try {
    const prompt = promptOf(req.body);
    if (!key()) return jsonError(res, 503, "VIDEO_PROVIDER_NOT_CONFIGURED", "Video generation requires a Gemini API key and an enabled video model for your account.");
    const model = process.env.GEMINI_VIDEO_MODEL || "gemini-omni-1.2-flash";
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key()! },
      body: JSON.stringify({ agent: model, input: [{ type: "user_input", content: [{ type: "text", text: prompt }] }], background: true }), signal: AbortSignal.timeout(60000)
    });
    const payload: any = await response.json().catch(() => ({}));
    if (!response.ok) return jsonError(res, 502, "VIDEO_PROVIDER_ERROR", payload?.error?.message || "The video provider request failed.");
    const id = payload?.id || payload?.interaction_id;
    if (!id) return jsonError(res, 502, "VIDEO_JOB_NOT_CREATED", "The provider did not return a video job ID.");
    res.status(202).json({ id, status: payload.status || "in_progress" });
  } catch (e) { next(e); }
});
router.get("/v1/media/video/:id", async (req, res) => {
  if (!key()) return jsonError(res, 503, "VIDEO_PROVIDER_NOT_CONFIGURED", "Video provider is not configured.");
  const id = req.params.id;
  if (!/^[A-Za-z0-9_-]{4,200}$/.test(id)) return jsonError(res, 400, "INVALID_JOB_ID", "Invalid video job ID.");
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/interactions/${encodeURIComponent(id)}`, { headers: { "x-goog-api-key": key()! }, signal: AbortSignal.timeout(30000) });
    const payload: any = await response.json().catch(() => ({}));
    if (!response.ok) return jsonError(res, 502, "VIDEO_STATUS_ERROR", payload?.error?.message || "Could not retrieve video job status.");
    res.json({ id, status: payload.status || "unknown", result: payload.output || payload.result || null });
  } catch { jsonError(res, 502, "VIDEO_STATUS_ERROR", "Could not reach the video provider."); }
});
export default router;
