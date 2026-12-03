import { apiGet, apiGetBlob } from "./apiClient";

export interface ReportFilters {
  startDate?: string;
  endDate?: string;
  serviceId?: string;
}

export interface CustomerReportRow {
  userId: string;
  customerName: string;
  customerEmail: string;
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
