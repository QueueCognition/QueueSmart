import type { DatabaseSync } from "node:sqlite";
import { db } from "../db/sqlite";

export interface ReportFilters {
  startDate?: string;
  endDate?: string;
  serviceId?: string;
}

interface CustomerReportRow {
  userId: string;
  customerName: string;
  customerEmail: string;
  totalVisits: number;
  servedCount: number;
  cancelledCount: number;
}

interface ServiceReportRow {
  serviceId: string;
  serviceName: string;
  description: string;
  expectedDuration: number;
  priority: string;
  isAvailable: number;
  totalEntries: number;
  servedCount: number | null;
  waitingCount: number | null;
}

interface StatisticsReportRow {
  totalEntries: number;
  usersServed: number | null;
  currentlyWaiting: number | null;
  averageWaitMinutes: number | null;
}

export class ReportService {
  constructor(private readonly database: DatabaseSync = db) {}

  generateReport(filters: ReportFilters = {}) {
    const conditions: string[] = [];
    const values: string[] = [];

    if (filters.startDate) {
      conditions.push("date >= ?");
      values.push(filters.startDate);
    }

    if (filters.endDate) {
      conditions.push("date <= ?");
      values.push(filters.endDate);
    }

    if (filters.serviceId) {
      conditions.push("service_id = ?");
      values.push(filters.serviceId);
    }

    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const customers = this.database
      .prepare(
        `
      SELECT
        user_id AS userId,
        customer_name AS customerName,
        customer_email AS customerEmail,
        COUNT(*) AS totalVisits,
        SUM(CASE WHEN status = 'served' THEN 1 ELSE 0 END)
          AS servedCount,
        SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END)
          AS cancelledCount
      FROM queue_entries
      ${where}
      GROUP BY user_id, customer_name, customer_email
      ORDER BY customer_name
    `,
      )
      .all(...values) as unknown as CustomerReportRow[];

    const services = this.database
      .prepare(
        `
      SELECT
        s.id AS serviceId,
        s.name AS serviceName,
        s.description,
        s.expected_duration AS expectedDuration,
        s.priority,
        s.is_available AS isAvailable,
        COUNT(qe.id) AS totalEntries,
        SUM(CASE WHEN qe.status = 'served' THEN 1 ELSE 0 END)
          AS servedCount,
        SUM(CASE WHEN qe.status IN ('waiting', 'almost_ready')
          THEN 1 ELSE 0 END) AS waitingCount
      FROM services s
      LEFT JOIN queue_entries qe
        ON qe.service_id = s.id
        ${conditions.length ? `AND ${conditions.join(" AND ")}` : ""}
      GROUP BY s.id
      ORDER BY s.name
    `,
      )
      .all(...values) as unknown as ServiceReportRow[];

    const statistics = this.database
      .prepare(
        `
      SELECT
        COUNT(*) AS totalEntries,
        SUM(CASE WHEN status = 'served' THEN 1 ELSE 0 END)
          AS usersServed,
        SUM(CASE WHEN status IN ('waiting', 'almost_ready')
          THEN 1 ELSE 0 END) AS currentlyWaiting,
        ROUND(AVG(
          CASE WHEN status = 'served'
          THEN estimated_wait_minutes END
        ), 2) AS averageWaitMinutes
      FROM queue_entries
      ${where}
    `,
      )
      .get(...values) as unknown as StatisticsReportRow | undefined;

    return {
      generatedAt: new Date().toISOString(),
      filters,
      customers,
      services,
      statistics,
    };
  }

  generateCsv(filters: ReportFilters = {}): string {
    const report = this.generateReport(filters);

    const escape = (value: unknown): string => {
      let text = value == null ? "" : String(value);

      // Prevent spreadsheet formula injection.
      if (/^[\s]*[=+\-@]/.test(text)) {
        text = `'${text}`;
      }

      return `"${text.replace(/"/g, '""')}"`;
    };

    const lines: string[] = [
      "QUEUESMART REPORT",
      `Generated At,${escape(report.generatedAt)}`,
      "",
      "QUEUE STATISTICS",
      "Total Entries,Users Served,Currently Waiting,Average Wait Minutes",
      [
        report.statistics?.totalEntries ?? 0,
        report.statistics?.usersServed ?? 0,
        report.statistics?.currentlyWaiting ?? 0,
        report.statistics?.averageWaitMinutes ?? 0,
      ]
        .map(escape)
        .join(","),
      "",
      "CUSTOMER PARTICIPATION",
      "User ID,Customer Name,Email,Total Visits,Served,Cancelled",
      ...report.customers.map((customer) =>
        [
          customer.userId,
          customer.customerName,
          customer.customerEmail,
          customer.totalVisits,
          customer.servedCount,
          customer.cancelledCount,
        ]
          .map(escape)
          .join(","),
      ),
      "",
      "SERVICE ACTIVITY",
      "Service ID,Service Name,Description,Expected Duration,Priority,Available,Total Entries,Served,Waiting",
      ...report.services.map((service) =>
        [
          service.serviceId,
          service.serviceName,
          service.description,
          service.expectedDuration,
          service.priority,
          service.isAvailable === 1 ? "Yes" : "No",
          service.totalEntries,
          service.servedCount ?? 0,
          service.waitingCount ?? 0,
        ]
          .map(escape)
          .join(","),
      ),
    ];

    return lines.join("\r\n") + "\r\n";
  }
}
