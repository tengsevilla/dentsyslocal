import { describe, expect, it } from "vitest";
import request from "supertest";
import app from "../src/app";
import { login, TEST_USER } from "./helpers";

describe("health", () => {
  it("responds without auth", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { status: "ok" }, error: null });
  });
});

describe("auth flow", () => {
  it("rejects a protected route with no token", async () => {
    const res = await request(app).get("/api/patients");
    expect(res.status).toBe(401);
    expect(res.body.data).toBeNull();
    expect(res.body.error).toBeTruthy();
  });

  it("rejects a malformed token", async () => {
    const res = await request(app)
      .get("/api/patients")
      .set("Authorization", "Bearer not-a-real-token");
    expect(res.status).toBe(401);
    expect(res.body.data).toBeNull();
  });

  it("logs in and returns an access token plus the refresh cookie", async () => {
    const res = await request(app).post("/api/auth/login").send(TEST_USER);

    expect(res.status).toBe(200);
    expect(res.body.error).toBeNull();
    expect(typeof res.body.data.accessToken).toBe("string");
    expect(res.body.data.user.username).toBe("testdoc");

    // The password hash must never be serialised to the client.
    expect(JSON.stringify(res.body)).not.toContain("password_hash");
    expect(JSON.stringify(res.body)).not.toContain("$2b$");

    const cookies = res.headers["set-cookie"] as unknown as string[];
    const refresh = cookies.find((c) => c.startsWith("refresh_token="));
    expect(refresh).toBeDefined();
    expect(refresh).toContain("HttpOnly");
    expect(refresh?.toLowerCase()).toContain("samesite=lax");
    /**
     * DELIBERATE: no Secure flag, in every environment. The clinic serves this
     * over plain HTTP on a LAN IP and a Secure cookie is never sent over HTTP,
     * so login would fail outright. See CLAUDE.md's "LAN cookie override" —
     * this assertion exists so nobody "fixes" it by accident.
     */
    expect(refresh).not.toContain("Secure");
  });

  it("rejects a wrong password", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ username: TEST_USER.username, password: "wrong-password" });
    expect(res.status).toBe(401);
    expect(res.body.data).toBeNull();
  });

  it("gives the same answer for an unknown user as for a wrong password", async () => {
    const unknown = await request(app)
      .post("/api/auth/login")
      .send({ username: "nobody", password: "whatever" });
    const wrong = await request(app)
      .post("/api/auth/login")
      .send({ username: TEST_USER.username, password: "wrong-password" });

    expect(unknown.status).toBe(401);
    expect(unknown.body.error).toBe(wrong.body.error);
  });

  it("refuses a deactivated account", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ username: "inactive", password: TEST_USER.password });
    expect(res.status).toBe(401);
  });

  it("returns the current user from /auth/me", async () => {
    const { token } = await login();
    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.username).toBe("testdoc");
    expect(res.body.data.password_hash).toBeUndefined();
  });

  it("exchanges the refresh cookie for a new access token", async () => {
    const { cookie } = await login();
    const res = await request(app).post("/api/auth/refresh").set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(typeof res.body.data.accessToken).toBe("string");
  });

  it("refuses to refresh without the cookie", async () => {
    const res = await request(app).post("/api/auth/refresh");
    expect(res.status).toBe(401);
  });

  it("clears the cookie on logout", async () => {
    const { cookie } = await login();
    const res = await request(app).post("/api/auth/logout").set("Cookie", cookie);
    expect(res.status).toBe(200);
    const cookies = res.headers["set-cookie"] as unknown as string[];
    expect(cookies.some((c) => c.startsWith("refresh_token=;"))).toBe(true);
  });
});
