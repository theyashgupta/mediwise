import { contact } from "@mediwise/shared";
import { PageHeader } from "@/common/components/page-header";
import type { Messages } from "@/config/messages";
import { PolicyFrame } from "./policy-page";

type DeleteAccountPageProps = { copy: Messages["payments"]["deletion"] };

export function DeleteAccountPage({ copy }: DeleteAccountPageProps) {
  return (
    <PolicyFrame>
      <main className="min-w-0 space-y-10 wrap-anywhere [&_h2]:text-xl [&_h2]:font-medium">
        <PageHeader title={copy.title} />
        <section className="space-y-3">
          <ol className="list-decimal space-y-1 pl-6">
            <li>{copy.signIn}</li>
            <li>{copy.menu}</li>
            <li>{copy.settings}</li>
            <li>{copy.select}</li>
            <li>{copy.type}</li>
            <li>{copy.confirm}</li>
          </ol>
          <p>{copy.effect}</p>
        </section>
        <section className="space-y-3">
          <h2>{copy.help}</h2>
          <p>
            {copy.email}
            <a
              className="font-medium underline underline-offset-4"
              href={`mailto:${contact.email}`}
            >
              {contact.email}
            </a>
          </p>
          <p>{copy.reply}</p>
        </section>
        <section className="space-y-3">
          <h2>{copy.family}</h2>
          <p>{copy.remove}</p>
        </section>
        <section className="space-y-3">
          <h2>{copy.unreadTitle}</h2>
          <p>{copy.unread}</p>
        </section>
        <section className="space-y-3">
          <h2>{copy.kept}</h2>
          <p>{copy.payments}</p>
          <p>{copy.usage}</p>
          <p>{copy.record}</p>
          <p>{copy.backups}</p>
        </section>
      </main>
    </PolicyFrame>
  );
}
