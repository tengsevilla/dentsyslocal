import path from "node:path";

/**
 * Where the setup project saves the one authenticated session the signed-in
 * specs reuse. Kept in its own module because Playwright forbids a spec file
 * importing a setup file.
 */
export const STORAGE_STATE = path.join(
  __dirname,
  "..",
  "playwright",
  ".auth",
  "user.json",
);
