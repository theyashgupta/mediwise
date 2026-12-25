import { createFileRoute } from "@tanstack/react-router";
import { RefundsContainer } from "@/modules/payments";

export const Route = createFileRoute("/refunds")({
  component: RefundsContainer,
});
