import { Router } from "express";
import rateLimit from "express-rate-limit";
import { ok } from "../lib/http";
import { authenticate } from "../middleware/auth";
import { upload } from "../middleware/upload";
import * as Appointments from "../controllers/appointments.controller";
import * as Auth from "../controllers/auth.controller";
import * as Dashboard from "../controllers/dashboard.controller";
import * as Files from "../controllers/files.controller";
import * as Patients from "../controllers/patients.controller";
import * as Records from "../controllers/records.controller";
import * as Reports from "../controllers/reports.controller";
import * as Treatments from "../controllers/treatments.controller";

const router = Router();

/** Liveness. No auth, no DB call — NSSM and the go-live checklist both use it. */
router.get("/health", (_req, res) => {
  ok(res, { status: "ok" });
});

/**
 * Brute-force guard on /auth/login.
 *
 * `skipSuccessfulRequests` is the important part: only FAILED attempts count.
 * A guesser is stopped just as hard, while ordinary use becomes uncountable —
 * a receptionist who mistypes twice, logs in, and then works an eight-hour
 * shift spends exactly two of the budget instead of one per request.
 *
 * The earlier version counted successes and shared one bucket with /refresh.
 * It was wrong, and the symptom was concrete: the frontend agent tripped it
 * three times during ordinary development. In the clinic that is a receptionist
 * locked out for fifteen minutes in the middle of an appointment.
 *
 * 10 failures per 15 minutes per device is ~960 guesses a day against a bcrypt
 * cost-12 hash — no threat at all — while tolerating far more typing mistakes
 * than a real person makes.
 */
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    data: null,
    error: "Too many failed sign-in attempts. Try again in a few minutes.",
  },
});

/**
 * /auth/refresh gets its own, deliberately loose bucket.
 *
 * It is not a password-guessing surface: the caller must already hold a valid
 * httpOnly refresh cookie that this server signed. Sharing login's bucket meant
 * a long clinic session burned sign-in budget just by staying open, because the
 * 15-minute access token refreshes on the browser's schedule.
 *
 * This exists only to stop a runaway retry loop hammering the database — one
 * refresh every ~5 seconds sustained is far beyond any legitimate client.
 */
const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 180,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { data: null, error: "Too many requests. Try again shortly." },
});

router.post("/auth/login", loginLimiter, Auth.login);
router.post("/auth/refresh", refreshLimiter, Auth.refresh);
router.post("/auth/logout", Auth.logout);
router.get("/auth/me", authenticate, Auth.me);

// Everything below requires a valid access token.
router.use(authenticate);

router.get("/patients", Patients.list);
router.post("/patients", Patients.create_);
router.get("/patients/:id", Patients.getOne);
router.patch("/patients/:id", Patients.update);
router.delete("/patients/:id", Patients.softDelete);
router.post("/patients/:id/restore", Patients.restore);

router.get("/patients/:id/records", Records.listByPatient);
router.post("/patients/:id/records", Records.create_);
router.patch("/records/:id", Records.update);

router.get("/patients/:id/treatments", Treatments.listByPatient);
router.post("/patients/:id/treatments", Treatments.create_);
router.patch("/treatments/:id", Treatments.update);
router.delete("/treatments/:id", Treatments.softDelete);

router.get("/appointments", Appointments.list);
router.post("/appointments", Appointments.create_);
router.patch("/appointments/:id", Appointments.update);
router.delete("/appointments/:id", Appointments.remove);

router.get("/dashboard", Dashboard.get);

router.get("/reports/income", Reports.income);
router.get("/reports/outstanding", Reports.outstanding);
router.get("/reports/new-patients", Reports.newPatients);
router.get("/patients/:id/statement", Reports.statement);

router.get("/patients/:id/files", Files.listByPatient);
router.post("/patients/:id/files", upload.single("file"), Files.upload);
router.get("/files/:id", Files.download);
router.delete("/files/:id", Files.remove);

export default router;
