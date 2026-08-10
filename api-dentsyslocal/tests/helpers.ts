import fs from "node:fs";
import path from "node:path";
import request from "supertest";
import app from "../src/app";

export const TEST_USER = { username: "testdoc", password: "test-password" };

export async function login(): Promise<{ token: string; cookie: string }> {
  const res = await request(app).post("/api/auth/login").send(TEST_USER);
  if (res.status !== 200) {
    throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  const setCookie = res.headers["set-cookie"];
  const cookies = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  return { token: res.body.data.accessToken as string, cookie: cookies[0] ?? "" };
}

export async function authGet(url: string, token: string) {
  return request(app).get(url).set("Authorization", `Bearer ${token}`);
}

/** Every file currently under the test STORAGE_ROOT, as relative paths. */
export function listStoredFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else out.push(path.relative(root, full).replace(/\\/g, "/"));
    }
  };
  walk(root);
  return out.sort();
}
