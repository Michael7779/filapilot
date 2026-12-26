import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { PROFILE_RATING_KEYS, type MaterialProfileEntry } from "@filapilot/shared";
import { profileHints } from "../lib/profileHints.js";
import { HeatTemperature, ProfileTag, RatingBars } from "./ProfileBits.js";

// Aufklappbarer Bereich unter einer Spule: die Eigenschaften der Materialart (Bewertungen, Hinweise, wofuer sie taugt) und ein Link zum Vergleich.
export function MaterialProfileSummary({ profile }: { profile: MaterialProfileEntry }): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <details className="group mt-1 text-xs">
      <summary className="w-fit cursor-pointer select-none font-medium" style={{ color: "var(--accent)" }}>
        {t("spools.profile.title", { type: profile.type })}
      </summary>
      <div className="mt-2 flex w-full max-w-xl flex-col gap-2 rounded-lg border border-[var(--color-border)] bg-white p-3">
        <div className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
          {PROFILE_RATING_KEYS.map((key) => (
            <div key={key} className="flex items-center justify-between gap-2">
              <span className="text-[var(--color-text-secondary)]">{t(`compare.row.${key}`)}</span>
              <span className="flex items-center gap-2">
                {key === "heatResistance" && <HeatTemperature celsius={profile.heatResistanceC} />}
                <RatingBars value={profile[key]} />
              </span>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {profileHints(profile).map((hint) => (
            <ProfileTag key={hint.key} text={t(hint.textKey)} warn={hint.warn} />
          ))}
        </div>
        <p className="text-[var(--color-text-secondary)]">
          {t("spools.profile.temps", { nozzle: `${profile.nozzleMinC}–${profile.nozzleMaxC}`, bed: `${profile.bedMinC}–${profile.bedMaxC}` })}
        </p>
        {profile.useCases && (
          <p className="text-[var(--color-text-secondary)]">
            <span className="text-[var(--color-text-muted)]">{t("compare.row.useCases")}: </span>
            {profile.useCases}
          </p>
        )}
        <Link to={`/vergleich?typ=${encodeURIComponent(profile.type)}`} className="w-fit font-medium" style={{ color: "var(--accent)" }}>
          {t("spools.profile.compare")}
        </Link>
      </div>
    </details>
  );
}
