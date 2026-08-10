import { beforeAll, describe, expect, it } from "vitest";
import { authGet, login } from "./helpers";

let token: string;
beforeAll(async () => {
  ({ token } = await login());
});

/**
 * Fixture ledger (tests/globalSetup.ts), live rows only:
 *   id 1  patient 100  2026-03-01  debit 1500  credit 1500
 *   id 2  patient 100  2026-03-01  debit 2500  credit 1000
 *   id 3  patient 101  2026-03-02  debit 3000  credit 3000
 *   id 4  patient 101  2026-04-15  debit 8000  credit 8000
 *   id 5  patient 102  2026-03-01  debit  999  credit  999   <- soft-deleted
 */
describe("GET /api/reports/income", () => {
  it("groups by day and excludes soft-deleted rows", async () => {
    const res = await authGet(
      "/api/reports/income?from=2026-03-01&to=2026-03-31&groupBy=day",
      token,
    );
    expect(res.status).toBe(200);

    const byPeriod = Object.fromEntries(
      res.body.data.map((r: { period: string }) => [r.period, r]),
    );

    // 1500 + 2500 charged, 1500 + 1000 collected. The 999 row is deleted and
    // must not appear anywhere in these totals.
    expect(byPeriod["2026-03-01"].charged).toBe(4000);
    expect(byPeriod["2026-03-01"].collected).toBe(2500);
    expect(byPeriod["2026-03-01"].entries).toBe(2);

    expect(byPeriod["2026-03-02"].charged).toBe(3000);
    expect(byPeriod["2026-03-02"].collected).toBe(3000);

    expect(res.body.meta.totalCharged).toBe(7000);
    expect(res.body.meta.totalCollected).toBe(5500);
  });

  it("groups by month", async () => {
    const res = await authGet(
      "/api/reports/income?from=2026-01-01&to=2026-12-31&groupBy=month",
      token,
    );
    const march = res.body.data.find((r: { period: string }) => r.period === "2026-03");
    const april = res.body.data.find((r: { period: string }) => r.period === "2026-04");

    expect(march.charged).toBe(7000);
    expect(march.collected).toBe(5500);
    expect(april.charged).toBe(8000);
    expect(res.body.meta.totalCharged).toBe(15000);
  });

  it("returns money as numbers, not DECIMAL strings", async () => {
    const res = await authGet(
      "/api/reports/income?from=2026-03-01&to=2026-03-01&groupBy=day",
      token,
    );
    expect(typeof res.body.data[0].charged).toBe("number");
  });

  it("rejects a reversed date range", async () => {
    const res = await authGet(
      "/api/reports/income?from=2026-12-31&to=2026-01-01",
      token,
    );
    expect(res.status).toBe(400);
    expect(res.body.data).toBeNull();
  });

  it("rejects a malformed date", async () => {
    const res = await authGet("/api/reports/income?from=March&to=2026-01-01", token);
    expect(res.status).toBe(400);
  });
});

describe("GET /api/reports/outstanding", () => {
  it("lists only patients whose latest balance is above zero", async () => {
    const res = await authGet("/api/reports/outstanding", token);
    expect(res.status).toBe(200);

    const ids = res.body.data.map((r: { patient_id: number }) => r.patient_id);
    expect(ids).toContain(100); // latest row leaves 1500 owing
    expect(ids).not.toContain(101); // fully settled

    const row = res.body.data.find((r: { patient_id: number }) => r.patient_id === 100);
    expect(row.outstanding).toBe(1500);
    expect(row.charged).toBe(4000);
    expect(row.paid).toBe(2500);

    // The basis is stated, because the legacy ledger supports more than one
    // reading of "outstanding" and the clinic has not confirmed which it means.
    expect(res.body.meta.basis).toBeTruthy();
  });
});

describe("GET /api/patients/:id/statement", () => {
  it("returns the ledger with both readings of the balance", async () => {
    const res = await authGet("/api/patients/100/statement", token);
    expect(res.status).toBe(200);
    expect(res.body.data.patient.id).toBe(100);
    expect(res.body.data.lines).toHaveLength(2);
    expect(res.body.data.totals.charged).toBe(4000);
    expect(res.body.data.totals.paid).toBe(2500);
    expect(res.body.data.totals.balanceFromLedger).toBe(1500);
    expect(res.body.data.totals.latestRecordedBalance).toBe(1500);
  });

  it("404s for an unknown patient", async () => {
    expect((await authGet("/api/patients/999999/statement", token)).status).toBe(404);
  });
});

describe("GET /api/reports/new-patients", () => {
  it("buckets registrations by month", async () => {
    const res = await authGet(
      "/api/reports/new-patients?from=2024-01-01&to=2024-12-31",
      token,
    );
    expect(res.status).toBe(200);
    expect(res.body.meta.groupBy).toBe("month");
    // Fixtures: 2024-01, 2024-02, 2024-03 — one active patient each.
    expect(res.body.meta.total).toBe(3);
  });
});

describe("GET /api/dashboard", () => {
  it("returns the overview counters", async () => {
    const res = await authGet("/api/dashboard", token);
    expect(res.status).toBe(200);
    expect(res.body.data.activePatients).toBeGreaterThanOrEqual(4);
    expect(typeof res.body.data.todaysIncome.collected).toBe("number");
    expect(Array.isArray(res.body.data.recentTreatments)).toBe(true);
  });
});
