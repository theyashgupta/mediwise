import { createFileRoute } from "@tanstack/react-router";
import { AskContainer, validateAskSearch } from "@/modules/assistant";

export const Route = createFileRoute("/_app/ask")({
  validateSearch: validateAskSearch,
  component: AskContainer,
});
