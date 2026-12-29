import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import { env } from "./env.js";
import { authRateLimiter, apiRateLimiter, peerFailureLimiter, peerTransferLimiter } from "./middleware/rateLimit.js";
import { peerGateway } from "./middleware/peerGateway.js";
import { peerRouter } from "./routes/peer.js";
import { connectionsRouter } from "./routes/connections.js";
import { remoteRouter } from "./routes/remote.js";
import { groupOrderRouter } from "./routes/groupOrder.js";
import { transfersRouter } from "./routes/transfers.js";
import { peerTransfersRouter } from "./routes/peerTransfers.js";
import { wishlistGuestRouter } from "./routes/wishlistGuest.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { authRouter } from "./routes/auth.js";
import { setupRouter } from "./routes/setup.js";
import { usersRouter } from "./routes/users.js";
import { settingsRouter } from "./routes/settings.js";
import { backupsRouter } from "./routes/backups.js";
import { auditRouter } from "./routes/audit.js";
import { materialsRouter } from "./routes/materials.js";
import { materialProfilesRouter } from "./routes/materialProfiles.js";
import { manufacturersRouter } from "./routes/manufacturers.js";
import { inventoriesRouter } from "./routes/inventories.js";
import { bambuImportRouter } from "./routes/bambuImport.js";
import { bambuConnectionRouter } from "./routes/bambuConnection.js";
import { statsRouter } from "./routes/stats.js";
import { spoolsRouter } from "./routes/spools.js";
import { spoolLifecycleRouter } from "./routes/spoolLifecycle.js";
import { spoolPhotosRouter } from "./routes/spoolPhotos.js";
import { spoolDryingRouter } from "./routes/spoolDrying.js";
import { spoolWeighRouter } from "./routes/spoolWeigh.js";
import { spoolsBulkRouter } from "./routes/spoolsBulk.js";
import { spoolmanImportRouter } from "./routes/spoolmanImport.js";
import { spoolCleanupRouter } from "./routes/spoolCleanup.js";
import { inventoryAuditRouter } from "./routes/inventoryAudit.js";
import { printersRouter } from "./routes/printers.js";
import { printerCameraRouter } from "./routes/printerCamera.js";
import { printerAmsRouter } from "./routes/printerAms.js";
import { printerLightRouter } from "./routes/printerLight.js";
import { printerShareRouter } from "./routes/printerShare.js";
import { printJobsRouter } from "./routes/printJobs.js";
import { customFieldDefinitionsRouter } from "./routes/customFieldDefinitions.js";
import { wishlistRouter } from "./routes/wishlist.js";
import { wishlistAvailabilityRouter } from "./routes/wishlistAvailability.js";
import { wishlistOrderImportRouter } from "./routes/wishlistOrderImport.js";
import { wishlistClearRouter } from "./routes/wishlistClear.js";
import { wishlistPeopleRouter } from "./routes/wishlistPeople.js";
import { wishlistStockRouter } from "./routes/wishlistStock.js";
import { sizzleProductsRouter } from "./routes/sizzleProducts.js";
import { sizzleWishesRouter } from "./routes/sizzleWishes.js";
import { sizzleCostsRouter } from "./routes/sizzleCosts.js";
import { requireFilamentAccess } from "./middleware/access.js";
import { sendData } from "./lib/apiResult.js";
import { APP_VERSION } from "./lib/appVersion.js";
import { requireSameOrigin } from "./middleware/sameOrigin.js";
import { defaultEmptyBody, rejectUnusualEncoding } from "./middleware/requestEncoding.js";

