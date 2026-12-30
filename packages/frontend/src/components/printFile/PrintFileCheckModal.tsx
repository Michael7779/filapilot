import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { SpoolWithRelations } from "@filapilot/shared";
import { candidateSpools, filamentsOfPlates } from "../../lib/printFile/matchSpools.js";
import { loadFile, type LoadedFile } from "../../lib/printFile/loadFile.js";
import { PrintFileError, type PrintFileProblem } from "../../lib/printFile/readPrintFile.js";
import { sortAlphabetically } from "../../lib/sortAlphabetically.js";
import { Dialog } from "../Dialog.js";
import { WishlistFileDrop } from "../WishlistFileDrop.js";
import { ModelEstimate } from "./ModelEstimate.js";
import { PrintFileResult } from "./PrintFileResult.js";

interface PrintFileCheckModalProps {
  spools: readonly SpoolWithRelations[];
  isAll: boolean;
  onClose: () => void;
}

type Loaded = LoadedFile & { fileName: string };

const ACCEPTED = ".3mf,.stl,.gcode,.gco,.g";

// Datei waehlen und sehen, ob die Spulen im Bestand dafuer reichen: genau bei geslicten Dateien, geschaetzt bei STL und
// 3MF-Projekten. Es wird nichts gespeichert oder gebucht.
export function PrintFileCheckModal({ spools, isAll, onClose }: PrintFileCheckModalProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState<PrintFileProblem | null>(null);
  const [reading, setReading] = useState(false);
  // null = alle Platten zusammen
  const [plate, setPlate] = useState<number | null>(null);
  // Von Hand gewaehlte Spulen je Filament-Nummer; alles andere bleibt beim Vorschlag
  const [picked, setPicked] = useState<Record<number, string>>({});

  async function handleFile(file: File): Promise<void> {
    setReading(true);
    setProblem(null);
    setLoaded(null);
    setPlate(null);
    setPicked({});
    try {
      setLoaded({ fileName: file.name, ...(await loadFile(file)) });
    } catch (error) {
      setProblem(error instanceof PrintFileError ? error.reason : "unreadable");
    } finally {
      setReading(false);
    }
  }

  const filaments = loaded?.kind === "sliced" ? filamentsOfPlates(loaded.print.plates, plate) : [];
  const chosen = filaments.map((filament) => picked[filament.slot] ?? candidateSpools(filament, spools)[0]?.id ?? "");
  const plates: readonly { number: number }[] = (loaded?.kind === "sliced" ? loaded.print.plates : loaded?.model.plates) ?? [];
  const plateLabel = (number: number | null): string =>
    number === null ? t("spools.fileCheck.allPlates") : t("spools.fileCheck.plate", { number });

  return (
    <Dialog title={t("spools.fileCheck.title")} onClose={onClose} wide>
      <p className="text-sm text-[var(--color-text-secondary)]">{t("spools.fileCheck.hint")}</p>
      <WishlistFileDrop
        accept={ACCEPTED}
        disabled={reading}
        fileName={loaded?.fileName ?? null}
        onFile={(file) => void handleFile(file)}
        texts={{
          title: t("spools.fileCheck.dropTitle"),
          hint: t("spools.fileCheck.dropHint"),
          change: t("spools.fileCheck.dropChange"),
          label: t("spools.fileCheck.file")
        }}
      />
      {reading && <p className="text-sm text-[var(--color-text-secondary)]">{t("common.loading")}</p>}
      {problem && <p className="text-sm text-[var(--color-danger)]">{t(`spools.fileCheck.problem.${problem}`)}</p>}
      {plates.length > 1 && (
        <label className="flex flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]">
          {t("spools.fileCheck.plateChoice")}
          <select
            value={plate ?? ""}
            onChange={(event) => setPlate(event.target.value === "" ? null : Number(event.target.value))}
            className="rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm text-[var(--color-text-primary)]"
          >
            {sortAlphabetically([null, ...plates.map((entry) => entry.number)], plateLabel, i18n.language).map((number) => (
              <option key={number ?? ""} value={number ?? ""}>
                {plateLabel(number)}
              </option>
            ))}
          </select>
        </label>
      )}
      {loaded?.kind === "model" && <ModelEstimate key={loaded.fileName} model={loaded.model} plate={plate} spools={spools} isAll={isAll} />}
      {loaded?.kind === "sliced" && (
        <PrintFileResult
          filaments={filaments}
          chosen={chosen}
          spools={spools}
          isAll={isAll}
          onChoose={(slot, spoolId) => setPicked((current) => ({ ...current, [slot]: spoolId }))}
        />
      )}
    </Dialog>
  );
}
