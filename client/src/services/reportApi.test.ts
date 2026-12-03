import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadReportCsv, getReport, type ReportFilters } from "./reportApi";
import { jsonResponse, mockFetch } from "../test/fetchMock";

describe("reportApi", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("requests JSON reports with the selected filters", async () => {
    const filters: ReportFilters = {
      startDate: "2026-12-01",
      endDate: "2026-12-03",
      serviceId: "service-1",
      customerLastName: "Smith",
      ticketStatus: "waiting",
      queueStatus: "open",
      priority: "high",
    };
    const report = {
      generatedAt: "2026-12-03T12:00:00.000Z",
      filters,
      customers: [],
      services: [],
      statistics: null,
    };
    const calls = mockFetch(() =>
      jsonResponse({ success: true, data: report }),
    );

    await expect(getReport(filters)).resolves.toEqual(report);
    expect(calls[0].url).toMatch(
      /\/reports\?startDate=2026-12-01&endDate=2026-12-03&serviceId=service-1&customerLastName=Smith&ticketStatus=waiting&queueStatus=open&priority=high$/,
    );
  });

  it("downloads CSV using the selected report filters", async () => {
    const calls = mockFetch(
      () =>
        new Response("QUEUESMART REPORT", {
          headers: { "Content-Type": "text/csv" },
        }),
    );

    const blob = await downloadReportCsv({
      startDate: "2026-12-01",
      serviceId: "service 1",
    });

    expect(await blob.text()).toBe("QUEUESMART REPORT");
    expect(calls[0].url).toMatch(
      /\/reports\/csv\?startDate=2026-12-01&serviceId=service\+1$/,
    );
  });
});
