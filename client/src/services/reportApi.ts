import { apiGet, apiGetBlob } from "./apiClient";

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

export interface CustomerReportRow {
  userId: string;
  customerName: string;
  customerEmail: string;
  participations: {
    date: string;
    serviceName: string;
  }[];
  totalVisits: number;
  servedCount: number;
  cancelledCount: number;
}

export interface ServiceReportRow {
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

export interface ReportStatistics {
  totalEntries: number;
  usersServed: number | null;
  currentlyWaiting: number | null;
  averageWaitMinutes: number | null;
}

export interface Report {
  generatedAt: string;
  filters: ReportFilters;
  customers: CustomerReportRow[];
  services: ServiceReportRow[];
  statistics: ReportStatistics | null;
}

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
}

function reportQuery(filters: ReportFilters): string {
  const query = new URLSearchParams();
  if (filters.startDate) query.set("startDate", filters.startDate);
  if (filters.endDate) query.set("endDate", filters.endDate);
  if (filters.serviceId) query.set("serviceId", filters.serviceId);
  if (filters.customerLastName) {
    query.set("customerLastName", filters.customerLastName);
  }
  if (filters.ticketStatus) query.set("ticketStatus", filters.ticketStatus);
  if (filters.queueStatus) query.set("queueStatus", filters.queueStatus);
  if (filters.priority) query.set("priority", filters.priority);

  const encoded = query.toString();
  return encoded ? `?${encoded}` : "";
}

export async function getReport(filters: ReportFilters = {}): Promise<Report> {
  const envelope = await apiGet<ApiEnvelope<Report>>(
    `reports${reportQuery(filters)}`,
  );
  if (!envelope.success) {
    throw new Error("The report could not be generated.");
  }
  return envelope.data;
}

export function downloadReportCsv(filters: ReportFilters = {}): Promise<Blob> {
  return apiGetBlob(`reports/csv${reportQuery(filters)}`);
}
