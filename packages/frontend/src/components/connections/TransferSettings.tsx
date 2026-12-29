import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AcceptTransferInput, PeerConnectionView, TransferBundle, TransferPreview, TransferResult, TransferView } from "@filapilot/shared";
import { useAction } from "../../hooks/useAction.js";
import { apiRequest } from "../../lib/api.js";
import { readTransferFile, saveTransferFile, uploadPhotos, type TransferFile } from "../../lib/transferFile.js";
import { useAuthStore } from "../../stores/useAuthStore.js";
import { useInventoryStore } from "../../stores/useInventoryStore.js";
import { Dialog } from "../Dialog.js";
import { SectionCard } from "../settings/SettingsParts.js";
import { AcceptTransferDialog } from "./AcceptTransferDialog.js";
import { CreateTransferDialog } from "./CreateTransferDialog.js";

const buttonClass = "rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-sm font-medium disabled:opacity-60";

interface Offer {
  id: string;
  inventoryName: string;
  spoolCount: number;
  createdAt: string;
  connectionId: string;
  connectionName: string;
}

// Woher ein Umzug kommt, der gerade angesehen wird
type Source = { kind: "file"; file: TransferFile } | { kind: "incoming"; id: string } | { kind: "offer"; connectionId: string; id: string };

const basePath = (source: Exclude<Source, { kind: "file" }>): string =>
  source.kind === "incoming" ? `/transfers/incoming/${source.id}` : `/transfers/offers/${source.connectionId}/${source.id}`;

async function loadPreview(source: Source): Promise<TransferPreview> {
  if (source.kind === "file") {
    return apiRequest<TransferPreview>("/transfers/preview", { method: "POST", body: JSON.stringify({ bundle: source.file.bundle }) });
  }
  return apiRequest<TransferPreview>(`${basePath(source)}/preview`);
}

interface RowProps {
  transfer: TransferView;
  busy: boolean;
  onDownload: () => void;
  onComplete: () => void;
  onCall: (path: string) => void;
  onAccept: () => void;
}

