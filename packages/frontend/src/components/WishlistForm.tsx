import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  isSafeShopUrl,
  presetManufacturerId,
  titleFromShopUrl,
  type CreateWishlistItemInput,
  type Manufacturer,
  type Material,
  type WishlistDelivery,
  type WishlistItem,
  type WishlistKind,
  type WishlistPerson
} from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import { fetchSpoolFormDefaults } from "../lib/spoolPhoto.js";
import { sortAlphabetically } from "../lib/sortAlphabetically.js";
import { personToSend } from "../lib/wishlistPerson.js";
import { useAuthStore } from "../stores/useAuthStore.js";
import { WishlistPersonSelect } from "./WishlistPersonSelect.js";
import { WishlistColorSelect, colorOptionsFor, type WishlistColor } from "./WishlistColorSelect.js";
import { WishlistKindSwitch } from "./WishlistKindSwitch.js";
import { WishlistMaterialSelect, materialAfterManufacturerChange } from "./WishlistMaterialSelect.js";

export const WISHLIST_INPUT_CLASS = "rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm text-[var(--color-text-primary)]";

const DELIVERY_OPTIONS: readonly WishlistDelivery[] = ["ANY", "SPOOL", "REFILL"];

function toDelivery(value: string): WishlistDelivery {
  return DELIVERY_OPTIONS.find((option) => option === value) ?? "ANY";
}

interface WishlistFormProps {
  editing: WishlistItem | null;
  onSaved: () => Promise<void>;
  onClose: () => void;
}