export function createApp() {
  const app = express();

  app.set("trust proxy", env.TRUST_PROXY_HOPS);

  // Sicherheits-Middleware zuerst, dann Routen (siehe CLAUDE.md).
  app.use(helmet());
  app.use(cors({ origin: env.FRONTEND_ORIGIN, credentials: true }));
  app.use(rejectUnusualEncoding);
  // Pakete zum Verschieben sind groesser; ihre Routen lesen sie selbst, erst nach der Anmeldung (routes/transfers.ts)
  const standardJson = express.json({ limit: "2mb" });
  const readsOwnBody = /^\/api\/(transfers\/(preview|import)|peer\/v1\/transfers)\/?$/i;
  app.use((req, res, next) => (readsOwnBody.test(req.path) ? next() : standardJson(req, res, next)));
  app.use(defaultEmptyBody);
  app.use(cookieParser());
  // Verbundene Installationen: Fehlversuche begrenzen, dann Aufrufe im Namen einer Person auf die normalen Routen leiten. Sie haben
  // eine eigene Grenze je Verbindung (peerGateway.ts), alle anderen die je Absender-Adresse.
  app.use("/api/peer", peerFailureLimiter);
  app.use(peerGateway);
  app.use((req, res, next) => (req.peer ? next() : apiRateLimiter(req, res, next)));
  app.use(requireSameOrigin);

  app.get("/api/health", (_req, res) => {
    sendData(res, { status: "ok", version: APP_VERSION });
  });

  app.use("/api/auth", authRateLimiter, authRouter);
  app.use("/api/setup", authRateLimiter, setupRouter);
  app.use("/api/peer/v1/transfers", peerTransferLimiter, peerTransfersRouter);
  app.use("/api/peer/v1", peerRouter);
  app.use("/api/transfers", ...requireFilamentAccess, transfersRouter);
  app.use("/api/connections", connectionsRouter);
  app.use("/api/remote", remoteRouter);
  app.use("/api/group-order", groupOrderRouter);
  app.use("/api/users", usersRouter);
  app.use("/api/audit-log", auditRouter);
  app.use("/api/settings/backups", backupsRouter);
  app.use("/api/settings", settingsRouter);
  // Filamentverwaltung: nur mit Freigabe (Super-Admins immer), siehe middleware/access.ts
  const filament = requireFilamentAccess;
  app.use("/api/materials", ...filament, materialsRouter);
  app.use("/api/material-profiles", ...filament, materialProfilesRouter);
  app.use("/api/manufacturers", ...filament, manufacturersRouter);
  app.use("/api/inventories/:id/bambu-import", ...filament, bambuConnectionRouter);
  app.use("/api/inventories/:id/bambu-import", ...filament, bambuImportRouter);
  app.use("/api/inventories/:id/spoolman-import", ...filament, spoolmanImportRouter);
  app.use("/api/inventories/:id/cleanup", ...filament, spoolCleanupRouter);
  app.use("/api/inventories/:id/audit-log", ...filament, inventoryAuditRouter);
  app.use("/api/inventories", ...filament, inventoriesRouter);
  app.use("/api/stats", ...filament, statsRouter);
  app.use("/api/spools", ...filament, spoolPhotosRouter);
  app.use("/api/spools", ...filament, spoolDryingRouter);
  app.use("/api/spools", ...filament, spoolWeighRouter);
  app.use("/api/spools", ...filament, spoolsBulkRouter);
  app.use("/api/spools", ...filament, spoolLifecycleRouter);
  app.use("/api/spools", ...filament, spoolsRouter);
  app.use("/api/printers", ...filament, printerCameraRouter, printerLightRouter, printerShareRouter, printerAmsRouter, printersRouter);
  app.use("/api/print-jobs", ...filament, printJobsRouter);
  app.use("/api/custom-field-definitions", ...filament, customFieldDefinitionsRouter);
  app.use("/api/wishlist", ...filament, wishlistClearRouter);
  app.use("/api/wishlist", ...filament, wishlistGuestRouter);
  app.use("/api/wishlist", ...filament, wishlistPeopleRouter);
  app.use("/api/wishlist", ...filament, wishlistStockRouter);
  app.use("/api/wishlist", ...filament, wishlistAvailabilityRouter);
  app.use("/api/wishlist", ...filament, wishlistOrderImportRouter);
  app.use("/api/wishlist", ...filament, wishlistRouter);
  // SizzleBrothers-Wunschliste: eigene Freigabe, die die Routen selbst verlangen (requireSizzleAccess)
  app.use("/api/sizzle/products", sizzleProductsRouter);
  app.use("/api/sizzle/wishes", sizzleWishesRouter);
  app.use("/api/sizzle/costs", sizzleCostsRouter);

  app.use(errorHandler);

  return app;
}
