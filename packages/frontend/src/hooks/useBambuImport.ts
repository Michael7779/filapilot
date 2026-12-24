import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type {
  BambuConnectionInfo,
  BambuImportSummary,
  BambuLoginResult,
  BambuPreview,
  BambuRegion,
  BambuSyncSummary
} from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import { hitsFromJson } from "../lib/bambuHits.js";
import { notePendingPrompted } from "../lib/pendingSpoolPrompt.js";

type Step = "loading" | "connected" | "login" | "code" | "preview" | "result";

interface BambuImportInput {
  inventoryId: string;
  isOwner: boolean;
  onClose: () => void;
  onConnectionChanged: () => void;
  onImported: () => void;
}

// Zustand und Ablauf des Imports aus der Bambu Cloud (Anmelden, Code, Vorschau, Abgleich, Import).
export function useBambuImport({ inventoryId, isOwner, onClose, onConnectionChanged, onImported }: BambuImportInput) {
  const { t } = useTranslation();
  const base = `/inventories/${inventoryId}/bambu-import`;
  const [step, setStep] = useState<Step>("loading");
  const [connection, setConnection] = useState<BambuConnectionInfo | null>(null);
  const [remember, setRemember] = useState(true);
  const [syncSummary, setSyncSummary] = useState<BambuSyncSummary | null>(null);
  // Rueckfragen des Abgleichs (neue Cloud-Spule, die eine ungeoeffnete Spule im Bestand sein koennte)
  const [syncQuestions, setSyncQuestions] = useState<BambuSyncSummary["pending"]>([]);
  const [region, setRegion] = useState<BambuRegion>("global");
  const [account, setAccount] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [preview, setPreview] = useState<BambuPreview | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [updateExisting, setUpdateExisting] = useState(false);
  // cloudIds, bei denen der Vorschlag "mit vorhandener ungeoeffneter Spule verknuepfen" aktiv ist (Standard: ja)
  const [linkChoices, setLinkChoices] = useState<Set<string>>(new Set());
  const [summary, setSummary] = useState<BambuImportSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const sessionRef = useRef<string | null>(null);
  sessionRef.current = sessionId;

  // Beim Schliessen die Sitzung (und damit das Bambu-Token) auf dem Server verwerfen.
  function close(): void {
    if (sessionRef.current && step !== "result") {
      apiRequest(`${base}/${sessionRef.current}`, { method: "DELETE" }).catch(() => undefined);
    }
    onClose();
  }

  // Beim Oeffnen: ist das Lager schon verbunden (gemerktes Token), gibt es den Abgleich ohne erneutes Anmelden.
  useEffect(() => {
    apiRequest<BambuConnectionInfo>(`${base}/connection`)
      .then((info) => {
        setConnection(info);
        setStep(info.connected ? "connected" : "login");
      })
      .catch(() => setStep("login"));
  }, [base]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      // Bei offenen Rueckfragen schliesst ESC nur diese (ihr Dialog liegt oben), nicht den ganzen Import-Dialog.
      if (event.key === "Escape" && syncQuestions.length === 0) {
        close();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  async function run(action: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t("bambu.failed"));
    } finally {
      setBusy(false);
    }
  }

  async function loadPreview(id: string): Promise<void> {
    const data = await apiRequest<BambuPreview>(`${base}/${id}/preview`);
    setSessionId(id);
    setPreview(data);
    setSelected(new Set(data.rows.filter((row) => !row.alreadyImported && (row.status === 0 || row.status === null)).map((row) => row.cloudId)));
    setLinkChoices(new Set(data.rows.filter((row) => row.suggestedMatch).map((row) => row.cloudId)));
    setStep("preview");
  }

  async function handleLogin(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    await run(async () => {
      const result = await apiRequest<BambuLoginResult>(`${base}/login`, {
        method: "POST",
        body: JSON.stringify({ account: account.trim(), password, region, remember: isOwner && remember })
      });
      // Das Passwort wird sofort verworfen - der Server speichert es nie.
      setPassword("");
      if (result.status === "tfa_unsupported") {
        setError(t("bambu.tfaUnsupported"));
      } else if (result.status === "code_required" && result.sessionId) {
        setSessionId(result.sessionId);
        setStep("code");
      } else if (result.sessionId) {
        await loadPreview(result.sessionId);
        if (isOwner && remember) {
          onConnectionChanged();
        }
      }
    });
  }

  function showSyncSummary(result: BambuSyncSummary): void {
    setSyncSummary(result);
    notePendingPrompted(inventoryId, result.pending.length);
    setSyncQuestions(result.pending);
    setStep("result");
    onImported();
    onConnectionChanged();
  }

  async function handleSync(): Promise<void> {
    await run(async () => {
      showSyncSummary(await apiRequest<BambuSyncSummary>(`${base}/sync`, { method: "POST" }));
    });
  }

  async function handlePickFromConnection(): Promise<void> {
    await run(async () => {
      const result = await apiRequest<BambuLoginResult>(`${base}/from-connection`, { method: "POST" });
      if (result.sessionId) {
        await loadPreview(result.sessionId);
      }
    });
  }

  async function handleDisconnect(): Promise<void> {
    if (!window.confirm(t("bambu.disconnectConfirm"))) {
      return;
    }
    await run(async () => {
      await apiRequest(`${base}/connection`, { method: "DELETE" });
      setConnection(null);
      setStep("login");
      onConnectionChanged();
    });
  }

  async function handleCode(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!sessionId) {
      return;
    }
    await run(async () => {
      await apiRequest<BambuLoginResult>(`${base}/verify`, { method: "POST", body: JSON.stringify({ sessionId, code: code.trim() }) });
      await loadPreview(sessionId);
      if (isOwner && remember) {
        onConnectionChanged();
      }
    });
  }

  async function handleResend(): Promise<void> {
    if (!sessionId) {
      return;
    }
    await run(async () => {
      await apiRequest(`${base}/resend`, { method: "POST", body: JSON.stringify({ sessionId }) });
      setNotice(t("bambu.resent"));
    });
  }

  async function handleFile(file: File | undefined): Promise<void> {
    if (!file) {
      return;
    }
    await run(async () => {
      let hits: unknown[] | null;
      try {
        hits = hitsFromJson(await file.text());
      } catch {
        hits = null;
      }
      if (!hits) {
        throw new ApiRequestError("VALIDATION_ERROR", t("bambu.fileInvalid"));
      }
      const result = await apiRequest<BambuLoginResult>(`${base}/file`, { method: "POST", body: JSON.stringify({ hits }) });
      if (result.sessionId) {
        await loadPreview(result.sessionId);
      }
    });
  }

  // Bei "Restgewicht aktualisieren" gehoeren die bereits importierten Spulen automatisch dazu
  const actionIds = [
    ...new Set([...selected, ...(updateExisting ? (preview?.rows ?? []).filter((row) => row.alreadyImported).map((row) => row.cloudId) : [])])
  ];

  async function handleImport(): Promise<void> {
    if (!sessionId) {
      return;
    }
    await run(async () => {
      const linkToSpoolId = Object.fromEntries(
        (preview?.rows ?? [])
          .filter((row) => row.suggestedMatch && linkChoices.has(row.cloudId) && actionIds.includes(row.cloudId))
          .map((row) => [row.cloudId, row.suggestedMatch?.spoolId])
      );
      setSummary(
        await apiRequest<BambuImportSummary>(`${base}/${sessionId}/import`, {
          method: "POST",
          body: JSON.stringify({ cloudIds: actionIds, updateExisting, linkToSpoolId })
        })
      );
      setStep("result");
      onImported();
    });
  }

  function toggle(cloudId: string): void {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(cloudId)) {
        next.delete(cloudId);
      } else {
        next.add(cloudId);
      }
      return next;
    });
  }

  function toggleLink(cloudId: string): void {
    setLinkChoices((current) => {
      const next = new Set(current);
      if (next.has(cloudId)) {
        next.delete(cloudId);
      } else {
        next.add(cloudId);
      }
      return next;
    });
  }

  return {
    step,
    setStep,
    connection,
    remember,
    setRemember,
    syncSummary,
    syncQuestions,
    setSyncQuestions,
    region,
    setRegion,
    account,
    setAccount,
    password,
    setPassword,
    code,
    setCode,
    preview,
    selected,
    setSelected,
    updateExisting,
    setUpdateExisting,
    linkChoices,
    summary,
    busy,
    error,
    notice,
    fileInput,
    close,
    handleLogin,
    handleSync,
    handlePickFromConnection,
    handleDisconnect,
    handleCode,
    handleResend,
    handleFile,
    handleImport,
    actionIds,
    toggle,
    toggleLink,
    showSyncSummary
  };
}
