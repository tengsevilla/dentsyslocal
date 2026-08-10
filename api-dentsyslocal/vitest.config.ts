import path from "node:path";
import { defineConfig } from "vitest/config";

const TEST_STORAGE_ROOT = path.resolve(__dirname, ".tmp-test-storage");

export default defineConfig({
  test: {
    environment: "node",
    globalSetup: ["./tests/globalSetup.ts"],
    setupFiles: ["./tests/setup.ts"],
    // One shared test database, so files must not run concurrently.
    fileParallelism: false,
    hookTimeout: 60_000,
    testTimeout: 30_000,
    /**
     * Set before any module loads, and dotenv does not override existing
     * process.env values — so src/lib/env.ts sees these and never touches the
     * real dentsyslocal database or the real STORAGE_ROOT.
     */
    env: {
      NODE_ENV: "test",
      PORT: "3001",
      DB_HOST: "127.0.0.1",
      DB_PORT: "3307",
      DB_USER: "rootdev",
      DB_PASSWORD: "rootdev",
      DB_NAME: "dentsyslocal_test",
      JWT_SECRET: "test-only-access-secret-not-used-in-production-0123456789",
      JWT_REFRESH_SECRET: "test-only-refresh-secret-not-used-in-production-0123456789",
      STORAGE_ROOT: TEST_STORAGE_ROOT,
    },
  },
});
