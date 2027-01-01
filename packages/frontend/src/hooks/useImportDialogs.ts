import { useState } from "react";
import type { BambuConnectionInfo } from "@filapilot/shared";
import { useInventoryStore } from "../stores/useInventoryStore.js";

interface ImportDialogs {
  importOpen: boolean;
  setImportOpen: (open: boolean) => void;
  spoolmanImportOpen: boolean;
  setSpoolmanImportOpen: (open: boolean) => void;
  // Fehlen, wenn das Konto in diesem Lager nicht importieren darf - dann gibt es keinen Link dorthin
  openImport: (() => void) | undefined;
  openSpoolmanImport: (() => void) | undefined;
  // Der Link in der Statuszeile: bei abgelaufener Anmeldung nur fuer den Besitzer, nur er kann sie neu merken
  manageConnection: (() => void) | undefined;
}

// Die beiden Import-Dialoge der Spulen-Seite. Importe bleiben beim Besitzer des Lagers (nicht in einem Lager einer anderen Installation).
export function useImportDialogs(canEdit: boolean, isOwner: boolean, connection: BambuConnectionInfo | null): ImportDialogs {
  const [importOpen, setImportOpen] = useState(false);
  const [spoolmanImportOpen, setSpoolmanImportOpen] = useState(false);
  const allowed = useInventoryStore((state) => state.remote === null) && canEdit;
  const openImport = allowed ? () => setImportOpen(true) : undefined;
  return {
    importOpen,
    setImportOpen,
    spoolmanImportOpen,
    setSpoolmanImportOpen,
    openImport,
    openSpoolmanImport: allowed ? () => setSpoolmanImportOpen(true) : undefined,
    manageConnection: connection?.expired && !isOwner ? undefined : openImport
  };
}