// Dialog zum Hinzufuegen bzw. (wenn `editing` gesetzt ist) Aendern eines Wunsches. Wird nur eingehaengt, solange er offen ist;
// ESC und "Abbrechen" schliessen ihn ohne zu speichern.
export function WishlistForm({ editing, onSaved, onClose }: WishlistFormProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const myId = useAuthStore((state) => state.user?.id ?? null);
  // Bisheriger Besitzer: beim Bearbeiten der eingetragene, beim Anlegen man selbst
  const ownerId = editing ? editing.addedByUserId : myId;
  const [people, setPeople] = useState<WishlistPerson[]>([]);
  const [wisherId, setWisherId] = useState(ownerId ?? "");
  const [kind, setKind] = useState<WishlistKind>("FILAMENT");
  const [shopUrl, setShopUrl] = useState("");
  const [title, setTitle] = useState("");
  // Zuletzt automatisch gesetzter Titel: nur er (oder ein leeres Feld) darf durch einen neuen Vorschlag ersetzt werden
  const autoTitle = useRef("");
  const [note, setNote] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [manufacturers, setManufacturers] = useState<Manufacturer[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [manufacturerId, setManufacturerId] = useState("");
  const [materialId, setMaterialId] = useState("");
  const [color, setColor] = useState<WishlistColor | null>(null);
  const [delivery, setDelivery] = useState<WishlistDelivery>("ANY");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Standard-Hersteller aus den Einstellungen (wie im "Neue Spule"-Formular): vorbelegt, aber aenderbar
  const [defaultManufacturerId, setDefaultManufacturerId] = useState<string | null>(null);
  const presetApplied = useRef(false);
  const presetId = presetManufacturerId(defaultManufacturerId, manufacturers);

  useEffect(() => {
    // Ohne Standard-Hersteller (oder bei einem Ladefehler) bleibt es bei "Beliebiger Hersteller"
    fetchSpoolFormDefaults()
      .then((defaults) => setDefaultManufacturerId(defaults.defaultManufacturerId))
      .catch(() => setDefaultManufacturerId(null));
  }, []);

  // Einmalig vorbelegen, sobald Standard-Hersteller und Herstellerliste da sind - nie, wenn gerade ein Wunsch bearbeitet
  // wird oder schon ein Hersteller gewaehlt wurde.
  useEffect(() => {
    if (presetApplied.current || editing || presetId === "") {
      return;
    }
    presetApplied.current = true;
    setManufacturerId((current) => (current === "" ? presetId : current));
  }, [presetId, editing]);

  useEffect(() => {
    // Fuer die "wie bei Neue Spule"-Dropdowns, die den Titel vorbefuellen; Fehler dabei sind nicht kritisch.
    apiRequest<Manufacturer[]>("/manufacturers").then(setManufacturers).catch(() => setManufacturers([]));
    apiRequest<Material[]>("/materials").then(setMaterials).catch(() => setMaterials([]));
    // Ohne die Liste fehlt nur die Personenauswahl - der Wunsch gilt dann fuer einen selbst
    apiRequest<WishlistPerson[]>("/wishlist/people").then(setPeople).catch(() => setPeople([]));
  }, []);

  useEffect(() => {
    if (!editing) {
      return;
    }
    setKind(editing.kind);
    setShopUrl(editing.shopUrl ?? "");
    setTitle(editing.title);
    setNote(editing.note ?? "");
    setQuantity(String(editing.quantity));
    setManufacturerId(editing.manufacturerId ?? "");
    setMaterialId(editing.materialId ?? "");
    setColor(editing.colorName && editing.colorHex ? { name: editing.colorName, hex: editing.colorHex } : null);
    setDelivery(editing.delivery);
    setWisherId(editing.addedByUserId ?? "");
  }, [editing]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const manufacturerName = manufacturers.find((manufacturer) => manufacturer.id === manufacturerId)?.name ?? null;
  const materialName = materials.find((material) => material.id === materialId)?.name ?? null;

  // Auswahl aus den Dropdowns setzt/ergaenzt den Titel - der bleibt trotzdem frei editierbar (z.B. fuer Menge-Details).
  // Die Farbliste haengt von Hersteller+Material ab: passt die gewaehlte Farbe nicht mehr dazu, wird sie zurueckgesetzt.
  function applyCatalogPick(nextManufacturerId: string, pickedMaterialId: string, nextColor: WishlistColor | null): void {
    // Wechselt der Hersteller, bleibt das Material nur, wenn dieser Hersteller es anbietet (wie im Spulen-Formular)
    const nextMaterialId = nextManufacturerId === manufacturerId ? pickedMaterialId : materialAfterManufacturerChange(materials, nextManufacturerId, pickedMaterialId);
    const nextManufacturerName = manufacturers.find((manufacturer) => manufacturer.id === nextManufacturerId)?.name ?? null;
    const nextMaterialName = materials.find((material) => material.id === nextMaterialId)?.name ?? null;
    const colorStillValid = nextColor && colorOptionsFor(nextManufacturerName, nextMaterialName, null, i18n.language).some((option) => option.name === nextColor.name);
    const keptColor = colorStillValid ? nextColor : null;
    setManufacturerId(nextManufacturerId);
    setMaterialId(nextMaterialId);
    setColor(keptColor);
    const combined = [nextManufacturerName, nextMaterialName, keptColor?.name].filter(Boolean).join(" ");
    if (combined) {
      autoTitle.current = combined;
      setTitle(combined);
    }
  }

  function suggestTitle(suggestion: string): void {
    if (suggestion && (title === "" || title === autoTitle.current)) {
      autoTitle.current = suggestion;
      setTitle(suggestion);
    }
  }

  function changeShopUrl(value: string): void {
    setShopUrl(value);
    suggestTitle(titleFromShopUrl(value));
  }

  // Ein automatisch aus Hersteller/Material/Farbe gebildeter Titel passt nicht zu Zubehoer
  function changeKind(next: WishlistKind): void {
    setKind(next);
    if (next === "ACCESSORY" && title !== "" && title === autoTitle.current) {
      autoTitle.current = titleFromShopUrl(shopUrl);
      setTitle(autoTitle.current);
    }
  }

  // Felder, die es fuer die jeweilige Art nicht gibt, werden leer geschickt
  function kindFields(): Pick<CreateWishlistItemInput, "kind" | "shopUrl" | "materialId" | "colorName" | "colorHex" | "delivery"> {
    if (kind === "ACCESSORY") {
      return { kind, shopUrl: shopUrl.trim() || null, materialId: null, colorName: null, colorHex: null, delivery: "ANY" };
    }
    return { kind, shopUrl: null, materialId: materialId || null, colorName: color?.name ?? null, colorHex: color?.hex ?? null, delivery };
  }

  function resetForm(): void {
    setKind("FILAMENT");
    setShopUrl("");
    autoTitle.current = "";
    setTitle("");
    setNote("");
    setQuantity("1");
    setManufacturerId(presetId);
    setMaterialId("");
    setColor(null);
    setDelivery("ANY");
    setError(null);
    setWisherId(myId ?? "");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!title.trim()) {
      setError(t("wishlist.titleRequired"));
      return;
    }
    if (kind === "ACCESSORY" && shopUrl.trim() && !isSafeShopUrl(shopUrl.trim())) {
      setError(t("wishlist.accessory.invalidUrl"));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const input: CreateWishlistItemInput = {
        title: title.trim(),
        note: note.trim() ? note.trim() : null,
        quantity: Number(quantity) || 1,
        manufacturerId: manufacturerId || null,
        ...kindFields()
      };
      const person = personToSend(wisherId, ownerId);
      if (person) {
        input.addedByUserId = person;
      }
      if (editing) {
        await apiRequest(`/wishlist/${editing.id}`, { method: "PATCH", body: JSON.stringify(input) });
      } else {
        await apiRequest("/wishlist", { method: "POST", body: JSON.stringify(input) });
      }
      resetForm();
      await onSaved();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t("wishlist.saveFailed"));
    } finally {
      setSubmitting(false);
    }
  }

  function cancel(): void {
    resetForm();
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true" aria-label={editing ? t("wishlist.editTitle") : t("wishlist.addTitle")}>
      <form onSubmit={(event) => void handleSubmit(event)} className="flex max-h-[92vh] w-full max-w-[640px] flex-col gap-3 overflow-y-auto rounded-xl border border-[var(--color-border)] bg-white p-6">
        <h2 className="text-lg font-bold">{editing ? t("wishlist.editTitle") : t("wishlist.addTitle")}</h2>
        <WishlistKindSwitch value={kind} onChange={changeKind} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex min-w-0 flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]">
            {t("spools.manufacturer")}
            <select
              value={manufacturerId}
              onChange={(event) => (kind === "ACCESSORY" ? setManufacturerId(event.target.value) : applyCatalogPick(event.target.value, materialId, color))}
              className={WISHLIST_INPUT_CLASS}
            >
              <option value="">{t("wishlist.anyManufacturer")}</option>
              {sortAlphabetically(manufacturers, (manufacturer) => manufacturer.name, i18n.language).map((manufacturer) => (
                <option key={manufacturer.id} value={manufacturer.id}>
                  {manufacturer.name}
                </option>
              ))}
            </select>
          </label>
          {kind === "FILAMENT" && (
            <>
            <WishlistMaterialSelect
              materials={materials}
              manufacturerId={manufacturerId}
              value={materialId}
              onChange={(next) => applyCatalogPick(manufacturerId, next, color)}
              className={WISHLIST_INPUT_CLASS}
            />
            <WishlistColorSelect
              value={color}
              onChange={(next) => applyCatalogPick(manufacturerId, materialId, next)}
              manufacturerName={manufacturerName}
              materialName={materialName}
              className={WISHLIST_INPUT_CLASS}
            />
            <label className="flex min-w-0 flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]">
              {t("wishlist.delivery.label")}
              <select value={delivery} onChange={(event) => setDelivery(toDelivery(event.target.value))} className={WISHLIST_INPUT_CLASS}>
                {sortAlphabetically(DELIVERY_OPTIONS, (option) => t(`wishlist.delivery.${option}`), i18n.language).map((option) => (
                  <option key={option} value={option}>
                    {t(`wishlist.delivery.${option}`)}
                  </option>
                ))}
              </select>
            </label>
            </>
          )}
          {kind === "ACCESSORY" && (
            <label className="flex min-w-0 flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)] sm:col-span-2">
              {t("wishlist.accessory.shopUrl")}
              <input type="url" value={shopUrl} onChange={(event) => changeShopUrl(event.target.value)} className={WISHLIST_INPUT_CLASS} />
              <span className="text-xs font-normal text-[var(--color-text-muted)]">{t("wishlist.accessory.shopUrlHint")}</span>
            </label>
          )}
          <label className="flex min-w-0 flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)] sm:col-span-2">
            {t("wishlist.itemTitle")}
            <input type="text" value={title} onChange={(event) => setTitle(event.target.value)} className={WISHLIST_INPUT_CLASS} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]">
            {t("wishlist.quantity")}
            <input type="number" min={1} value={quantity} onChange={(event) => setQuantity(event.target.value)} className={WISHLIST_INPUT_CLASS} />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]">
            {t("wishlist.note")}
            <input type="text" value={note} onChange={(event) => setNote(event.target.value)} className={WISHLIST_INPUT_CLASS} />
          </label>
          <WishlistPersonSelect people={people} value={wisherId} formerName={editing?.addedByName ?? null} onChange={setWisherId} className={WISHLIST_INPUT_CLASS} />
        </div>
        {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={cancel} className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium">
            {t("common.cancel")}
          </button>
          <button type="submit" disabled={submitting} className="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" style={{ backgroundColor: "var(--accent)" }}>
            {editing ? t("common.save") : t("wishlist.add")}
          </button>
        </div>
      </form>
    </div>
  );
}
