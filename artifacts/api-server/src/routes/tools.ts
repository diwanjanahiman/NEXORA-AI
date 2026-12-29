import { Router, type IRouter } from "express";
import { sendAssistantToolMessage } from "../lib/assistant";
import { isAssistantEnabled } from "../lib/config";
import { protectAssistantRoute } from "../middlewares/assistant-protection";

const router: IRouter = Router();
const supportedTools = new Set(["learning", "business", "translation", "productivity"]);

router.post("/v1/tools/text", protectAssistantRoute, async (req, res) => {
  const tool = typeof req.body?.tool === "string" ? req.body.tool : "";
  const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
  if (!supportedTools.has(tool) || !message || message.length > 8000) {
    res.status(400).json({ error: { code: "INVALID_TOOL_REQUEST", message: "Choose a supported text tool and provide a message up to 8000 characters." } });
    return;
  }
  if (!isAssistantEnabled()) {
    res.status(503).json({ error: { code: "AI_ASSISTANT_DISABLED", message: "NEXORA AI is not configured on the server yet." } });
    return;
  }
  try {
    const content = await sendAssistantToolMessage(tool as "learning" | "business" | "translation" | "productivity", message);
    res.json({ tool, content });
  } catch {
    res.status(502).json({ error: { code: "AI_PROVIDER_ERROR", message: "The AI provider could not complete this request. Check server configuration and quota." } });
  }
});

export default router;
