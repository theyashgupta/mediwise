import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Select, SelectItem } from "@/common/components/controls/select";
import { ErrorState } from "@/common/components/error-state";
import { LoadingState } from "@/common/components/loading-state";
import { PageHeader } from "@/common/components/page-header";
import { setLocale, useLocale, useT } from "@/common/hooks/use-locale";
import { useTheme } from "@/common/hooks/use-theme";
import { formatPlainDate } from "@/common/utils/date";
import { isLocale, localeNames, locales } from "@/config/messages";
import { SecurityContainer, useSession, useSignOut } from "@/modules/auth";
import { creditsLeftLabel } from "@/modules/credits";
import { useMe, useMeMutations } from "@/modules/me";
import { contact } from "@/modules/payments";
import {
  SelfProfileContainer,
  useActiveProfile,
  useProfileCsv,
  useProfiles,
} from "@/modules/profiles";
import { DataActions } from "../components/data-actions";
import { DeleteAccountDialog } from "../components/delete-account-dialog";
import { NameForm } from "../components/name-form";
import {
  SettingActionRow,
  SettingControlRow,
  SettingPanel,
  SettingToggleRow,
  SettingValueRow,
} from "../components/setting-row";
import { SettingsGroup } from "../components/settings-group";
import { ThemeChoice } from "../components/theme-choice";

type ProfileField = "dateOfBirth" | "sex" | "ancestry";
type OpenField = "name" | "password" | ProfileField;

const profileFields: readonly OpenField[] = ["dateOfBirth", "sex", "ancestry"];

export function SettingsContainer() {
  const me = useMe();
  const profiles = useProfiles();
  const { profile: active } = useActiveProfile();
  const csv = useProfileCsv();
  const session = useSession();
  const { update, download, remove } = useMeMutations();
  const { theme, setTheme } = useTheme();
  const locale = useLocale();
  const signOut = useSignOut();
  const [open, setOpen] = useState<OpenField>();
  const [deleting, setDeleting] = useState(false);
  const panelId = useId();
  const t = useT();
  const copy = t.settings;
  const self = profiles.data?.find((profile) => profile.isSelf);
  const googleLinked = session?.user.identities?.some((identity) => identity.provider === "google");

  const toggles = useRef<Partial<Record<OpenField, HTMLButtonElement | null>>>({});
  const profileOpen = open !== undefined && profileFields.includes(open);
  const panel = (field: "name" | "password" | "profile") => `${panelId}-${field}`;

  /**
   * Opens or closes the panel of one row.
   *
   * @remarks
   * Date of birth, Sex and Ancestry share one panel, so a tap on another of those rows keeps the panel open
   * and moves the open state to the tapped row.
   */
  const toggle = (field: OpenField) => () => {
    if (open === field) {
      setOpen(undefined);
      return;
    }
    if (field === "name") update.reset();
    setOpen(field);
  };

  /** Closes the open panel after a save and gives focus back to the row that opened it. */
  const closeSaved = () => {
    if (open) toggles.current[open]?.focus();
    setOpen(undefined);
  };

  function confirmDelete() {
    remove.mutate(undefined, {
      onSuccess: () => {
        setDeleting(false);
        toast.success(copy.accountDeleted);
        signOut.mutate();
      },
    });
  }

  return (
    <>
      <PageHeader title={copy.title} />
      <div className="max-w-5xl space-y-8 lg:space-y-10">
        <SettingsGroup title={copy.identity.title}>
          {me.isPending && <LoadingState variant="card" />}
          {me.isError && <ErrorState message={copy.loadError} onRetry={() => me.refetch()} />}
          {me.data && (
            <>
              <SettingToggleRow
                label={copy.nameForm.name}
                value={me.data.name}
                open={open === "name"}
                controls={panel("name")}
                onToggle={toggle("name")}
                ref={(node) => {
                  toggles.current.name = node;
                }}
              />
              {open === "name" && (
                <SettingPanel id={panel("name")}>
                  <NameForm
                    name={me.data.name}
                    submitting={update.isPending}
                    error={update.error?.message}
                    onSubmit={(input) =>
                      update.mutate(input, {
                        onSuccess: () => {
                          toast.success(copy.nameSaved);
                          closeSaved();
                        },
                      })
                    }
                  />
                </SettingPanel>
              )}
              <SettingValueRow label={copy.nameForm.email} value={me.data.email} />
            </>
          )}
        </SettingsGroup>

        <SettingsGroup title={copy.profile.title} description={copy.profile.description}>
          {profiles.isPending && <LoadingState variant="card" />}
          {!profiles.isPending && !self && (
            <ErrorState message={t.profiles.self.loadError} onRetry={() => profiles.refetch()} />
          )}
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
                  controls={panel("profile")}
                  onToggle={toggle(field)}
                  ref={(node) => {
                    toggles.current[field] = node;
                  }}
                />
              ))}
              {profileOpen && (
                <SettingPanel id={panel("profile")}>
                  <SelfProfileContainer onSaved={closeSaved} />
                </SettingPanel>
              )}
            </>
          )}
        </SettingsGroup>

        {me.data && (
          <SettingsGroup title={copy.credits.title}>
            <div className="grid min-h-14 content-center px-4 py-3 lg:min-h-12 lg:py-2">
              <span className="font-medium">{creditsLeftLabel(me.data.credits)}</span>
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
        )}

        <SettingsGroup title={copy.security.title}>
          <SettingToggleRow
            label={t.auth.security.changePassword}
            open={open === "password"}
            controls={panel("password")}
            onToggle={toggle("password")}
          />
          {open === "password" && (
            <SettingPanel id={panel("password")}>
              <SecurityContainer />
            </SettingPanel>
          )}
          {session && (
            <SettingValueRow
              label={t.auth.security.google}
              value={googleLinked ? copy.security.linked : copy.security.notLinked}
            />
          )}
        </SettingsGroup>

        <SettingsGroup title={copy.display.title}>
          <SettingControlRow
            label={copy.theme.label}
            hint={copy.display.themeHint}
            hintId={`${panelId}-theme-hint`}
            stack
          >
            <ThemeChoice
              theme={theme}
              onThemeChange={setTheme}
              describedBy={`${panelId}-theme-hint`}
            />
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

        <SettingsGroup title={copy.data.title}>
          <DataActions
            downloading={download.isPending}
            files={download.data?.files ?? []}
            error={download.error?.message}
            onDownload={() => download.mutate()}
            csv={
              active && {
                caption: t.profiles.rowsFor(t.profiles.rows(active.valueCount), active.name),
                downloading: csv.isPending,
                error: csv.error?.message,
                onDownload: () => csv.mutate(active),
              }
            }
          />
        </SettingsGroup>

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
            onClick={() => {
              remove.reset();
              setDeleting(true);
            }}
          />
        </SettingsGroup>
      </div>
      <DeleteAccountDialog
        open={deleting}
        deleting={remove.isPending}
        error={remove.error?.message}
        onConfirm={confirmDelete}
        onOpenChange={setDeleting}
      />
    </>
  );
}
