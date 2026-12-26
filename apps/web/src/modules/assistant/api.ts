import { api, request, send } from "@/lib/api";
import type { QuestionInput } from "./types";

export async function askQuestion(profileId: string, json: QuestionInput) {
  return request(api.profiles[":id"].questions.$post({ param: { id: profileId }, json }));
}

export async function clearQuestions(profileId: string) {
  return send(api.profiles[":id"].questions.$delete({ param: { id: profileId } }));
}

export async function flagQuestion(id: string) {
  return request(api.questions[":id"].flag.$post({ param: { id } }));
}

export async function giveReviewConsent() {
  return send(api.me.consents.$post({ json: { kinds: ["assistant_review"] } }));
}

export async function listQuestions(profileId: string) {
  return request(api.profiles[":id"].questions.$get({ param: { id: profileId } }));
}

export async function takeQuestionPack() {
  return request(api.me["question-packs"].$post());
}
