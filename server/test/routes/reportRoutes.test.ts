import assert from "node:assert/strict";
import { before, beforeEach, describe, it } from "node:test";
import { DatabaseSync } from "node:sqlite";
import express from "express";
import request from "supertest";

import { config } from "../../src/config/env";
import { runMigrations } from "../../src/db/migrate";
import { migrations } from "../../src/db/migrations";
import { errorHandler } from "../../src/middleware/errorHandler";
import { insertUser } from "../../src/models/userStore";
import { createReportRoutes } from "../../src/routes/reportRoutes";
import { ReportService } from "../../src/services/reportService";
import type { UserRole } from "../../src/types/auth";
import { issueToken } from "../../src/utils/token";

const users: { id: string; role: UserRole }[] = [
  { id: "report-user", role: "user" },
  { id: "report-staff", role: "staff" },
  { id: "report-admin", role: "admin" },
];

before(() => {
  for (const user of users) {
    insertUser({
      id: user.id,
      firstName: "Report",
      lastName: "Test",
      email: `${user.id}@example.com`,
      password: "password123",
      role: user.role,
    });
  }
});

function actingAs(id: string, role: UserRole) {
  const { token } = issueToken(
    id,
    role,
    null,
    config.jwtSecret,
    config.tokenTtlSeconds,
    0,
  );

  return { Authorization: `Bearer ${token}` };
}

function buildApp(database: DatabaseSync) {
  const app = express();

  app.use("/api/reports", createReportRoutes(new ReportService(database)));

  app.use(errorHandler);
  return app;
}

let database: DatabaseSync;
let app: ReturnType<typeof buildApp>;

beforeEach(() => {
  if (database) {
    database.close();
  }

  database = new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys = ON");
  runMigrations(database, migrations);

  database
    .prepare(
      `
    INSERT INTO services
      (id, name, description, expected_duration, priority, is_available)
    VALUES (?, ?, ?, ?, ?, ?)
  `,
    )
    .run(
      "report-service",
      "Admissions",
      "Admissions services",
      15,
      "medium",
      1,
    );

  app = buildApp(database);
});

describe("Reporting API authentication", () => {
  it("requires authentication for JSON reports", async () => {
    const response = await request(app).get("/api/reports");

    assert.equal(response.status, 401);
  });

  it("requires authentication for CSV reports", async () => {
    const response = await request(app).get("/api/reports/csv");

    assert.equal(response.status, 401);
  });

  it("rejects regular users", async () => {
    const response = await request(app)
      .get("/api/reports")
      .set(actingAs("report-user", "user"));

    assert.equal(response.status, 403);
  });

  it("rejects staff members", async () => {
    const response = await request(app)
      .get("/api/reports")
      .set(actingAs("report-staff", "staff"));

    assert.equal(response.status, 403);
  });
});

describe("Reporting API endpoints", () => {
  it("returns a JSON report for administrators", async () => {
    const response = await request(app)
      .get("/api/reports")
      .set(actingAs("report-admin", "admin"));

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.ok(response.body.data.generatedAt);
    assert.deepEqual(response.body.data.filters, {});
    assert.deepEqual(response.body.data.customers, []);
    assert.equal(response.body.data.services.length, 1);
    assert.equal(response.body.data.services[0].serviceName, "Admissions");
    assert.equal(response.body.data.statistics.totalEntries, 0);
  });

  it("returns CSV downloads for administrators", async () => {
    const response = await request(app)
      .get("/api/reports/csv")
      .set(actingAs("report-admin", "admin"));

    assert.equal(response.status, 200);
    assert.match(response.headers["content-type"] ?? "", /text\/csv/);
    assert.match(
      response.headers["content-disposition"] ?? "",
      /queuesmart-report\.csv/,
    );
    assert.match(response.text, /QUEUESMART REPORT/);
  });
});

describe("Reporting API validation", () => {
  it("accepts valid date and service filters", async () => {
    const response = await request(app)
      .get("/api/reports")
      .query({
        startDate: "2026-12-01",
        endDate: "2026-12-02",
        serviceId: "report-service",
        customerLastName: " Test ",
        ticketStatus: "waiting",
        queueStatus: "open",
        priority: "high",
      })
      .set(actingAs("report-admin", "admin"));

    assert.equal(response.status, 200);
    assert.deepEqual(response.body.data.filters, {
      startDate: "2026-12-01",
      endDate: "2026-12-02",
      serviceId: "report-service",
      customerLastName: "Test",
      ticketStatus: "waiting",
      queueStatus: "open",
      priority: "high",
    });
  });

  it("rejects invalid start dates", async () => {
    const response = await request(app)
      .get("/api/reports")
      .query({ startDate: "12-01-2026" })
      .set(actingAs("report-admin", "admin"));

    assert.equal(response.status, 400);
  });

  it("rejects invalid end dates", async () => {
    const response = await request(app)
      .get("/api/reports")
      .query({ endDate: "invalid" })
      .set(actingAs("report-admin", "admin"));

    assert.equal(response.status, 400);
  });

  it("rejects empty service IDs", async () => {
    const response = await request(app)
      .get("/api/reports")
      .query({ serviceId: " " })
      .set(actingAs("report-admin", "admin"));

    assert.equal(response.status, 400);
  });

  it("rejects invalid customer, status, and priority filters", async () => {
    const headers = actingAs("report-admin", "admin");
    const invalidFilters = [
      { customerLastName: " " },
      { ticketStatus: "queued" },
      { queueStatus: "paused" },
      { priority: "urgent" },
    ];

    for (const filters of invalidFilters) {
      const response = await request(app)
        .get("/api/reports")
        .query(filters)
        .set(headers);

      assert.equal(response.status, 400);
    }
  });

  it("rejects non-string service IDs", async () => {
    const response = await request(app)
      .get("/api/reports")
      .query({ serviceId: ["one", "two"] })
      .set(actingAs("report-admin", "admin"));

    assert.equal(response.status, 400);
  });

  it("rejects start dates after end dates", async () => {
    const response = await request(app)
      .get("/api/reports")
      .query({
        startDate: "2026-12-03",
        endDate: "2026-12-01",
      })
      .set(actingAs("report-admin", "admin"));

    assert.equal(response.status, 400);
  });

  it("applies filters to CSV downloads", async () => {
    const response = await request(app)
      .get("/api/reports/csv")
      .query({ startDate: "2026-12-01" })
      .set(actingAs("report-admin", "admin"));

    assert.equal(response.status, 200);
    assert.match(response.text, /QUEUE STATISTICS/);
  });
});
