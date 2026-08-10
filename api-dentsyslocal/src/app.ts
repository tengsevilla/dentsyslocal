import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import routes from "./routes";

/**
 * The app, with no listen() call — server.ts owns that. Tests import this
 * directly so they never bind a port.
 */
const app = express();

// Behind no proxy on the clinic PC, but express-rate-limit needs to know that
// explicitly or it warns and mis-keys clients.
app.set("trust proxy", false);

app.use(helmet());
app.use(
  cors({
    /**
     * `origin: true` REFLECTS the requesting origin back in
     * Access-Control-Allow-Origin. It is not `*` — and it must not become `*`,
     * because the browser forbids a wildcard origin on credentialed requests
     * and every auth call here carries the refresh cookie. `*` would break
     * login outright.
     *
     * Reflection is safe HERE, and only because of where this runs: the API is
     * bound to a LAN the internet cannot reach and the Windows Firewall rules
     * are scoped to the local subnet. There is no address for a hostile origin
     * to come from. A fixed origin was worse in practice — it broke whenever
     * the clinic PC's address changed, and it is why browsing at `localhost` on
     * the clinic PC itself failed.
     *
     * IF THIS API IS EVER EXPOSED BEYOND THE CLINIC LAN — port forwarding, a
     * VPN, a tunnel, any hosting — reflection must be replaced with a real
     * allowlist before that happens. Reflecting an arbitrary origin with
     * credentials on a reachable host lets any site a logged-in user visits
     * make authenticated requests to this API and read the responses.
     */
    origin: true,
    credentials: true,
  }),
);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use(cookieParser());

app.use("/api", routes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
