import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../src/app";
import { authGet, login } from "./helpers";

let token: string;
beforeAll(async () => {
  ({ token } = await login());
});

const auth = () => `Bearer ${token}`;

describe("GET /api/patients", () => {
  it("paginates and reports totals in meta", async () => {
    const res = await authGet("/api/patients?page=1&limit=2", token);
    expect(res.status).toBe(200);
    expect(res.body.error).toBeNull();
    expect(res.body.data).toHaveLength(2);
    expect(res.body.meta.page).toBe(1);
    expect(res.body.meta.limit).toBe(2);
    expect(res.body.meta.total).toBeGreaterThanOrEqual(4);
    expect(res.body.meta.totalPages).toBeGreaterThanOrEqual(2);
  });

  /**
   * Newest first by default. Sorting by name ascending puts 259 legacy junk
   * rows (".00", "0", "00", "Xx") ahead of the first real surname, so the
   * clinic's patients page would open on a screen of garbage.
   */
  it("defaults to newest-registered first", async () => {
    const res = await authGet("/api/patients?limit=3", token);
    expect(res.status).toBe(200);
    const ids = res.body.data.map((p: { id: number }) => p.id);
    // Fixture created_at: 103 (2025-01) > 102 (2024-03) > 101 (2024-02) > 100.
    expect(ids[0]).toBe(103);

    const dates = res.body.data.map((p: { created_at: string }) =>
      new Date(p.created_at).getTime(),
    );
    expect(dates).toEqual([...dates].sort((a, b) => b - a));
  });

  it("still supports sort=name", async () => {
    const res = await authGet("/api/patients?limit=100&sort=name", token);
    expect(res.status).toBe(200);
    const names = res.body.data.map((p: { lastname: string }) => p.lastname);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(names[0]).toBe("Bagallon");
  });

  /**
   * Two independent defences: z.enum at the controller and the resolveSort
   * whitelist in the model. ORDER BY cannot be parameterised, so neither is
   * redundant.
   */
  it("rejects an unknown sort instead of interpolating it into SQL", async () => {
    const res = await authGet(
      "/api/patients?limit=2&sort=" + encodeURIComponent("id; DROP TABLE patients--"),
      token,
    );
    expect(res.status).toBe(400);
    expect(res.body.data).toBeNull();

    // And the table is obviously still there.
    expect((await authGet("/api/patients?limit=1", token)).status).toBe(200);
  });

  it("caps limit so a caller cannot ask for all 14k rows", async () => {
    const res = await authGet("/api/patients?limit=5000", token);
    expect(res.status).toBe(400);
    expect(res.body.data).toBeNull();
  });

  it("excludes soft-deleted patients by default", async () => {
    const res = await authGet("/api/patients?limit=100", token);
    const ids = res.body.data.map((p: { id: number }) => p.id);
    expect(ids).not.toContain(104);
  });

  it("includes soft-deleted patients with includeDeleted=1", async () => {
    const res = await authGet("/api/patients?limit=100&includeDeleted=1", token);
    const ids = res.body.data.map((p: { id: number }) => p.id);
    expect(ids).toContain(104);
  });

  describe("search", () => {
    it("finds a patient by surname via the fulltext index", async () => {
      const res = await authGet("/api/patients?search=Bautista", token);
      expect(res.status).toBe(200);
      expect(res.body.data.map((p: { id: number }) => p.id)).toContain(101);
    });

    it("matches a prefix, so typing part of a name works", async () => {
      const res = await authGet("/api/patients?search=Baut", token);
      expect(res.body.data.map((p: { id: number }) => p.id)).toContain(101);
    });

    /**
     * innodb_ft_min_token_size is 3, so "Sy" is invisible to the FULLTEXT
     * index. Without the short-term prefix fallback this patient would be
     * unfindable by surname — and the migrated data really does contain 6
     * patients surnamed "Sy" and 83 surnamed "So".
     */
    it("finds a two-character surname the fulltext index cannot see", async () => {
      const res = await authGet("/api/patients?search=Sy", token);
      expect(res.status).toBe(200);
      expect(res.body.data.map((p: { id: number }) => p.id)).toContain(103);
    });

    it("finds an accented name typed without the accent", async () => {
      const res = await authGet("/api/patients?search=Acuna", token);
      expect(res.body.data.map((p: { id: number }) => p.id)).toContain(102);
    });

    it("searches by phone number", async () => {
      const res = await authGet("/api/patients?search=0918", token);
      expect(res.body.data.map((p: { id: number }) => p.id)).toContain(101);
    });

    it("treats fulltext boolean operators as plain text", async () => {
      // A bare "-" or unbalanced quote would otherwise invert or break the query.
      const res = await authGet("/api/patients?search=%2B%2B%22-Bautista", token);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it("treats LIKE wildcards as literal characters", async () => {
      const res = await authGet("/api/patients?search=%25", token);
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(0);
    });
  });
});

describe("patient CRUD, soft delete and restore", () => {
  it("creates, reads, updates, soft-deletes and restores", async () => {
    const createRes = await request(app)
      .post("/api/patients")
      .set("Authorization", auth())
      .send({ firstname: "Temp", lastname: "Patient", contact: "09991234567" });

    expect(createRes.status).toBe(201);
    const id = createRes.body.data.id as number;
    expect(id).toBeGreaterThan(0);

    const getRes = await authGet(`/api/patients/${id}`, token);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.firstname).toBe("Temp");

    const patchRes = await request(app)
      .patch(`/api/patients/${id}`)
      .set("Authorization", auth())
      .send({ occupation: "Teacher" });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.occupation).toBe("Teacher");

    const delRes = await request(app)
      .delete(`/api/patients/${id}`)
      .set("Authorization", auth());
    expect(delRes.status).toBe(200);

    // Gone from reads and from the default list.
    expect((await authGet(`/api/patients/${id}`, token)).status).toBe(404);
    const listRes = await authGet("/api/patients?limit=100", token);
    expect(listRes.body.data.map((p: { id: number }) => p.id)).not.toContain(id);

    const restoreRes = await request(app)
      .post(`/api/patients/${id}/restore`)
      .set("Authorization", auth());
    expect(restoreRes.status).toBe(200);
    expect((await authGet(`/api/patients/${id}`, token)).status).toBe(200);
  });

  it("rejects a patient with no name at all", async () => {
    const res = await request(app)
      .post("/api/patients")
      .set("Authorization", auth())
      .send({ contact: "09991234567" });
    expect(res.status).toBe(400);
    expect(res.body.data).toBeNull();
    // A schema-wide refine belongs to no single field, so it appears in the
    // sentence only — there is nothing for a form to highlight.
    expect(res.body.error).toContain("first name or last name");
  });

  it("returns 404 for an unknown patient", async () => {
    expect((await authGet("/api/patients/999999", token)).status).toBe(404);
  });

  it("rejects a non-numeric id", async () => {
    expect((await authGet("/api/patients/abc", token)).status).toBe(400);
  });
});

describe("one-to-many records", () => {
  it("returns every record for a patient, newest clinical visit first", async () => {
    const res = await authGet("/api/patients/100/records", token);
    expect(res.status).toBe(200);
    expect(res.body.meta.total).toBe(2);
    expect(res.body.data[0].last_visit).toBe("2026-03-01");
  });
});