function TransferRow({ transfer, busy, onDownload, onComplete, onCall, onAccept }: RowProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const open = transfer.status === "PENDING";
  const out = transfer.direction === "OUT";
  const via = transfer.connectionId ? (transfer.peerName ?? "") : t("transfer.wayFile");
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-[var(--color-border)] p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">
          {t(out ? "transfer.outLabel" : "transfer.inLabel", { inventory: transfer.inventoryName, count: transfer.spoolCount })}
        </span>
        <span className="text-xs text-[var(--color-text-muted)]">{t(`transfer.status.${transfer.status}`)}</span>
      </div>
      <p className="text-xs text-[var(--color-text-muted)]">
        {via} · {new Date(transfer.createdAt).toLocaleString(i18n.language)} · {transfer.createdByName}
      </p>
      {open && out && !transfer.connectionId && <p className="text-xs text-[var(--color-text-secondary)]">{t("transfer.fileSteps")}</p>}
      {open && (
        <div className="flex flex-wrap gap-2">
          {out && !transfer.connectionId && (
            <>
              <button type="button" className={buttonClass} disabled={busy} onClick={onDownload}>
                {t("transfer.download")}
              </button>
              <button type="button" className={buttonClass} disabled={busy} onClick={onComplete}>
                {t("transfer.complete")}
              </button>
            </>
          )}
          {out && transfer.connectionId && (
            <button type="button" className={buttonClass} disabled={busy} onClick={() => onCall(`/transfers/${transfer.id}/sync`)}>
              {t("transfer.sync")}
            </button>
          )}
          {out && (
            <button type="button" className={buttonClass} disabled={busy} onClick={() => onCall(`/transfers/${transfer.id}/cancel`)}>
              {t("transfer.cancel")}
            </button>
          )}
          {!out && (
            <>
              <button type="button" className={buttonClass} disabled={busy} onClick={onAccept}>
                {t("transfer.view")}
              </button>
              <button type="button" className={buttonClass} disabled={busy} onClick={() => onCall(`/transfers/incoming/${transfer.id}/reject`)}>
                {t("transfer.reject")}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function CompleteDialog({ transfer, onClose, onDone }: { transfer: TransferView; onClose: () => void; onDone: () => void }): React.JSX.Element {
  const { t } = useTranslation();
  const { busy, error, run } = useAction();
  const complete = (): Promise<void> =>
    run(async () => {
      await apiRequest(`/transfers/${transfer.id}/complete`, { method: "POST" });
      onDone();
      onClose();
    });
  return (
    <Dialog title={t("transfer.completeTitle")} onClose={onClose} error={error} submit={{ label: t("transfer.complete"), disabled: busy, onSubmit: () => void complete() }}>
      <p className="text-sm text-[var(--color-text-secondary)]">{t("transfer.completeWarning", { count: transfer.spoolCount })}</p>
    </Dialog>
  );
}

// Spulen und Lager in eine andere Installation verschieben bzw. von dort uebernehmen
export function TransferSettings(): React.JSX.Element {
  const { t } = useTranslation();
  const { busy, error, run } = useAction();
  const isAdmin = useAuthStore((state) => state.user?.role === "ADMIN");
  const inventories = useInventoryStore((state) => state.ownInventories);
  const reloadInventories = useInventoryStore((state) => state.load);
  const [transfers, setTransfers] = useState<TransferView[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [connections, setConnections] = useState<PeerConnectionView[]>([]);
  const [creating, setCreating] = useState(false);
  const [completing, setCompleting] = useState<TransferView | null>(null);
  const [accepting, setAccepting] = useState<{ source: Source; preview: TransferPreview } | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setTransfers(await apiRequest<TransferView[]>("/transfers"));
    if (isAdmin) {
      const all = await apiRequest<PeerConnectionView[]>("/connections");
      setConnections(all.filter((connection) => connection.enabled && !connection.pending));
      setOffers(await apiRequest<Offer[]>("/transfers/offers"));
    }
  }, [isAdmin]);

  useEffect(() => {
    void run(load);
    // einmal beim Oeffnen
  }, [load]);

  const changed = (): void => {
    void run(async () => {
      await load();
      await reloadInventories();
    });
  };

  const call = (path: string): void => {
    void run(async () => {
      await apiRequest(path, { method: "POST" });
      await load();
      await reloadInventories();
    });
  };

  const download = (id: string): void => {
    void run(async () => {
      const bundle = await apiRequest<TransferBundle>(`/transfers/${id}/bundle`);
      try {
        await saveTransferFile(bundle, (done, total) => setProgress(t("transfer.photoProgress", { done: done + 1, total })));
      } finally {
        setProgress(null);
      }
    });
  };

  const view = (source: Source): void => {
    void run(async () => setAccepting({ source, preview: await loadPreview(source) }));
  };

  const openFile = (file: File): void => {
    void run(async () => {
      const parsed = await readTransferFile(file).catch(() => null);
      if (!parsed) {
        setProgress(t("transfer.badFile"));
        return;
      }
      setProgress(null);
      const source: Source = { kind: "file", file: parsed };
      setAccepting({ source, preview: await loadPreview(source) });
    });
  };

  const accept = async (
    source: Source,
    input: AcceptTransferInput,
    report: (text: string) => void
  ): Promise<{ result: TransferResult; failedPhotos: number }> => {
    if (source.kind !== "file") {
      const result = await apiRequest<TransferResult>(`${basePath(source)}/accept`, { method: "POST", body: JSON.stringify(input) });
      return { result, failedPhotos: 0 };
    }
    const result = await apiRequest<TransferResult>("/transfers/import", { method: "POST", body: JSON.stringify({ ...input, bundle: source.file.bundle }) });
    const failedPhotos = await uploadPhotos(source.file.photos, result.photoSpoolIds, (done, total) => report(t("transfer.photoProgress", { done: done + 1, total })));
    return { result, failedPhotos };
  };

  return (
    <SectionCard title={t("transfer.title")}>
      <p className="text-sm text-[var(--color-text-secondary)]">{t("transfer.intro")}</p>
      {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
      {progress && <p className="text-sm text-[var(--color-text-muted)]">{progress}</p>}
      {offers.map((offer) => (
        <div key={offer.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--accent)] p-3 text-sm">
          <span>{t("transfer.offer", { name: offer.connectionName, inventory: offer.inventoryName, count: offer.spoolCount })}</span>
          <span className="flex gap-2">
            <button type="button" className={buttonClass} disabled={busy} onClick={() => view({ kind: "offer", connectionId: offer.connectionId, id: offer.id })}>
              {t("transfer.view")}
            </button>
            <button type="button" className={buttonClass} disabled={busy} onClick={() => call(`/transfers/offers/${offer.connectionId}/${offer.id}/reject`)}>
              {t("transfer.reject")}
            </button>
          </span>
        </div>
      ))}
      {transfers.map((transfer) => (
        <TransferRow
          key={`${transfer.direction}-${transfer.id}`}
          transfer={transfer}
          busy={busy}
          onDownload={() => download(transfer.id)}
          onComplete={() => setCompleting(transfer)}
          onCall={call}
          onAccept={() => view({ kind: "incoming", id: transfer.id })}
        />
      ))}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setCreating(true)}
          disabled={!inventories.some((inventory) => inventory.role !== "VIEWER")}
          className="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          style={{ backgroundColor: "var(--accent)" }}
        >
          {t("transfer.new")}
        </button>
        <button type="button" onClick={() => fileInput.current?.click()} disabled={busy} className={buttonClass}>
          {t("transfer.importFile")}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) {
              openFile(file);
            }
          }}
        />
      </div>
      {creating && <CreateTransferDialog inventories={inventories} connections={connections} onClose={() => setCreating(false)} onDone={changed} />}
      {completing && <CompleteDialog transfer={completing} onClose={() => setCompleting(null)} onDone={changed} />}
      {accepting && (
        <AcceptTransferDialog
          preview={accepting.preview}
          inventories={inventories}
          accept={(input, report) => accept(accepting.source, input, report)}
          onClose={() => setAccepting(null)}
          onDone={changed}
        />
      )}
    </SectionCard>
  );
}
