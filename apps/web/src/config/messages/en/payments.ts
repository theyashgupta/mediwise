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
    menu: "Select the circle at the top right.",
    settings: "Select Settings.",
    select: "Select Delete account.",
    type: "Type DELETE.",
    confirm: "Select Delete account again.",
    effect:
      "MediWise deletes your uploaded files, profiles, reports, other account data and sign-in. You cannot undo this.",
    family: "Remove one family profile",
    remove:
      "Open Family on your phone or Profiles on a larger screen. Select the trash icon next to the family member’s name. Select Remove. MediWise deletes that profile and its reports. You keep your account.",
    kept: "What we keep",
    payments: "We keep payment records because tax law requires them.",
    usage:
      "We keep credit records and some assistant usage data, including question counts and costs. We delete the questions and answers.",
    record:
      "We keep one record for at least one year to show what we deleted. It includes the time, item counts and a one-way code from your account ID. It contains no name, email address or report value.",
    help: "Can’t sign in?",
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
