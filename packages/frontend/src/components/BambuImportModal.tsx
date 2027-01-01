import { useTranslation } from "react-i18next";
import { BambuConnectionPanel } from "./BambuConnectionPanel.js";
import { BambuSyncQuestionsModal } from "./BambuSyncQuestionsModal.js";
import { useBambuImport } from "../hooks/useBambuImport.js";
import { LoginStep } from "./bambuImport/LoginStep.js";
import { CodeStep } from "./bambuImport/CodeStep.js";
import { PreviewStep } from "./bambuImport/PreviewStep.js";
import { ResultStep } from "./bambuImport/ResultStep.js";


interface BambuImportModalProps {
  inventoryId: string;
  inventoryName: string;
  // Nur Besitzer duerfen die Verbindung merken oder trennen
  isOwner: boolean;
  onClose: () => void;
  // Nach Verbinden/Trennen, damit die Spulen-Seite ihren Knopf aktualisiert
  onConnectionChanged: () => void;
  // Nach einem Import, damit die Spulenliste neu geladen wird
  onImported: () => void;
}


export function BambuImportModal({
  inventoryId,
  inventoryName,
  isOwner,
  onClose,
  onConnectionChanged,
  onImported
}: BambuImportModalProps): React.JSX.Element {
  const { t } = useTranslation();
  const {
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
    links,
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
    setLink,
    showSyncSummary
  } = useBambuImport({ inventoryId, isOwner, onClose, onConnectionChanged, onImported });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="flex max-h-[90dvh] w-full max-w-[640px] flex-col gap-3 overflow-y-auto rounded-xl border border-[var(--color-border)] bg-white p-6">
        <h2 className="text-lg font-bold">{t("bambu.title", { name: inventoryName })}</h2>

        {step === "loading" && <p className="text-sm text-[var(--color-text-secondary)]">{t("common.loading")}</p>}

        {step === "connected" && connection && (
          <BambuConnectionPanel
            info={connection}
            isOwner={isOwner}
            busy={busy}
            onSync={() => void handleSync()}
            onPick={() => void handlePickFromConnection()}
            onReconnect={() => setStep("login")}
            onDisconnect={() => void handleDisconnect()}
            onClose={close}
          />
        )}

        {step === "login" && (
          <LoginStep
            account={account}
            setAccount={setAccount}
            password={password}
            setPassword={setPassword}
            region={region}
            setRegion={setRegion}
            remember={remember}
            setRemember={setRemember}
            isOwner={isOwner}
            busy={busy}
            fileInput={fileInput}
            handleLogin={handleLogin}
            handleFile={handleFile}
            close={close}
            onRemove={connection?.expired && isOwner ? () => void handleDisconnect() : undefined}
          />
        )}

        {step === "code" && <CodeStep code={code} setCode={setCode} busy={busy} handleCode={handleCode} handleResend={handleResend} close={close} />}

        {step === "preview" && preview && (
          <PreviewStep
            preview={preview}
            selected={selected}
            setSelected={setSelected}
            toggle={toggle}
            links={links}
            setLink={setLink}
            updateExisting={updateExisting}
            setUpdateExisting={setUpdateExisting}
            actionIds={actionIds}
            busy={busy}
            handleImport={handleImport}
            close={close}
          />
        )}

        {step === "result" && <ResultStep syncSummary={syncSummary} summary={summary} onClose={onClose} />}


        {notice && <p className="text-sm text-[var(--color-text-secondary)]">{notice}</p>}
        {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
      </div>
      {syncQuestions.length > 0 && (
        <BambuSyncQuestionsModal
          inventoryId={inventoryId}
          questions={syncQuestions}
          onLater={() => setSyncQuestions([])}
          onDone={showSyncSummary}
        />
      )}
    </div>
  );
}
