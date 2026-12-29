import { Router, type IRouter } from "express";
import { SendAssistantMessageBody } from "@workspace/api-zod";
import { sendAssistantMessage } from "../lib/assistant";
import { isAssistantEnabled } from "../lib/config";
import { protectAssistantRoute } from "../middlewares/assistant-protection";

const router: IRouter = Router();

router.post(
  "/v1/assistant/message",
  protectAssistantRoute,
  async (req, res) => {
    const parsed = SendAssistantMessageBody.strict().safeParse(req.body);
    const message = parsed.success ? parsed.data.message.trim() : "";
    if (!parsed.success || !message) {
      res.status(400).json({
        error: {
          code: "INVALID_MESSAGE",
          message: "Send a message between 1 and 8000 characters.",
        },
      });
      return;
    }

    if (!isAssistantEnabled()) {
      res.status(503).json({
        error: {
          code: "AI_ASSISTANT_DISABLED",
          message:
            "Assistant replies are paused until server-side AI is enabled.",
        },
      });
      return;
    }

    const content = await sendAssistantMessage(message);
    res.json({
      message: {
        role: "assistant",
        content,
      },
    });
  },
);

export default router;
