import { toast } from "sonner";
import { LoadingState } from "@/common/components/loading-state";
import { useT } from "@/common/hooks/use-locale";
import { PasswordForm } from "../components/password-form";
import { useUpdatePassword } from "../hooks/use-auth";
import { useSession } from "../hooks/use-session";

export function SecurityContainer() {
  const t = useT();
  const session = useSession();
  const update = useUpdatePassword();

  if (!session) return <LoadingState variant="card" />;

  return (
    <PasswordForm
      key={update.isSuccess ? update.submittedAt : 0}
      submitting={update.isPending}
      error={update.error?.message}
      onSubmit={({ password }) =>
        update.mutate(password, { onSuccess: () => toast.success(t.auth.passwordChanged) })
      }
    />
  );
}
