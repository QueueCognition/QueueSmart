import type { Request, Response } from "express";
import { ReportService, type ReportFilters } from "../services/reportService";
import { ValidationError } from "../utils/errors";

export function createReportController(reportService: ReportService) {
  function getFilters(req: Request): ReportFilters {
    const { startDate, endDate, serviceId } = req.query;

    const filters: ReportFilters = {};

    if (startDate !== undefined) {
      if (
        typeof startDate !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(startDate)
      ) {
        throw new ValidationError({
          startDate: "Use YYYY-MM-DD format.",
        });
      }
      filters.startDate = startDate;
    }

    if (endDate !== undefined) {
      if (typeof endDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
        throw new ValidationError({
          endDate: "Use YYYY-MM-DD format.",
        });
      }
      filters.endDate = endDate;
    }

    if (serviceId !== undefined) {
      if (typeof serviceId !== "string" || !serviceId.trim()) {
        throw new ValidationError({
          serviceId: "Invalid service ID.",
        });
      }
      filters.serviceId = serviceId;
    }

    if (
      filters.startDate &&
      filters.endDate &&
      filters.startDate > filters.endDate
    ) {
      throw new ValidationError({
        dateRange: "Start date must not be after end date.",
      });
    }

    return filters;
  }

  function generateCsv(req: Request, res: Response): void {
    const filters = getFilters(req);
    const csv = reportService.generateCsv(filters);

    res
      .status(200)
      .type("text/csv")
      .attachment("queuesmart-report.csv")
      .send(csv);
  }

  function generateJson(req: Request, res: Response): void {
    const filters = getFilters(req);

    res.status(200).json({
      success: true,
      data: reportService.generateReport(filters),
    });
  }

  return {
    generateCsv,
    generateJson,
  };
}
