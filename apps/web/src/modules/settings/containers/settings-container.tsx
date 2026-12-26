import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { ErrorState } from "@/common/components/error-state";
import { LoadingState } from "@/common/components/loading-state";
import { PageHeader } from "@/common/components/page-header";
import { setLocale, useLocale, useT } from "@/common/hooks/use-locale";
import { useTheme } from "@/common/hooks/use-theme";
import { SecurityContainer, useSession, useSignOut } from "@/modules/auth";
import { useMe, useMeMutations } from "@/modules/me";
import {
  SelfProfileContainer,
  useActiveProfile,
  useProfileCsv,
  useProfiles,
} from "@/modules/profiles";
import { DataActions } from "../components/data-actions";
import { DeleteAccountDialog } from "../components/delete-account-dialog";
import { NameForm } from "../components/name-form";
import { SettingPanel, SettingToggleRow, SettingValueRow } from "../components/setting-row";
import { SettingsGroup } from "../components/settings-group";
import {
  AboutSettings,
  CreditsSettings,
  DisplaySettings,
  ProfileSettings,
  type ProfileField,
  SecuritySettings,
} from "../components/settings-sections";

type OpenField = "name" | "password" | ProfileField;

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
  const openProfileField = open === "name" || open === "password" ? undefined : open;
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

        <ProfileSettings
          self={self}
          loading={profiles.isPending}
          onRetry={() => profiles.refetch()}
          open={openProfileField}
          controls={panel("profile")}
          toggle={toggle}
          setToggle={(field, node) => {
            toggles.current[field] = node;
          }}
        >
          <SelfProfileContainer onSaved={closeSaved} />
        </ProfileSettings>

        {me.data && <CreditsSettings credits={me.data.credits} />}
        <SecuritySettings
          open={open === "password"}
          panelId={panel("password")}
          onToggle={toggle("password")}
          googleLinked={session ? !!googleLinked : undefined}
        >
          <SecurityContainer />
        </SecuritySettings>
        <DisplaySettings
          panelId={panelId}
          theme={theme}
          setTheme={setTheme}
          locale={locale}
          setLocale={setLocale}
        />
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

        <AboutSettings
          onDelete={() => {
            remove.reset();
            setDeleting(true);
          }}
        />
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
