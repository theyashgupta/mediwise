import { createFileRoute } from "@tanstack/react-router";
import { TermsContainer } from "@/modules/payments";

export const Route = createFileRoute("/terms")({
  component: TermsContainer,
});
