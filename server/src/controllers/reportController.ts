import type { Request, Response } from "express";
import {
  REPORT_PRIORITIES,
  REPORT_QUEUE_STATUSES,
  REPORT_TICKET_STATUSES,
  ReportService,
  type ReportFilters,
} from "../services/reportService";
import { ValidationError } from "../utils/errors";

function isOneOf<T extends string>(
  value: string,
  allowed: readonly T[],
): value is T {
  return allowed.some((entry) => entry === value);
}

export function createReportController(reportService: ReportService) {
  function getFilters(req: Request): ReportFilters {
    const {
      startDate,
      endDate,
      serviceId,
      customerLastName,
      ticketStatus,
      queueStatus,
      priority,
    } = req.query;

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

    if (customerLastName !== undefined) {
      if (
        typeof customerLastName !== "string" ||
        !customerLastName.trim() ||
        customerLastName.trim().length > 100
      ) {
        throw new ValidationError({
          customerLastName: "Use a customer last name up to 100 characters.",
        });
      }
      filters.customerLastName = customerLastName.trim();
    }

    if (ticketStatus !== undefined) {
      if (
        typeof ticketStatus !== "string" ||
        !isOneOf(ticketStatus, REPORT_TICKET_STATUSES)
      ) {
        throw new ValidationError({
          ticketStatus: "Invalid ticket status.",
        });
      }
      filters.ticketStatus = ticketStatus;
    }

    if (queueStatus !== undefined) {
      if (
        typeof queueStatus !== "string" ||
        !isOneOf(queueStatus, REPORT_QUEUE_STATUSES)
      ) {
        throw new ValidationError({
          queueStatus: "Invalid queue status.",
        });
      }
      filters.queueStatus = queueStatus;
    }

    if (priority !== undefined) {
      if (
        typeof priority !== "string" ||
        !isOneOf(priority, REPORT_PRIORITIES)
      ) {
        throw new ValidationError({
          priority: "Invalid priority.",
        });
      }
      filters.priority = priority;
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
