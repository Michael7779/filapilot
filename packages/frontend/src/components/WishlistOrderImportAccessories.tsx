import { useTranslation } from "react-i18next";
import type { OrderImportAccessoryLine, OrderImportPreview } from "@filapilot/shared";
import { formatEuro } from "../lib/formatEuro.js";
import { NEW_WISH, SKIP_LINE, type AccessoryChoice, type AccessoryChoices } from "../lib/orderImport.js";
import { sortAlphabetically } from "../lib/sortAlphabetically.js";
import { WishlistGiftTag } from "./WishlistGiftTag.js";
import { WISHLIST_INPUT_CLASS } from "./wishlistFormParts.js";

interface AccessoriesProps {
  preview: OrderImportPreview;
  choices: AccessoryChoices;
  onChange: (index: number, patch: Partial<AccessoryChoice>) => void;
}

interface RowProps {
  line: OrderImportAccessoryLine;
  choice: AccessoryChoice;
  preview: OrderImportPreview;
  // Wuensche, die schon bei einer anderen Position gewaehlt sind
  taken: ReadonlySet<string>;
  onChange: (patch: Partial<AccessoryChoice>) => void;
}

function AccessoryRow({ line, choice, preview, taken, onChange }: RowProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const wishes = preview.accessoryWishes.filter((wish) => wish.quantity <= line.quantity && !taken.has(wish.itemId));
  const targets = sortAlphabetically(
    [
      { value: NEW_WISH, label: t("wishlist.orderImport.newWish") },
      { value: SKIP_LINE, label: t("wishlist.orderImport.skip") },
      ...wishes.map((wish) => ({ value: wish.itemId, label: t("wishlist.orderImport.existingWish", { title: wish.title, name: wish.wisherName, quantity: wish.quantity }) }))
    ],
    (target) => target.label,
    i18n.language
  );
  const chosen = preview.accessoryWishes.find((wish) => wish.itemId === choice.target);
  const needsOwner = choice.target === NEW_WISH || (chosen !== undefined && chosen.quantity < line.quantity);
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-[var(--color-border)] p-3">
      <div className="flex flex-wrap items-center gap-2 font-medium">
        <span className="tabular-nums">{line.quantity}x</span>
        {line.label}
        {line.gift && <WishlistGiftTag />}
        <span className="text-xs font-normal text-[var(--color-text-muted)]">
          {line.variantLabel} · {t("wishlist.orderImport.unitPrice", { price: formatEuro(line.unitPriceCents, i18n.language) })}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select value={choice.target} aria-label={t("wishlist.orderImport.target")} onChange={(event) => onChange({ target: event.target.value })} className={`${WISHLIST_INPUT_CLASS} max-w-full`}>
          {targets.map((target) => (
            <option key={target.value} value={target.value}>
              {target.label}
            </option>
          ))}
        </select>
        {needsOwner && (
          <select value={choice.forUserId} aria-label={t("wishlist.orderImport.forWhom")} onChange={(event) => onChange({ forUserId: event.target.value })} className={WISHLIST_INPUT_CLASS}>
            <option value="">{t("wishlist.orderImport.forMe")}</option>
            {sortAlphabetically(preview.users, (user) => user.name, i18n.language).map((user) => (
              <option key={user.id} value={user.id}>
                {user.name}
              </option>
            ))}
          </select>
        )}
      </div>
    </li>
  );
}

// Zubehoer und Ersatzteile der Bestaetigung: je Position der passende Wunsch, ein neuer Wunsch oder weglassen.
export function WishlistOrderImportAccessories({ preview, choices, onChange }: AccessoriesProps): React.JSX.Element | null {
  const { t } = useTranslation();
  // Schon vollstaendig uebernommen: nichts mehr auszuwaehlen
  if (preview.accessoryLines.length === 0 || (preview.alreadyImported && preview.accessoriesImported)) {
    return null;
  }
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{t("wishlist.orderImport.accessories")}</h3>
      <ul className="flex flex-col gap-2">
        {preview.accessoryLines.map((line) => {
          const choice = choices[line.index] ?? { target: NEW_WISH, forUserId: "" };
          const taken = new Set(Object.entries(choices).filter(([index]) => Number(index) !== line.index).map(([, other]) => other.target));
          return <AccessoryRow key={line.index} line={line} choice={choice} preview={preview} taken={taken} onChange={(patch) => onChange(line.index, patch)} />;
        })}
      </ul>
    </div>
  );
}
