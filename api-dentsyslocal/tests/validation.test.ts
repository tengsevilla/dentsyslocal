import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../src/app";
import { authGet, login } from "./helpers";

let token: string;
beforeAll(async () => {
  ({ token } = await login());
});

const auth = () => `Bearer ${token}`;

/**
 * CLAUDE.md's API contract:
 *
 *   { data: null,
 *     error: "firstname: Required; age: Expected number",
 *     meta: { fieldErrors: { firstname: "Required", age: "Expected number" } } }
 *
 * `error` is ALWAYS a string. `meta.fieldErrors` is the optional per-field map
 * so a ~20-input patient form can highlight the offending controls without
 * re-parsing the sentence.
 */
describe("validation error contract", () => {
  it("returns a string error plus a fieldErrors map", async () => {
    const res = await request(app)
      .post("/api/patients")
      .set("Authorization", auth())
      .send({ firstname: "Ok", age: "not-a-number", email: 12345 });

    expect(res.status).toBe(400);
    expect(res.body.data).toBeNull();

    expect(typeof res.body.error).toBe("string");
    expect(res.body.error.length).toBeGreaterThan(0);

    expect(res.body.meta.fieldErrors).toBeDefined();
    expect(typeof res.body.meta.fieldErrors).toBe("object");
    expect(Object.keys(res.body.meta.fieldErrors)).toContain("age");

    // Every value in the map is a string, not an array — one message per field.
    for (const message of Object.values(res.body.meta.fieldErrors)) {
      expect(typeof message).toBe("string");
    }
  });

  it("names every failing field in the map", async () => {
    const res = await request(app)
      .post("/api/patients")
      .set("Authorization", auth())
      .send({ firstname: "Ok", age: "nope", birthdate: "not-a-date" });

    expect(res.status).toBe(400);
    const fields = Object.keys(res.body.meta.fieldErrors);
    expect(fields).toContain("age");
    expect(fields).toContain("birthdate");
  });

  it("keeps the sentence and the map consistent", async () => {
    const res = await request(app)
      .post("/api/patients")
      .set("Authorization", auth())
      .send({ firstname: "Ok", age: "nope" });

    for (const [field, message] of Object.entries<string>(res.body.meta.fieldErrors)) {
      expect(res.body.error).toContain(field);
      expect(res.body.error).toContain(message);
    }
  });

  it("applies to query parameters too", async () => {
    const res = await authGet("/api/patients?limit=5000", token);
    expect(res.status).toBe(400);
    expect(typeof res.body.error).toBe("string");
    expect(Object.keys(res.body.meta.fieldErrors)).toContain("limit");
  });

  it("omits meta entirely on non-validation errors", async () => {
    // 404 carries no per-field detail, so no empty map should be invented.
    const res = await authGet("/api/patients/999999", token);
    expect(res.status).toBe(404);
    expect(res.body.data).toBeNull();
    expect(typeof res.body.error).toBe("string");
    expect(res.body.meta).toBeUndefined();
  });

  it("never returns an object in `error`, even with many bad fields", async () => {
    const res = await request(app)
      .post("/api/patients")
      .set("Authorization", auth())
      .send({ firstname: "Ok", age: "x", birthdate: "y", email: 1, contact: 2 });

    expect(res.status).toBe(400);
    expect(typeof res.body.error).toBe("string");
    expect(Array.isArray(res.body.error)).toBe(false);
  });
});
