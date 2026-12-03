import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadReportCsv, getReport } from "./reportApi";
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
    const report = {
      generatedAt: "2026-12-03T12:00:00.000Z",
      filters: {
        startDate: "2026-12-01",
        endDate: "2026-12-03",
        serviceId: "service-1",
      },
      customers: [],
      services: [],
      statistics: null,
    };
    const calls = mockFetch(() =>
      jsonResponse({ success: true, data: report }),
    );

    await expect(getReport(report.filters)).resolves.toEqual(report);
    expect(calls[0].url).toMatch(
      /\/reports\?startDate=2026-12-01&endDate=2026-12-03&serviceId=service-1$/,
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
