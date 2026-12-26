import type { InferRequestType, InferResponseType } from "hono/client";
import type { api } from "@/lib/api";

export type EpisodeList = InferResponseType<(typeof api.profiles)[":id"]["episodes"]["$get"], 200>;
export type EpisodeItem = EpisodeList["episodes"][number];
export type Proposal = NonNullable<EpisodeList["proposal"]>;
export type EpisodeDetail = InferResponseType<(typeof api.episodes)[":id"]["$get"], 200>;
export type RepeatedMarker = EpisodeDetail["repeated"][number];

export type CreateEpisodeInput = InferRequestType<
  (typeof api.profiles)[":id"]["episodes"]["$post"]
>["json"];

export type UpdateEpisodeInput = InferRequestType<(typeof api.episodes)[":id"]["$patch"]>["json"];

export type ReportEpisodeInput = InferRequestType<
  (typeof api.reports)[":id"]["episode"]["$put"]
>["json"];
