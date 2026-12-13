import { useTranslation } from "react-i18next";
import { wishlistKindSchema, type WishlistKind } from "@filapilot/shared";

interface WishlistKindSwitchProps {
  value: WishlistKind;
  onChange: (kind: WishlistKind) => void;
}

// Art des Wunsches im Dialog: Filament oder Zubehoer & Ersatzteile.
export function WishlistKindSwitch({ value, onChange }: WishlistKindSwitchProps): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <fieldset className="flex flex-wrap gap-4 text-sm">
      <legend className="mb-1 font-medium text-[var(--color-text-secondary)]">{t("wishlist.kind.label")}</legend>
      {wishlistKindSchema.options.map((kind) => (
        <label key={kind} className="flex items-center gap-2">
          <input type="radio" name="wishlist-kind" value={kind} checked={value === kind} onChange={() => onChange(kind)} />
          {t(`wishlist.kind.${kind}`)}
        </label>
      ))}
    </fieldset>
  );
}
