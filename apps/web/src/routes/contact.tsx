import { createFileRoute } from "@tanstack/react-router";
import { ContactContainer } from "@/modules/payments";

export const Route = createFileRoute("/contact")({
  component: ContactContainer,
});
