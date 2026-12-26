import type { UpdateMeInput } from "@mediwise/shared";
import { AppError } from "../../common/errors.js";
import { env } from "../../config/env.js";
import { hashUserId } from "../../db/deleted-accounts.js";
import { deleteSignIn } from "../../lib/delete-sign-in.js";
import { createSignedDownloadUrls } from "../../lib/storage.js";
import { isReviewRequired } from "../assistant/index.js";
import { hasConsent } from "../consents/index.js";
import { getCreditBalance, getQuestionsLeft, getQuestionState } from "../credits/index.js";
import { ensureSelfProfile } from "../profiles/index.js";
import { drainStorageDeletions } from "../storage-deletions/index.js";
import * as repo from "./me.repo.js";

export async function getMe(userId: string, email: string, googleName?: string) {
  await ensureSelfProfile(userId, email, googleName);
  const enabled = env.ASSISTANT_ENABLED;
  const reviewRequired = isReviewRequired();
  const [name, credits, { questionsLeft, nextStep }, consented] = await Promise.all([
    repo.findSelfName(userId),
    getCreditBalance(userId),
    enabled
      ? getQuestionState(userId)
      : getQuestionsLeft(userId).then((left) => ({ questionsLeft: left, nextStep: null })),
    reviewRequired ? hasConsent(userId, "assistant_review") : false,
  ]);
  return {
    userId,
    email,
    name: name ?? userId,
    credits,
    questionsLeft,
    assistant: { enabled, outOfQuestions: nextStep, reviewRequired, consented },
  };
}

export async function updateMe(userId: string, email: string, input: UpdateMeInput) {
  await ensureSelfProfile(userId, email);
  return { userId, email, name: (await repo.updateSelfName(userId, input.name)) ?? input.name };
}

/** Commit retry records before storage cleanup and remove auth last so database failures leave sign-in available. */
export async function deleteMe(userId: string) {
  await repo.deleteAllByOwner(userId, { userIdHash: hashUserId(userId) });
  await drainStorageDeletions();
  const error = await deleteSignIn(userId);
  if (error) throw new AppError(502, "We deleted your data but not your sign-in. Try again.");
}

/** Five-minute exports use storage names for files predating original name capture. */
async function signFiles(rows: Awaited<ReturnType<typeof repo.exportByOwner>>["files"]) {
  const signed = await createSignedDownloadUrls(
    rows.map((row) => ({ ...row, name: row.name ?? row.path.split("/").at(-1)! })),
  );
  return signed.map(({ reportId, name, url }) => ({ reportId, name, url }));
}

export async function exportMe(userId: string, withFiles = false) {
  const { data, files: rows } = await repo.exportByOwner(userId, withFiles);
  const files = withFiles ? await signFiles(rows) : undefined;
  return { exportedAt: new Date().toISOString(), ...data, ...(files && { files }) };
}
