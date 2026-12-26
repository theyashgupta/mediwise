import { createFileRoute } from "@tanstack/react-router";
import { DeleteAccountContainer } from "@/modules/payments";

export const Route = createFileRoute("/delete-account")({ component: DeleteAccountContainer });
