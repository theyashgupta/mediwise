import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { ErrorState } from "@/common/components/error-state";
import { LoadingState } from "@/common/components/loading-state";
import { Select, SelectItem } from "@/common/components/controls/select";
import { useT } from "@/common/hooks/use-locale";
import type { Theme } from "@/common/hooks/use-theme";
import { formatPlainDate } from "@/common/utils/date";
import { isLocale, localeNames, locales, type Locale } from "@/config/messages";
import { creditsLeftLabel } from "@/modules/credits";
import { contact } from "@/modules/payments";
import type { Profile } from "@/modules/profiles";
import {
  SettingActionRow,
  SettingControlRow,
  SettingPanel,
  SettingToggleRow,
  SettingValueRow,
} from "./setting-row";
import { SettingsGroup } from "./settings-group";
import { ThemeChoice } from "./theme-choice";

export type ProfileField = "dateOfBirth" | "sex" | "ancestry";

type ProfileSettingsProps = {
  self?: Profile;
  loading: boolean;
  onRetry: () => void;
  children: ReactNode;
  open?: ProfileField;
  controls: string;
  toggle: (field: ProfileField) => () => void;
  setToggle: (field: ProfileField, node: HTMLButtonElement | null) => void;
};

export function ProfileSettings({
  self,
  open,
  controls,
  toggle,
  setToggle,
  loading,
  onRetry,
  children,
}: ProfileSettingsProps) {
  const t = useT();
  const copy = t.settings;
  return (
    <SettingsGroup title={copy.profile.title} description={copy.profile.description}>
      {loading && <LoadingState variant="card" />}
      {!loading && !self && <ErrorState message={t.profiles.self.loadError} onRetry={onRetry} />}
      {self && (
        <>
          {(
            [
              [
                "dateOfBirth",
                t.profiles.form.dateOfBirth,
                self.dateOfBirth &&
                  `${formatPlainDate(self.dateOfBirth, { day: "numeric", month: "short", year: "numeric" })}${self.dateOfBirthApproximate ? ` (${t.profiles.approximate})` : ""}`,
              ],
              ["sex", t.profiles.form.sex, self.sex && t.profiles.sex[self.sex]],
              ["ancestry", t.profiles.form.ancestry, t.profiles.ancestry[self.ancestry]],
            ] as const
          ).map(([field, label, value]) => (
            <SettingToggleRow
              key={field}
              label={label}
              value={value || copy.notSet}
              open={open === field}
              controls={controls}
              onToggle={toggle(field)}
              ref={(node) => {
                setToggle(field, node);
              }}
            />
          ))}
          {open && <SettingPanel id={controls}>{children}</SettingPanel>}
        </>
      )}
    </SettingsGroup>
  );
}

export function CreditsSettings({ credits }: { credits: number }) {
  const t = useT();
  const copy = t.settings;
  return (
    <SettingsGroup title={copy.credits.title}>
      <div className="grid min-h-14 content-center px-4 py-3 lg:min-h-12 lg:py-2">
        <span className="font-medium">{creditsLeftLabel(credits)}</span>
        <span className="text-sm text-muted-foreground">{copy.credits.description}</span>
      </div>
      <Link
        to="/credits"
        className="flex min-h-14 items-center gap-3 px-4 py-3 text-primary transition-colors outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset lg:min-h-12 lg:py-2"
      >
        <span className="flex-1">
          {import.meta.env.MODE === "native" ? t.credits.title : copy.credits.more}
        </span>
        <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
      </Link>
    </SettingsGroup>
  );
}

type SecuritySettingsProps = {
  panelId: string;
  open: boolean;
  onToggle: () => void;
  googleLinked?: boolean;
  children: ReactNode;
};

export function SecuritySettings({
  panelId,
  open,
  onToggle,
  googleLinked,
  children,
}: SecuritySettingsProps) {
  const t = useT();
  const copy = t.settings;
  return (
    <SettingsGroup title={copy.security.title}>
      <SettingToggleRow
        label={t.auth.security.changePassword}
        open={open}
        controls={panelId}
        onToggle={onToggle}
      />
      {open && <SettingPanel id={panelId}>{children}</SettingPanel>}
      {googleLinked !== undefined && (
        <SettingValueRow
          label={t.auth.security.google}
          value={googleLinked ? copy.security.linked : copy.security.notLinked}
        />
      )}
    </SettingsGroup>
  );
}

type DisplaySettingsProps = {
  panelId: string;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  locale: Locale;
  setLocale: (locale: Locale) => void;
};

export function DisplaySettings({
  panelId,
  theme,
  setTheme,
  locale,
  setLocale,
}: DisplaySettingsProps) {
  const copy = useT().settings;
  return (
    <SettingsGroup title={copy.display.title}>
      <SettingControlRow
        label={copy.theme.label}
        hint={copy.display.themeHint}
        hintId={`${panelId}-theme-hint`}
        stack
      >
        <ThemeChoice theme={theme} onThemeChange={setTheme} describedBy={`${panelId}-theme-hint`} />
      </SettingControlRow>
      <SettingControlRow
        label={copy.display.language}
        hint={copy.display.languageHint}
        hintId={`${panelId}-language-hint`}
      >
        <Select
          aria-describedby={`${panelId}-language-hint`}
          value={locale}
          onValueChange={(value) => isLocale(value) && void setLocale(value)}
          aria-label={copy.display.language}
          className="h-11 w-36 md:h-10 lg:w-80"
          data-testid="language-select"
        >
          {locales.map((option) => (
            <SelectItem
              key={option}
              value={option}
              lang={option}
              data-testid={`language-option-${option}`}
            >
              {localeNames[option]}
            </SelectItem>
          ))}
        </Select>
      </SettingControlRow>
    </SettingsGroup>
  );
}

export function AboutSettings({ onDelete }: { onDelete: () => void }) {
  const copy = useT().settings;
  return (
    <>
      <SettingsGroup title={copy.about.title}>
        <SettingValueRow label={copy.about.brand} value={contact.brand} />
        <SettingValueRow label={copy.about.company} value={contact.businessName} />
        <SettingValueRow
          label={copy.about.email}
          wrap
          value={
            <a
              href={`mailto:${contact.email}`}
              className="text-primary underline-offset-4 hover:underline"
            >
              {contact.email}
            </a>
          }
        />
      </SettingsGroup>
      <SettingsGroup label={copy.data.delete}>
        <SettingActionRow
          label={copy.data.delete}
          hint={copy.data.deleteHint}
          destructive
          onClick={onDelete}
        />
      </SettingsGroup>
    </>
  );
}
