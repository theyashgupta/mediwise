import { QueryClientProvider } from "@tanstack/react-query";
import { lazy, type ReactNode, Suspense } from "react";
import { listenForInstall } from "@/common/hooks/use-install-prompt";
import { useTheme } from "@/common/hooks/use-theme";
import { AfterFirstPaint } from "@/common/components/after-first-paint";
import { queryClient } from "@/config/query-client";
import { registerServiceWorker } from "./service-worker";

if (import.meta.env.MODE !== "native") {
  registerServiceWorker();
  listenForInstall();
}

const Toaster = lazy(() =>
  import("@/components/ui/sonner")
    .then(({ Toaster }) => ({ default: Toaster }))
    .catch(() => ({ default: () => <></> })),
);

function ThemedToaster() {
  const { theme } = useTheme();
  return (
    <Toaster
      theme={theme}
      offset={{ bottom: "calc(24px + env(safe-area-inset-bottom))" }}
      mobileOffset={{ bottom: "calc(16px + env(safe-area-inset-bottom))" }}
    />
  );
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <AfterFirstPaint>
        <Suspense fallback={null}>
          <ThemedToaster />
        </Suspense>
      </AfterFirstPaint>
    </QueryClientProvider>
  );
}
