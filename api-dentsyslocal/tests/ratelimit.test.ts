import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../src/app";
import { TEST_USER } from "./helpers";

/**
 * Deliberately its own test file. express-rate-limit's memory store is
 * module-level, and vitest gives each file its own module registry, so tripping
 * the limiter here cannot leak into the other suites.
 *
 * Tests run in declaration order and the 15-minute window never resets inside a
 * run, so the order below matters: everything that must succeed happens before
 * the test that deliberately exhausts the budget.
 */

let sessionCookie: string;

beforeAll(async () => {
  const res = await request(app).post("/api/auth/login").send(TEST_USER);
  expect(res.status).toBe(200);
  const setCookie = res.headers["set-cookie"] as unknown as string[];
  sessionCookie = setCookie[0] ?? "";
});

describe("auth rate limiting", () => {
  /**
   * The regression this exists to prevent: a receptionist mistypes a password
   * during an appointment and the device is locked out for fifteen minutes.
   * Successful sign-ins must not consume the budget at all.
   */
  it("does not count successful logins against the limit", async () => {
    for (let i = 0; i < 15; i++) {
      const res = await request(app).post("/api/auth/login").send(TEST_USER);
      expect(res.status).toBe(200);
    }
  });

  /**
   * /auth/refresh used to share login's bucket, so simply keeping a clinic
   * session open burned sign-in budget — the access token is 15 minutes and the
   * browser refreshes on its own schedule.
   */
  it("allows a long session to keep refreshing", async () => {
    for (let i = 0; i < 40; i++) {
      const res = await request(app)
        .post("/api/auth/refresh")
        .set("Cookie", sessionCookie);
      expect(res.status).toBe(200);
    }
  });

  it("still blocks repeated failed sign-ins", async () => {
    let limited = false;
    for (let i = 0; i < 15; i++) {
      const res = await request(app)
        .post("/api/auth/login")
        .send({ username: TEST_USER.username, password: "wrong-password" });
      if (res.status === 429) {
        limited = true;
        expect(res.body.data).toBeNull();
        expect(typeof res.body.error).toBe("string");
        break;
      }
      expect(res.status).toBe(401);
    }
    expect(limited).toBe(true);
  });

  it("keeps refresh working while login is locked out", async () => {
    // Login is exhausted by the previous test...
    const blocked = await request(app).post("/api/auth/login").send(TEST_USER);
    expect(blocked.status).toBe(429);

    // ...but an already-signed-in device must not lose its session because
    // someone else on that device fumbled a password.
    const refreshed = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", sessionCookie);
    expect(refreshed.status).toBe(200);
    expect(typeof refreshed.body.data.accessToken).toBe("string");
  });

  it("does not rate-limit ordinary API traffic", async () => {
    const { token } = await (async () => {
      const r = await request(app)
        .post("/api/auth/refresh")
        .set("Cookie", sessionCookie);
      return { token: r.body.data.accessToken as string };
    })();

    for (let i = 0; i < 30; i++) {
      const res = await request(app)
        .get("/api/patients?limit=1")
        .set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(200);
    }
  });
});
