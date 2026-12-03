import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { FormEvent } from "react";
import {
  downloadReportCsv,
  getReport,
  type Report,
  type ReportFilters,
} from "../services/reportApi";
import { describeApiError } from "../services/apiClient";
import "../styles/admin-dashboard.css";

function AdminReports() {
  const [report, setReport] = useState<Report | null>(null);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [appliedFilters, setAppliedFilters] = useState<ReportFilters>({});
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  async function loadReport(filters: ReportFilters) {
    setLoading(true);
    setError("");

    try {
      setReport(await getReport(filters));
      setAppliedFilters(filters);
    } catch (requestError) {
      setError(
        describeApiError(requestError, "Unable to load the report right now."),
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;

    getReport({})
      .then((initialReport) => {
        if (cancelled) return;
        setReport(initialReport);
        setAppliedFilters({});
      })
      .catch((requestError: unknown) => {
        if (cancelled) return;
        setError(
          describeApiError(
            requestError,
            "Unable to load the report right now.",
          ),
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  function handleGenerate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (startDate && endDate && startDate > endDate) {
      setError("Start date must not be after end date.");
      return;
    }

    const filters: ReportFilters = {};
    if (startDate) filters.startDate = startDate;
    if (endDate) filters.endDate = endDate;
    if (serviceId) filters.serviceId = serviceId;
    void loadReport(filters);
  }

  async function handleExport() {
    setExporting(true);
    setError("");

    try {
      const csv = await downloadReportCsv(appliedFilters);
      const url = URL.createObjectURL(csv);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "queuesmart-report.csv";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (requestError) {
      setError(
        describeApiError(
          requestError,
          "Unable to export the report right now.",
        ),
      );
    } finally {
      setExporting(false);
    }
  }

  const statistics = report?.statistics;

  return (
    <main className="admin-dashboard admin-reports">
      <header className="admin-header">
        <div className="admin-title-group">
          <h1>Reports</h1>
          <p>Review queue participation and service activity.</p>
        </div>
        <div className="admin-header-actions">
          <Link to="/admin" className="admin-btn admin-btn-secondary">
            Back to Dashboard
          </Link>
          <button
            type="button"
            className="admin-btn admin-btn-primary"
            onClick={handleExport}
            disabled={!report || loading || exporting}
          >
            {exporting ? "Exporting..." : "Export CSV"}
          </button>
        </div>
      </header>

      <form className="admin-report-filters" onSubmit={handleGenerate}>
        <label className="admin-report-field">
          <span>From</span>
          <input
            type="date"
            className="admin-filter-select"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
          />
        </label>
        <label className="admin-report-field">
          <span>To</span>
          <input
            type="date"
            className="admin-filter-select"
            value={endDate}
            onChange={(event) => setEndDate(event.target.value)}
          />
        </label>
        <label className="admin-report-field admin-report-field--service">
          <span>Service</span>
          <select
            className="admin-filter-select"
            value={serviceId}
            onChange={(event) => setServiceId(event.target.value)}
          >
            <option value="">All services</option>
            {report?.services.map((service) => (
              <option key={service.serviceId} value={service.serviceId}>
                {service.serviceName}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="admin-btn admin-btn-primary"
          disabled={loading}
        >
          {loading ? "Generating..." : "Generate Report"}
        </button>
      </form>

      {error && (
        <div className="admin-alert" role="alert">
          {error}
        </div>
      )}

      {loading && !report ? (
        <div className="admin-empty-waitlist" role="status">
          Loading report...
        </div>
      ) : report ? (
        <>
          <div className="admin-report-meta">
            <span>
              Generated {new Date(report.generatedAt).toLocaleString()}
            </span>
            <span>
              {appliedFilters.startDate || appliedFilters.endDate
                ? `${appliedFilters.startDate || "Any date"} – ${appliedFilters.endDate || "Any date"}`
                : "All dates"}
              {appliedFilters.serviceId
                ? ` · ${report.services.find((item) => item.serviceId === appliedFilters.serviceId)?.serviceName ?? "Selected service"}`
                : " · All services"}
            </span>
          </div>

          <section className="admin-stats-grid" aria-label="Queue statistics">
            <article className="admin-stat-card">
              <span className="admin-stat-label">Total Entries</span>
              <span className="admin-stat-value">
                {statistics?.totalEntries ?? 0}
              </span>
              <span className="admin-stat-subtext">Queue participation</span>
            </article>
            <article className="admin-stat-card">
              <span className="admin-stat-label">Users Served</span>
              <span className="admin-stat-value">
                {statistics?.usersServed ?? 0}
              </span>
              <span className="admin-stat-subtext">Completed visits</span>
            </article>
            <article className="admin-stat-card">
              <span className="admin-stat-label">Currently Waiting</span>
              <span className="admin-stat-value">
                {statistics?.currentlyWaiting ?? 0}
              </span>
              <span className="admin-stat-subtext">
                Waiting or almost ready
              </span>
            </article>
            <article className="admin-stat-card">
              <span className="admin-stat-label">Average Wait</span>
              <span className="admin-stat-value">
                {statistics?.averageWaitMinutes ?? 0}
                <span className="admin-report-unit"> min</span>
              </span>
              <span className="admin-stat-subtext">For users served</span>
            </article>
          </section>

          <section className="admin-section">
            <div className="admin-section-header">
              <h2 className="admin-section-title">Customer Participation</h2>
              <span className="admin-badge-count">
                {report.customers.length} Customers
              </span>
            </div>
            <div className="admin-service-waitlist-card">
              {report.customers.length === 0 ? (
                <div className="admin-empty-waitlist">
                  No customer participation found for these filters.
                </div>
              ) : (
                <div className="admin-table-wrapper">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Customer</th>
                        <th>Total Visits</th>
                        <th>Served</th>
                        <th>Cancelled</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.customers.map((customer) => (
                        <tr key={customer.userId}>
                          <td>
                            <div className="admin-customer-cell">
                              <span className="admin-customer-name">
                                {customer.customerName}
                              </span>
                              <span className="admin-customer-email">
                                {customer.customerEmail}
                              </span>
                            </div>
                          </td>
                          <td>{customer.totalVisits}</td>
                          <td>{customer.servedCount}</td>
                          <td>{customer.cancelledCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>

          <section className="admin-section">
            <div className="admin-section-header">
              <h2 className="admin-section-title">Service Activity</h2>
              <span className="admin-badge-count">
                {report.services.length} Services
              </span>
            </div>
            {report.services.length === 0 ? (
              <div className="admin-empty-waitlist">
                No services are available for this report.
              </div>
            ) : (
              <div className="admin-service-waitlist-card">
                <div className="admin-table-wrapper">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Service</th>
                        <th>Availability</th>
                        <th>Expected Duration</th>
                        <th>Priority</th>
                        <th>Total Entries</th>
                        <th>Served</th>
                        <th>Waiting</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.services.map((service) => (
                        <tr key={service.serviceId}>
                          <td>
                            <div className="admin-customer-cell">
                              <span className="admin-customer-name">
                                {service.serviceName}
                              </span>
                              <span className="admin-customer-email">
                                {service.description}
                              </span>
                            </div>
                          </td>
                          <td>
                            <span
                              className={`admin-pill ${
                                service.isAvailable === 1
                                  ? "admin-pill-available"
                                  : "admin-pill-paused"
                              }`}
                            >
                              {service.isAvailable === 1
                                ? "Available"
                                : "Paused"}
                            </span>
                          </td>
                          <td>{service.expectedDuration} min</td>
                          <td className="admin-report-capitalize">
                            {service.priority}
                          </td>
                          <td>{service.totalEntries}</td>
                          <td>{service.servedCount ?? 0}</td>
                          <td>{service.waitingCount ?? 0}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </>
      ) : null}
    </main>
  );
}

export default AdminReports;
