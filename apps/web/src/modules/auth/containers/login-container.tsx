import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { LanguageSelect } from "@/common/components/language-select";
import { useT } from "@/common/hooks/use-locale";
import { isIosApp } from "@/common/platform/native";
import { AuthCard } from "../components/auth-card";
import { CredentialsForm } from "../components/credentials-form";
import { GoogleButton } from "../components/google-button";
import { safeNext } from "../config/callback";
import { authErrorMessage } from "../config/messages";
import { useForgotPasswordLink, useGoogleSignIn, useSignIn, useWakeApi } from "../hooks/use-auth";

export function LoginContainer() {
  useWakeApi();
  const t = useT();
  const search = useSearch({ from: "/_auth/login" });
  const next = safeNext(search.next, window.location.origin);
  const signIn = useSignIn();
  const google = useGoogleSignIn(next);
  const onForgotPassword = useForgotPasswordLink();
  const navigate = useNavigate();

  return (
    <>
      <AuthCard
        title={t.auth.login.title}
        footer={
          <p>
            {t.auth.login.noAccount}{" "}
            <Link
              to="/signup"
              className="font-medium text-foreground underline-offset-4 hover:underline"
            >
              {t.auth.login.createAccount}
            </Link>
          </p>
        }
      >
        {!isIosApp() && (
          <GoogleButton
            pending={google.isPending}
            error={
              google.error?.message ?? (search.error && authErrorMessage({ code: search.error }))
            }
            onClick={() => google.mutate()}
          />
        )}
        <CredentialsForm
          mode="sign-in"
          onForgotPassword={onForgotPassword}
          error={signIn.error?.message}
          onSubmit={(values) => signIn.mutateAsync(values).then(() => navigate({ href: next }))}
        />
      </AuthCard>
      <div className="mt-6 flex justify-center">
        <LanguageSelect />
      </div>
    </>
  );
}
