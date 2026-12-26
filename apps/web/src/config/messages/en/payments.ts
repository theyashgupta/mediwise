import { plural } from "../plural";
import { formatCount } from "../locales";

export const payments = {
  policyLinks: {
    terms: "Terms of use",
    privacy: "Privacy policy",
    refunds: "Refund policy",
    contact: "Contact",
  },
  deletion: {
    title: "Delete your MediWise account",
    signIn: "Sign in to the MediWise app.",
    menu: "Select the circle at the top right.",
    settings: "Select Settings.",
    select: "Select Delete account.",
    type: "Type DELETE.",
    confirm: "Select Delete account again.",
    effect:
      "MediWise deletes your profiles, reports, uploaded files and sign-in. If a file removal fails, MediWise tries again. You cannot undo this.",
    family: "Remove one family profile",
    remove:
      "Open Profiles. Select the trash icon next to the family member’s name. Select Remove. MediWise deletes that profile, its reports and their files. It also deletes the assistant questions and answers about that profile. You keep your account.",
    unreadTitle: "Reports that MediWise cannot read",
    unread:
      "If MediWise cannot read a report and it has no results, MediWise deletes it. This happens at least 30 days after the last try.",
    kept: "What we keep",
    payments:
      "We keep payment records because tax law requires them. We also keep records of orders that you did not pay. We remove your account ID from these records. They keep the order ID and the payment ID. The payment provider can connect these IDs to you.",
    usage:
      "We keep credit records so that our accounts stay correct. We remove your account ID and our notes from them. They can contain report IDs, order IDs, payment IDs and refund IDs. We delete your assistant questions and answers, and the quality grades of the answers. We keep some assistant usage data, such as question counts and costs, with your account ID. When you delete your account, we delete that usage data about 90 days later.",
    record:
      "We keep one record for at least one year to show what we deleted. It includes the time, item counts and a one-way code from your account ID. It contains no name, email address or report value.",
    backups: "Our backup copies of the database can contain your data for up to 3 months.",
    help: "Request deletion by email",
    email: "Use your account email address to send a deletion request to ",
    reply: "We answer within 30 days.",
  },
  policy: {
    lastChange: (date: string) => `Last change: ${date}.`,
    version: (version: string) => `Version ${version}.`,
    washingtonLink: "Washington state consumer health data",
    copyright: (year: number, company: string) =>
      `© ${year} MediWise. MediWise is a brand of ${company}.`,
  },
  buy: {
    title: "Buy report credits",
    loadError: "We could not load the credit packs.",
    checkoutError: "The payment window did not open. Try again.",
    buy: "Buy",
    buyPack: (label: string) => `Buy ${label}`,
    opening: "Opening payment",
  },
  status: {
    waiting: "We are waiting for your bank to confirm the payment.",
    paid: (n: number) =>
      `Payment received. We added ${plural("en", n, { one: `${formatCount("en", n)} report credit`, other: `${formatCount("en", n)} report credits` })} to your account.`,
    late: "Your bank did not confirm the payment yet. Your credits show here when it does.",
  },
};
