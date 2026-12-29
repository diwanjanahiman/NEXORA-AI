import { Router, type IRouter } from "express";
import {
  RequestValidationError,
  requestSupabase,
} from "../lib/supabase";
import { requireAuth, type AuthLocals } from "../middlewares/require-auth";

const router: IRouter = Router();
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const projectColumns = "id,name,data,created_at,updated_at";
const maxProjectNameLength = 160;

interface ProjectRecord {
  id: string;
  user_id: string;
  name: string;
  data: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function projectId(value: string): string {
  if (!uuidPattern.test(value)) {
    throw new RequestValidationError(
      400,
      "INVALID_PROJECT_ID",
      "The project ID must be a valid UUID.",
    );
  }
  return value;
}

function validateProjectInput(body: unknown, allowPartial: boolean) {
  if (!isRecord(body)) {
    throw new RequestValidationError(
      400,
      "INVALID_PROJECT",
      "Provide a project name and project data.",
    );
  }

  const allowedKeys = new Set(["name", "data"]);
  if (Object.keys(body).some((key) => !allowedKeys.has(key))) {
    throw new RequestValidationError(
      400,
      "INVALID_PROJECT",
      "Only the name and data fields can be changed.",
    );
  }

  const result: { name?: string; data?: Record<string, unknown> } = {};

  if ("name" in body) {
    if (
      typeof body.name !== "string" ||
      body.name.trim().length === 0 ||
      body.name.trim().length > maxProjectNameLength
    ) {
      throw new RequestValidationError(
        400,
        "INVALID_PROJECT_NAME",
        `Project names must be between 1 and ${maxProjectNameLength} characters.`,
      );
    }
    result.name = body.name.trim();
  }

  if ("data" in body) {
    if (!isRecord(body.data)) {
      throw new RequestValidationError(
        400,
        "INVALID_PROJECT_DATA",
        "Project data must be a JSON object.",
      );
    }
    result.data = body.data;
  }

  if (!allowPartial && (!result.name || !result.data)) {
    throw new RequestValidationError(
      400,
      "INVALID_PROJECT",
      "A project name and project data are required.",
    );
  }

  if (allowPartial && Object.keys(result).length === 0) {
    throw new RequestValidationError(
      400,
      "EMPTY_PROJECT_UPDATE",
      "Provide a project name or project data to update.",
    );
  }

  return result;
}

function projectFilter(id: string, userId: string): string {
  const params = new URLSearchParams({
    id: `eq.${id}`,
    user_id: `eq.${userId}`,
    select: projectColumns,
  });
  return `/rest/v1/projects?${params.toString()}`;
}

router.use("/v1/projects", requireAuth);

router.get("/v1/projects", async (_req, res, next) => {
  const { accessToken, user } = res.locals as AuthLocals;
  const params = new URLSearchParams({
    select: projectColumns,
    user_id: `eq.${user.id}`,
    order: "updated_at.desc",
    limit: "100",
  });

  try {
    const projects = await requestSupabase<ProjectRecord[]>(
      `/rest/v1/projects?${params.toString()}`,
      { accessToken },
    );
    res.json({ projects });
  } catch (error) {
    next(error);
  }
});

router.post("/v1/projects", async (req, res, next) => {
  const { accessToken, user } = res.locals as AuthLocals;

  try {
    const project = validateProjectInput(req.body, false);
    const projects = await requestSupabase<ProjectRecord[]>(
      "/rest/v1/projects",
      {
        method: "POST",
        accessToken,
        prefer: "return=representation",
        body: {
          user_id: user.id,
          name: project.name,
          data: project.data,
        },
      },
    );

    const created = projects[0];
    if (!created) {
      throw new Error("Supabase did not return the new project.");
    }
    res.status(201).json({ project: created });
  } catch (error) {
    next(error);
  }
});

router.get("/v1/projects/:id", async (req, res, next) => {
  const { accessToken, user } = res.locals as AuthLocals;

  try {
    const id = projectId(req.params.id);
    const projects = await requestSupabase<ProjectRecord[]>(
      projectFilter(id, user.id),
      { accessToken },
    );
    const project = projects[0];
    if (!project) {
      res.status(404).json({
        error: {
          code: "PROJECT_NOT_FOUND",
          message: "The project was not found.",
        },
      });
      return;
    }
    res.json({ project });
  } catch (error) {
    next(error);
  }
});

router.patch("/v1/projects/:id", async (req, res, next) => {
  const { accessToken, user } = res.locals as AuthLocals;

  try {
    const id = projectId(req.params.id);
    const updates = validateProjectInput(req.body, true);
    const projects = await requestSupabase<ProjectRecord[]>(
      projectFilter(id, user.id),
      {
        method: "PATCH",
        accessToken,
        prefer: "return=representation",
        body: updates,
      },
    );
    const project = projects[0];
    if (!project) {
      res.status(404).json({
        error: {
          code: "PROJECT_NOT_FOUND",
          message: "The project was not found.",
        },
      });
      return;
    }
    res.json({ project });
  } catch (error) {
    next(error);
  }
});

router.delete("/v1/projects/:id", async (req, res, next) => {
  const { accessToken, user } = res.locals as AuthLocals;

  try {
    const id = projectId(req.params.id);
    const projects = await requestSupabase<ProjectRecord[]>(
      projectFilter(id, user.id),
      {
        method: "DELETE",
        accessToken,
        prefer: "return=representation",
      },
    );
    if (!projects[0]) {
      res.status(404).json({
        error: {
          code: "PROJECT_NOT_FOUND",
          message: "The project was not found.",
        },
      });
      return;
    }
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

export default router;
