import { Router } from "express";
import { ReportService } from "../services/reportService";
import { createReportController } from "../controllers/reportController";
import { requireAuth } from "../middleware/requireAuth";
import { requireAdmin } from "../middleware/requireAdmin";

export function createReportRoutes(reportService: ReportService) {
  const router = Router();
  const controller = createReportController(reportService);

  router.get("/", requireAuth, requireAdmin, controller.generateJson);

  router.get("/csv", requireAuth, requireAdmin, controller.generateCsv);

  return router;
}
