import type { DatabaseSync } from "node:sqlite";
import { db } from "../db/sqlite";

export const REPORT_TICKET_STATUSES = [
  "waiting",
  "almost_ready",
  "served",
  "cancelled",
] as const;
export const REPORT_QUEUE_STATUSES = ["open", "closed"] as const;
export const REPORT_PRIORITIES = ["low", "medium", "high"] as const;

export type ReportTicketStatus = (typeof REPORT_TICKET_STATUSES)[number];
export type ReportQueueStatus = (typeof REPORT_QUEUE_STATUSES)[number];
export type ReportPriority = (typeof REPORT_PRIORITIES)[number];

export interface ReportFilters {
  startDate?: string;
  endDate?: string;
  serviceId?: string;
  customerLastName?: string;
  ticketStatus?: ReportTicketStatus;
  queueStatus?: ReportQueueStatus;
  priority?: ReportPriority;
}

interface CustomerReportRow {
  userId: string;
  customerName: string;
  customerEmail: string;
  participations: CustomerParticipation[];
  totalVisits: number;
  servedCount: number;
  cancelledCount: number;
}

type CustomerReportAggregate = Omit<CustomerReportRow, "participations">;

interface CustomerParticipation {
  date: string;
  serviceName: string;
}

interface CustomerParticipationRow extends CustomerParticipation {
  userId: string;
  customerName: string;
  customerEmail: string;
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
      conditions.push("qe.date >= ?");
      values.push(filters.startDate);
    }

    if (filters.endDate) {
      conditions.push("qe.date <= ?");
      values.push(filters.endDate);
    }

    if (filters.serviceId) {
      conditions.push("qe.service_id = ?");
      values.push(filters.serviceId);
    }

    if (filters.customerLastName) {
      conditions.push(`(
        trim(qe.customer_name) = ? COLLATE NOCASE
        OR (
          substr(trim(qe.customer_name), -length(?)) = ? COLLATE NOCASE
          AND substr(trim(qe.customer_name), -length(?) - 1, 1) = ' '
        )
      )`);
      values.push(
        filters.customerLastName,
        filters.customerLastName,
        filters.customerLastName,
        filters.customerLastName,
      );
    }

    if (filters.ticketStatus) {
      conditions.push("qe.status = ?");
      values.push(filters.ticketStatus);
    }

    if (filters.queueStatus) {
      conditions.push(
        "qe.queue_id IN (SELECT id FROM queues WHERE status = ?)",
      );
      values.push(filters.queueStatus);
    }

    if (filters.priority) {
      conditions.push("qe.priority = ?");
      values.push(filters.priority);
    }

    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const customerAggregates = this.database
      .prepare(
        `
      SELECT
        user_id AS userId,
        customer_name AS customerName,
        customer_email AS customerEmail,
        COUNT(*) AS totalVisits,
        SUM(CASE WHEN qe.status = 'served' THEN 1 ELSE 0 END)
          AS servedCount,
        SUM(CASE WHEN qe.status = 'cancelled' THEN 1 ELSE 0 END)
          AS cancelledCount
      FROM queue_entries qe
      ${where}
      GROUP BY qe.user_id, qe.customer_name, qe.customer_email
      ORDER BY qe.customer_name
    `,
      )
      .all(...values) as unknown as CustomerReportAggregate[];

    const participationRows = this.database
      .prepare(
        `
      SELECT
        qe.user_id AS userId,
        qe.customer_name AS customerName,
        qe.customer_email AS customerEmail,
        qe.date AS date,
        s.name AS serviceName
      FROM queue_entries qe
      JOIN services s ON s.id = qe.service_id
      ${where}
      GROUP BY qe.user_id, qe.customer_name, qe.customer_email, qe.date, s.id
      ORDER BY qe.date, s.name
    `,
      )
      .all(...values) as unknown as CustomerParticipationRow[];
    const participationsByCustomer = new Map<string, CustomerParticipation[]>();
    for (const participation of participationRows) {
      const customerKey = JSON.stringify([
        participation.userId,
        participation.customerName,
        participation.customerEmail,
      ]);
      const participations = participationsByCustomer.get(customerKey) ?? [];
      participations.push({
        date: participation.date,
        serviceName: participation.serviceName,
      });
      participationsByCustomer.set(customerKey, participations);
    }

    const customers: CustomerReportRow[] = customerAggregates.map(
      (customer) => {
        const customerKey = JSON.stringify([
          customer.userId,
          customer.customerName,
          customer.customerEmail,
        ]);
        return {
          ...customer,
          participations: participationsByCustomer.get(customerKey) ?? [],
        };
      },
    );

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
        COUNT(qe.id) AS totalEntries,
        SUM(CASE WHEN qe.status = 'served' THEN 1 ELSE 0 END)
          AS usersServed,
        SUM(CASE WHEN qe.status IN ('waiting', 'almost_ready')
          THEN 1 ELSE 0 END) AS currentlyWaiting,
        ROUND(AVG(
          CASE WHEN qe.status = 'served'
          THEN qe.estimated_wait_minutes END
        ), 2) AS averageWaitMinutes
      FROM queue_entries qe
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
      "REPORT FILTERS",
      `Start Date,${escape(filters.startDate ?? "All")}`,
      `End Date,${escape(filters.endDate ?? "All")}`,
      `Service ID,${escape(filters.serviceId ?? "All")}`,
      `Customer Last Name,${escape(filters.customerLastName ?? "All")}`,
      `Ticket Status,${escape(filters.ticketStatus ?? "All")}`,
      `Queue Status,${escape(filters.queueStatus ?? "All")}`,
      `Queue Priority,${escape(filters.priority ?? "All")}`,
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
      "User ID,Customer Name,Email,Participation Date and Service,Total Visits,Served,Cancelled",
      ...report.customers.map((customer) =>
        [
          customer.userId,
          customer.customerName,
          customer.customerEmail,
          customer.participations
            .map(({ date, serviceName }) => `${date} - ${serviceName}`)
            .join("; "),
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
