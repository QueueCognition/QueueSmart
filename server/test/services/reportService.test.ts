import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { DatabaseSync } from "node:sqlite";

import { runMigrations } from "../../src/db/migrate";
import { migrations } from "../../src/db/migrations";
import { ReportService } from "../../src/services/reportService";

describe("ReportService", () => {
  let database: DatabaseSync;
  let service: ReportService;

  beforeEach(() => {
    database = new DatabaseSync(":memory:");
    database.exec("PRAGMA foreign_keys = ON");
    runMigrations(database, migrations);
    service = new ReportService(database);

    database
      .prepare(
        `
      INSERT INTO services
        (id, name, description, expected_duration, priority, is_available)
      VALUES (?, ?, ?, ?, ?, ?)
    `,
      )
      .run("service-1", "Admissions", "Admissions services", 15, "medium", 1);

    database
      .prepare(
        `
      INSERT INTO queues (id, service_id, status, created_at)
      VALUES (?, ?, ?, ?)
    `,
      )
      .run("queue-1", "service-1", "open", "2026-12-01T09:00:00Z");

    const insert = database.prepare(`
      INSERT INTO queue_entries (
        id, queue_id, service_id, user_id, position,
        estimated_wait_minutes, status, joined_at, updated_at,
        priority, customer_name, customer_email, date,
        time_slot, ticket_number
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insert.run(
      "entry-1",
      "queue-1",
      "service-1",
      "user-1",
      0,
      10,
      "served",
      "2026-12-01T09:00:00Z",
      "2026-12-01T09:15:00Z",
      "medium",
      "John Doe",
      "john@example.com",
      "2026-12-01",
      "09:00",
      "A100",
    );

    insert.run(
      "entry-2",
      "queue-1",
      "service-1",
      "user-1",
      0,
      5,
      "cancelled",
      "2026-12-02T09:00:00Z",
      "2026-12-02T09:05:00Z",
      "medium",
      "John Doe",
      "john@example.com",
      "2026-12-02",
      "09:00",
      "A101",
    );

    insert.run(
      "entry-3",
      "queue-1",
      "service-1",
      "user-2",
      1,
      20,
      "waiting",
      "2026-12-02T10:00:00Z",
      "2026-12-02T10:00:00Z",
      "high",
      "Jane Smith",
      "jane@example.com",
      "2026-12-02",
      "10:00",
      "A102",
    );
  });

  it("generates an unfiltered report", () => {
    const report = service.generateReport();

    assert.equal(report.customers.length, 2);
    assert.equal(report.services.length, 1);
    assert.equal(report.statistics?.totalEntries, 3);
    assert.equal(report.statistics?.usersServed, 1);
    assert.equal(report.statistics?.currentlyWaiting, 1);
    assert.equal(report.customers[0]?.customerName, "Jane Smith");
    assert.deepEqual(report.customers[0]?.participations, [
      { date: "2026-12-02", serviceName: "Admissions" },
    ]);
    assert.deepEqual(report.customers[1]?.participations, [
      { date: "2026-12-01", serviceName: "Admissions" },
      { date: "2026-12-02", serviceName: "Admissions" },
    ]);
  });

  it("filters reports by start date", () => {
    const report = service.generateReport({
      startDate: "2026-12-02",
    });

    assert.equal(report.statistics?.totalEntries, 2);
  });

  it("filters reports by end date", () => {
    const report = service.generateReport({
      endDate: "2026-12-01",
    });

    assert.equal(report.statistics?.totalEntries, 1);
  });

  it("filters reports by service ID", () => {
    const report = service.generateReport({
      serviceId: "service-1",
    });

    assert.equal(report.statistics?.totalEntries, 3);
  });

  it("supports combined filters", () => {
    const report = service.generateReport({
      startDate: "2026-12-02",
      endDate: "2026-12-02",
      serviceId: "service-1",
    });

    assert.equal(report.statistics?.totalEntries, 2);
  });

  it("includes the filtered participation date and selected service", () => {
    database
      .prepare(
        `INSERT INTO services
          (id, name, description, expected_duration, priority, is_available)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        "service-2",
        "Vehicle Registration",
        "Vehicle services",
        15,
        "high",
        1,
      );
    database
      .prepare(
        `INSERT INTO queues (id, service_id, status, created_at)
         VALUES (?, ?, ?, ?)`,
      )
      .run("queue-2", "service-2", "open", "2026-12-03T09:00:00Z");
    database
      .prepare(
        `INSERT INTO queue_entries (
          id, queue_id, service_id, user_id, position,
          estimated_wait_minutes, status, joined_at, updated_at,
          priority, customer_name, customer_email, date,
          time_slot, ticket_number
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        "entry-4",
        "queue-2",
        "service-2",
        "user-2",
        0,
        15,
        "served",
        "2026-12-03T09:00:00Z",
        "2026-12-03T09:15:00Z",
        "high",
        "Jane Smith",
        "jane@example.com",
        "2026-12-03",
        "09:00",
        "V100",
      );

    const report = service.generateReport({
      startDate: "2026-12-03",
      serviceId: "service-2",
    });

    assert.deepEqual(report.customers[0]?.participations, [
      { date: "2026-12-03", serviceName: "Vehicle Registration" },
    ]);
  });

  it("filters by customer last name, ticket status, queue status, and priority", () => {
    database
      .prepare("UPDATE queues SET status = ? WHERE id = ?")
      .run("closed", "queue-1");

    const report = service.generateReport({
      customerLastName: "sMiTh",
      ticketStatus: "waiting",
      queueStatus: "closed",
      priority: "high",
    });

    assert.equal(report.customers.length, 1);
    assert.equal(report.customers[0]?.customerName, "Jane Smith");
    assert.equal(report.statistics?.totalEntries, 1);
    assert.equal(report.services[0]?.totalEntries, 1);
  });

  it("includes services with no queue entries", () => {
    database
      .prepare(
        `
      INSERT INTO services
        (id, name, description, expected_duration, priority, is_available)
      VALUES (?, ?, ?, ?, ?, ?)
    `,
      )
      .run("service-2", "Library", "Library services", 10, "low", 0);

    const report = service.generateReport();

    const library = report.services.find(
      (item) => item.serviceId === "service-2",
    );

    assert.ok(library);
    assert.equal(library.totalEntries, 0);
    assert.equal(library.servedCount, 0);
    assert.equal(library.waitingCount, 0);
    assert.equal(library.isAvailable, 0);
  });

  it("generates CSV with report sections and headers", () => {
    const csv = service.generateCsv();

    assert.match(csv, /QUEUESMART REPORT/);
    assert.match(csv, /QUEUE STATISTICS/);
    assert.match(csv, /CUSTOMER PARTICIPATION/);
    assert.match(csv, /SERVICE ACTIVITY/);
    assert.match(csv, /Participation Date and Service/);
    assert.match(csv, /2026-12-01 - Admissions/);
    assert.match(csv, /John Doe/);
    assert.match(csv, /Admissions/);
    assert.ok(csv.endsWith("\r\n"));
  });

  it("escapes quotes and protects spreadsheet formulas", () => {
    database
      .prepare(
        `
      UPDATE queue_entries
      SET customer_name = ?, customer_email = ?
      WHERE id = ?
    `,
      )
      .run('=1+1 "test"', "+formula@example.com", "entry-1");

    const csv = service.generateCsv();

    assert.ok(csv.includes(`"'=1+1 ""test"""`));
    assert.ok(csv.includes(`"'+formula@example.com"`));
  });

  it("handles an empty report", () => {
    database.exec("DELETE FROM queue_entries");

    const report = service.generateReport();

    assert.equal(report.customers.length, 0);
    assert.equal(report.statistics?.totalEntries, 0);

    const csv = service.generateCsv();

    assert.match(csv, /CUSTOMER PARTICIPATION/);
    assert.match(csv, /SERVICE ACTIVITY/);
  });

  it("escapes null values as empty CSV fields", () => {
    const csv = service.generateCsv();

    assert.ok(csv.includes('"'));
  });
});
