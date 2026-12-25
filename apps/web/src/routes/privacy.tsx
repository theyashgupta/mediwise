import { createFileRoute } from "@tanstack/react-router";
import { PrivacyContainer } from "@/modules/payments";

export const Route = createFileRoute("/privacy")({
  component: PrivacyContainer,
});
