import { Router, type IRouter } from "express";
import assistantRouter from "./assistant";
import authRouter from "./auth";
import healthRouter from "./health";
import projectsRouter from "./projects";
import toolsRouter from "./tools";
import mediaRouter from "./media";
import storageRouter from "./storage";

const router: IRouter = Router();

router.use(healthRouter);
router.use(assistantRouter);
router.use(authRouter);
router.use(projectsRouter);
router.use(toolsRouter);
router.use(mediaRouter);
router.use(storageRouter);

export default router;
