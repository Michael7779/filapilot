import { useTranslation } from "react-i18next";
import type { OrderImportPreview, OrderImportPreviewLine } from "@filapilot/shared";
import { formatEuro } from "../lib/formatEuro.js";
import { toDeliveryChoice, type ImportChoices, type LineChoice } from "../lib/orderImport.js";
import { sortAlphabetically } from "../lib/sortAlphabetically.js";
import { ColorDot } from "./SpoolViews.js";
import { WishlistGiftTag } from "./WishlistGiftTag.js";
import { WISHLIST_INPUT_CLASS } from "./wishlistFormParts.js";

interface WishlistOrderImportListProps {
  preview: OrderImportPreview;
  choices: ImportChoices;
  onChange: (index: number, patch: Partial<LineChoice>) => void;
}

interface LineProps {
  line: OrderImportPreviewLine;
  choice: LineChoice;
  users: OrderImportPreview["users"];
  onChange: (patch: Partial<LineChoice>) => void;
}

function ColorChoice({ line, choice, onChange }: Pick<LineProps, "line" | "choice" | "onChange">): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const options = sortAlphabetically(line.colorOptions, (option) => option.name, i18n.language);
  if (options.length === 0) {
    return (
      <input
        value={choice.colorName}
        maxLength={60}
        placeholder={t("wishlist.orderImport.colorPlaceholder")}
        aria-label={t("wishlist.orderImport.color")}
        onChange={(event) => onChange({ colorName: event.target.value })}
        className={WISHLIST_INPUT_CLASS}
      />
    );
  }
  return (
    <select value={choice.colorName} aria-label={t("wishlist.orderImport.color")} onChange={(event) => onChange({ colorName: event.target.value })} className={WISHLIST_INPUT_CLASS}>
      <option value="" disabled>
        {t("wishlist.orderImport.chooseColor")}
      </option>
      {options.map((option) => (
        <option key={option.name} value={option.name}>
          {option.name}
        </option>
      ))}
    </select>
  );
}

function LineRow({ line, choice, users, onChange }: LineProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const sortedUsers = sortAlphabetically(users, (user) => user.name, i18n.language);
  const hex = line.colorOptions.find((option) => option.name === choice.colorName)?.hex ?? line.colorHex;
  const needsOwner = line.problems.length > 0 || line.leftover > 0;
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-[var(--color-border)] p-3">
      <div className="flex flex-wrap items-center gap-2 font-medium">
        {hex && <ColorDot hex={hex} size="h-3 w-3" />}
        <span className="tabular-nums">{line.quantity}x</span>
        {line.materialName}
        {line.gift && <WishlistGiftTag />}
        <span className="text-xs font-normal text-[var(--color-text-muted)]">
          {line.variantLabel} · {t("wishlist.orderImport.unitPrice", { price: formatEuro(line.unitPriceCents, i18n.language) })}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ColorChoice line={line} choice={choice} onChange={onChange} />
        <select
          value={choice.delivery}
          aria-label={t("wishlist.delivery.label")}
          onChange={(event) => onChange({ delivery: toDeliveryChoice(event.target.value) })}
          className={WISHLIST_INPUT_CLASS}
        >
          <option value="" disabled>
            {t("wishlist.orderImport.chooseDelivery")}
          </option>
          <option value="REFILL">{t("wishlist.delivery.REFILL")}</option>
          <option value="SPOOL">{t("wishlist.delivery.SPOOL")}</option>
        </select>
      </div>
      {line.problems.length === 0 && line.matches.length > 0 && (
        <div className="text-xs text-[var(--color-text-secondary)]">{t("wishlist.orderImport.matches", { names: line.matches.map((match) => `${match.wisherName} (${match.quantity}x)`).join(", ") })}</div>
      )}
      {line.problems.length > 0 && <div className="text-xs text-[var(--color-warning)]">{t("wishlist.orderImport.matchLater")}</div>}
      {needsOwner && (
        <label className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-text-secondary)]">
          {line.problems.length === 0 ? t("wishlist.orderImport.leftover", { count: line.leftover }) : t("wishlist.orderImport.forWhomIfNoWish")}
          <select value={choice.forUserId} aria-label={t("wishlist.orderImport.forWhom")} onChange={(event) => onChange({ forUserId: event.target.value })} className={WISHLIST_INPUT_CLASS}>
            <option value="">{t("wishlist.orderImport.forMe")}</option>
            {sortedUsers.map((user) => (
              <option key={user.id} value={user.id}>
                {user.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </li>
  );
}

// Positionen der Bestellbestaetigung: je Position Farbe und Lieferform (falls nicht erkannt), welche Wuensche sie erfuellt und
// fuer wen ein Rest ohne Wunsch angelegt wird.
export function WishlistOrderImportList({ preview, choices, onChange }: WishlistOrderImportListProps): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex max-h-[45vh] flex-col gap-2 overflow-y-auto">
        {(preview.alreadyImported ? [] : preview.lines).map((line) => (
          <LineRow key={line.index} line={line} choice={choices[line.index] ?? { colorName: "", delivery: "", forUserId: "" }} users={preview.users} onChange={(patch) => onChange(line.index, patch)} />
        ))}
      </ul>
      {preview.ignoredLines.length > 0 && <p className="text-xs text-[var(--color-text-muted)]">{t("wishlist.orderImport.ignored", { items: preview.ignoredLines.join(", ") })}</p>}
    </div>
  );
}
