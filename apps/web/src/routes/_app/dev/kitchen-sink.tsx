import { createFileRoute } from "@tanstack/react-router";
import { devOnly, KitchenSink } from "@/modules/kitchen-sink";

export const Route = createFileRoute("/_app/dev/kitchen-sink")({
  beforeLoad: devOnly,
  component: KitchenSink,
});
