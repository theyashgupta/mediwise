import { AppError } from "../../common/errors.js";
import { env } from "../../config/env.js";
import { supabase } from "../../lib/supabase.js";
import * as repo from "./credits.repo.js";

const noCreditsMessage = "You have no report credits left.";
const noFreeCreditMessage = "You have no free credits.";
const readsPerDay = 5;
const questionsPerRead = 5;
const questionsPerPack = 20;
const usersPerPage = 1000;

export async function getCreditBalance(userId: string) {
  return repo.findBalance(userId);
}

/** Reserve credit while a report waits for its job to debit. */
function hasFreeCredit(usage: repo.CreditUsage) {
  return usage.balance - usage.waiting >= 1;
}

/** Count pending debits against both limits to prevent bursts from overspending. */
export function assertCanAddReport(usage: repo.CreditUsage) {
  if (!hasFreeCredit(usage)) throw new AppError(402, noCreditsMessage);
  if (usage.readsToday + usage.waiting >= readsPerDay) {
    throw new AppError(429, `You can add ${readsPerDay} reports in one day. Try again tomorrow.`);
  }
}

/** A deleted owner stops the job quietly, while insufficient credit still fails the read. */
export async function chargeReport(reportId: string) {
  const result = await repo.debitReportCredit(reportId);
  if (!result) throw new AppError(402, noCreditsMessage);
  return result !== "deleted";
}

export async function refundReport(reportId: string) {
  await repo.refundReportCredit(reportId);
}

type QuestionsNextStep = "use_credit" | "buy" | "add_report";

/** Without payments or spare credit only a new report unlocks questions. */
function nextStepOf(freeCredit: boolean): QuestionsNextStep {
  if (freeCredit) return "use_credit";
  return env.PAYMENTS_ENABLED ? "buy" : "add_report";
}

const noQuestionsMessage: Record<QuestionsNextStep, string> = {
  use_credit: `You have no questions left. Use 1 credit to get ${questionsPerPack} more questions.`,
  buy: "You have no questions left. Buy credits to ask more questions.",
  add_report: `You have no questions left. Add a report to get ${questionsPerRead} more questions.`,
};

/** Clamp at zero because a refunded read can revoke questions already spent. */
export function questionsLeftOf(counts: repo.QuestionCounts) {
  return Math.max(
    0,
    counts.reads * questionsPerRead + counts.packs * questionsPerPack - counts.charged,
  );
}

export async function getQuestionsLeft(userId: string) {
  return questionsLeftOf(await repo.findQuestionCounts(userId));
}

export async function getQuestionState(userId: string) {
  const questionsLeft = await getQuestionsLeft(userId);
  const nextStep =
    questionsLeft >= 1 ? null : nextStepOf(hasFreeCredit(await repo.findCreditUsage(userId)));
  return { questionsLeft, nextStep };
}

export async function assertQuestionLeft(userId: string) {
  const { nextStep } = await getQuestionState(userId);
  if (nextStep) throw new AppError(402, noQuestionsMessage[nextStep]);
}

export async function takeQuestionPack(userId: string) {
  const credits = await repo.debitQuestionPack(
    userId,
    `${questionsPerPack} questions`,
    hasFreeCredit,
  );
  if (credits === undefined) {
    throw new AppError(
      402,
      env.PAYMENTS_ENABLED
        ? `${noFreeCreditMessage} Buy credits to get more questions.`
        : noFreeCreditMessage,
    );
  }
  return { credits, questionsLeft: await getQuestionsLeft(userId) };
}

export async function findUserIdByEmail(email: string) {
  const wanted = email.trim().toLowerCase();
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: usersPerPage });
    if (error) throw error;
    const user = data.users.find((candidate) => candidate.email?.toLowerCase() === wanted);
    if (user) return user.id;
    if (data.users.length < usersPerPage) throw new Error(`No account has the email ${email}`);
  }
}

export async function grantCredits(email: string, credits: number, note: string) {
  const userId = await findUserIdByEmail(email);
  await repo.insertGrant(userId, credits, note);
  return userId;
}
