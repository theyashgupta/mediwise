# Privacy notes

This file records what MediWise does with consent, with the data of family members and children, and what still needs a decision. MediWise is built to follow the DPDP Act 2023 and its rules, GDPR Article 9 for users in the EU and the UK, and the Washington My Health My Data Act. This file gives no legal advice. Source: `docs/research/features-2026-10.md`, Open items outside the ranking.

## What the app does

### Sign-out on one device (MEDI-262)

The app first deletes the session on the device. It then asks the server to revoke the session. If the access token expired, the app makes one refresh call. After a network or server error, this call can retry for about 30 seconds. If the refresh succeeds, the app repeats the request to revoke the session.

The server session can stay active if the device is offline, the server fails or the tab closes. The user sees no error. The app keeps no token for a later attempt.

The app pins `@supabase/auth-js` to version 2.120.1. After an API 401, the `signOut` override checks the session before local sign-out. It keeps the session if a temporary network or server error prevents a token refresh. The app calls three private methods, `_removeSession`, `_saveSession` and `_refreshAccessToken`. Tests in `lib/supabase.test.ts` fail if one of these methods changes. Check these methods and tests on each upgrade.

### Consent records (MEDI-165)

- Sign-up shows two separate boxes. Both are clear at the start, and the form does not submit until both are ticked.
  - `terms`: "I am 18 or older and I accept the Terms".
  - `health_data`: "I agree MediWise stores my health reports and sends them to Anthropic's AI to read, as the Privacy policy describes." This is the explicit health data consent.
- The `health_data` box names Anthropic to meet Apple guideline 5.1.2(i) (MEDI-218). It still names no country. A provider change needs a policy edit, a new policy version and a checkbox text change.
- Each consent is one row in `consent_records`: user id, kind, policy version, accepted time, withdrawn time, and the SHA-256 of the browser user agent. Row level security is on, with no policies.
- The third kind, `assistant_review`, is the review-month consent of the Ask page. Migration 0029 moved the rows of the old `assistant_consents` table here and dropped that table.
- The API sets the policy version (`policyVersion` in `packages/shared`). The client sends only the kinds, so no row has a version that the API did not set. A database check refuses an empty version.
- An email sign-up that starts a session stores the two rows right after the sign-up. The accepted time is the sign-up time.
- An email sign-up also stores `consent_version` in the Supabase user metadata. When the sign-up waits for email confirmation, or the store fails, the first visit to the upload page turns it into the two rows, with no second prompt. The metadata counts only while the user has no `terms` or `health_data` row.
- A Google or magic-link user has no metadata. The upload page shows the same two boxes before the first upload.
- `POST /reports`, `POST /reports/:id/uploaded` and `POST /reports/:id/retry` answer 403 with `missingConsent: "health_data"` when the user has no health data consent for the current version. The admin retry goes through the same check for the report owner.
- After a 403 on upload, the upload page shows the consent gate with the box clear. When the user agrees, the page sends the upload again with the same files.
- The JSON data download has every consent row. Account deletion deletes the rows, and the deletion log keeps their count (`consents`).
- The second box has 20 words, the limit of the copy rule.
- Withdrawal is account deletion. No code sets `withdrawn_at` yet. A row with a withdrawn time does not count.

### Policy version rule

- The policy version is the date of the last change to the privacy policy or the Terms, in the form `YYYY-MM-DD`.
- Change the date on every policy change. The policy pages show it at the top.
- When the version changes, only the `health_data` consent is asked again, before the next upload. A `terms` or `assistant_review` row counts for every later version.
- The policy text stays in English. Legal text needs a legal review before a translation (`docs/i18n.md`).

### Family member permission

- The profile form shows a required checkbox for every family profile: "I have this person's permission to add their reports".
- The API refuses a new family profile without the tick (`POST /profiles` answers 400).
- The API stores the time of the first tick in `profiles.permission_confirmed_at`. A later tick keeps the first time.
- Profiles made before MEDI-61 have no time. Home shows one prompt for them until the owner confirms. The prompt links to the Profiles page, where the owner can remove a profile.
- The self profile needs no tick and stores no time.

### Child profiles

- When the date of birth gives an age under 18, the form shows a second required checkbox: "I am this child's parent or guardian".
- The API refuses a new child profile, or a new date of birth under 18, without that tick.
- The API stores the time in `profiles.guardian_confirmed_at`.
- The age is 18 from the day of the 18th birthday. `isMinor` in `packages/shared` holds the rule.
- A child profile made before MEDI-61 also shows in the Home prompt, with a guardian line.

### Deletion log

- Account deletion (`DELETE /me`) writes one row to `deletion_log` in the same transaction that deletes the profiles.
- The row has the SHA-256 of the user id, the time, the scope (`account`) and the counts of profiles, reports, files and assistant questions. Rows from before MEDI-75 have no question count.
- The row has no name, email address, date of birth or report value.
- Row level security is on, with no policies. Only the API role and the service role can read the table.
- The retention sweep deletes a row 2 years after the deletion. Each row stays for at least one year and at most 2 years, so the policy line "We keep each deletion record for at least one year" stays true.
- The data download (`GET /me/export`) reads nothing from this table.

### Billing records after account deletion

- We keep paid orders for tax records and credits for accurate accounts. Unpaid orders also stay.
- Account deletion clears `payment_orders.user_id` before `credits_ledger.user_id` and `credits_ledger.note` in the same transaction. Operator notes can identify people.
- Payment and refund webhooks read the account ID under the order lock. A late webhook preserves the empty account ID.
- The ledger keeps `report_id` to distinguish report refunds from payment refunds. It keeps `payment_order_id` for accounting.
- The `storage_deletions` queue keeps `userId/reportId` paths for at least 130 minutes and until removal succeeds. During that time, `report_id` can link a ledger row to the account.
- Orders keep their IDs. The ledger keeps payment and refund IDs in `payment_ref`. We use these IDs and `provider_payment_id` to match provider events. Cashfree receives the order ID with the account ID and can link order and payment IDs to people.
- Migration 0035 applies the same cleanup to earlier account deletions. It matches the SHA-256 of each UTF-8 account ID against account entries in `deletion_log`.
- It also deletes grades through `assistant_questions.user_id`. The backfill cannot match accounts once their deletion log entries expire.
- The `assistant:review` tally excludes grades from deleted accounts. Record critical findings separately without personal data.

### Visit notes

- The owner can write one note per report, 1,000 characters or fewer, in `reports.note`. The note is free text and can hold health data.
- Claude never gets the note. The read job loads no note, and every prompt is built from engine output only. `process-report.job.test.ts` fails when a note reaches a Claude request.
- The note shows on the report page, the doctor export, the share-with-doctor page, the JSON data download and the CSV download (one `note` row per report).
- Account deletion and report deletion remove the note with its report row.

### Assistant questions

- A question to the assistant and its answer are health data. Each one is a row in `assistant_questions`, with row level security on and no policies.
- The prompt holds the stored values, studies, findings, links and episodes of one profile. It never holds a report note, an episode note or name, family history, the doctor who signed a study, the profile name, the date of birth, a file name or another profile. `assistant.service.db.test.ts` fails when one of these fields reaches a Claude request.
- The server log holds the question id, the outcome, the rule names, the tokens and the cost. It never holds the question, the answer, a marker key or a value.
- The JSON data download holds every question with its answer that the user did not clear.
- "Clear chat", profile deletion and account deletion remove the question text, the answer text and the refusal kind.
- The row stays with the user id, the model, the token counts, the cost, the charged flag and the time. Profile and account deletion also remove the profile from the row.
- The retention sweep deletes a cleared row 90 days after it was cleared. A charged row of an account that still has a profile stays, because questions left subtracts every charged question. A charged row of a deleted account goes after 90 days.
- These counts keep the question quota, the daily limit and the monthly Claude spend correct. The kept row holds no text.
- In the review month (`ASSISTANT_REVIEW=true`), an account asks only after it agrees to the review on the Ask page. `consent_records` keeps an `assistant_review` row with the time and the policy version.
- The maintainer reads a sample of questions and answers with `pnpm --filter @mediwise/api assistant:review`. The sample holds only questions asked after the account agreed. The command never shows a profile name or an email.
- Each verdict is a row in `assistant_reviews` with the question id, the verdict and the time. Account deletion removes the consent and all verdicts, including those for previously cleared questions. The data download includes the consent.
- Questions go to Anthropic, the same as report text. MediWise is built to follow the DPDP Act 2023 and Rules 2025. This note gives no legal advice.

### Retention sweep (MEDI-167)

- `read_usage` keeps the report ID and the model and token counts for each step. It stores no user ID or report content. Account deletion clears the user ID from the billing records. After the `storage_deletions` queue also removes the file paths of the account, the report ID links to no account. These records never expire.
- The job worker runs the sweep once per hour, inside its poll loop. No cron exists. The sweep runs only where `RUN_WORKER=true`.
- `jobs`: a done or failed job goes 30 days after its last update. A job of the current calendar month stays until the month ends, because the Claude spend cap counts it. A queued, running or paused job never goes.
- `jobs.error`: the sweep removes the text 7 days after the last update of the job. The error can quote report content.
- `assistant_questions`: see Assistant questions.
- `deletion_log`: see Deletion log.
- The sweep deletes drafts older than one hour for all accounts. It deletes failed reports only if they are older than 30 days and have no markers or studies. A job update for that report within the last 30 days restarts the waiting period. This preserves data from an earlier successful read.
- Deleting or skipping a file queues its storage path in the same transaction. After commit, the API or worker attempts removal. The sweep retries queued paths and leaves any path with a live file alone.
- Signed uploads can recreate an object for two hours. The queue keeps each path until a removal succeeds in a pass started more than 130 minutes after queueing. Storage failures leave the path queued.
- The sweep logs counts of jobs, cleared job errors, questions, deletion records, drafts and failed reports. Storage failures log only the batch size.

### Jobs and account deletion (MEDI-167)

- Migration 0031 filled `jobs.user_id` for older jobs from the payload or the report owner.
- Account deletion removes jobs without usage or token counts. For other jobs, it replaces the job ID and clears the user ID, payload and error.
- Completed reads still count. Unfinished jobs become failed. The original update time keeps Claude spend in the same month.
- If the app deletes a job during a read, a `lost_usage` job keeps the token counts for that attempt. This job has no report ID. For a deleted account, it also has no user ID.
- The usage row for a Hindi translation keeps the user ID and the report ID. Both IDs stay in the row after report deletion until the retention process removes the row. Account deletion clears both IDs.

### JSON data download (MEDI-273)

`GET /me/export` includes every profile the account owns. It includes episodes, reports, file details, markers, studies, measurements, findings and follow-ups. A link between reports appears only if the account owns both reports.

The download includes questions and answers the user has kept. The `charged` field shows whether a question counted toward the quota. For assistant questions, the download omits `rules`, `model`, `usage` and `costCents`. It also omits the consent record `id`.

The download also includes consent records, credit history, payment orders, report shares and the times people opened them. The credit history omits the operator note. The download omits storage paths, file hashes and share token hashes.

The download leaves out seven tables.

- `jobs` holds the internal work queue. A row can hold a user ID and temporary error text.
- `read_usage` holds the model and token counts for each step of a report read. It also holds the report ID.
- `marker_alias_suggestions` repeats marker names and units already in the download.
- `assistant_reviews` holds internal quality ratings for answers.
- `user_keys` holds secret encryption keys.
- `deletion_log` records a hash of the account ID only after account deletion.
- `storage_deletions` queues files for cleanup. It has no owner column. Each storage path contains the account ID.

### Data download with files (MEDI-167)

- `GET /me/export?files=1` returns the JSON download plus one download link for each original file that the user still has.
- Each link is a Supabase Storage signed URL that works for 5 minutes. `createSignedDownloadUrls` in `apps/api/src/lib/storage.ts` fixes the time, and no caller can change it.
- The link saves the file under the name the user uploaded. A file with no stored name keeps its storage name.
- Settings saves the JSON without the links and lists the files under the download button. To get new links, the user downloads the data again.
- A file that storage does not have, for example an upload the user did not finish, gets no link.

### Field encryption (MEDI-166)

- The API encrypts the free text and identity columns before it writes them: profile name, date of birth and year review intro; report title, note, narrative, translations, doctor questions and error; episode name, note and summary; finding title and body; file names; assistant question and answer.
- The cipher is AES-256-GCM from `node:crypto`, with a new random nonce for each value. A stored value reads `v1:<key id>:<nonce>:<ciphertext>:<tag>`. A changed value fails to decrypt and the API answers 500. It never shows the ciphertext.
- Each user has one random data key. The table `user_keys` holds it wrapped by a master key from the environment (`DATA_KEY_V1`). The master key is never in the database or the repository. The API and the scripts never log it, and DEPLOY.md never puts it on a command line.
- A copy of the database without the master key shows none of the encrypted columns. Other columns stay plaintext: the printed text of studies (including family history and the signing doctor), follow-up text, marker names, lab names, and the sign-in email in Supabase Auth. Supabase also encrypts the disk, but that does not help when the service role key, a backup or a query leaks.
- Marker values, units, ranges, statuses, scores, lab names, dates and the printed text of studies stay plaintext. Trends, scoring and the operator counts read them in SQL.
- The API decrypts in memory. Pages, the doctor share page, the CSV download and the JSON data download show plaintext, as before.
- Account deletion removes the user key in the same transaction. A database copy taken after the deletion cannot read that user's ciphertext. A backup taken before the deletion still holds the wrapped key, so with the master key it stays readable until the backup expires.
- Clear chat, profile deletion and account deletion store null in the question and answer columns, not an empty text.
- Error lines in the log, in `jobs.error` and from the operator scripts keep the failed SQL and the database message. They never keep the query values, so no value and no ciphertext reaches a log.

## Rule 10 timeline

Rule 10 covers the data of a child, which is a person under 18.

- If MeitY's shorter timeline is in force: **13 November 2026**.
- Else: **13 May 2027**.

The checkbox above is the first step. It does not verify who the parent or guardian is.

## Decisions still open

1. **Which timeline applies.** Check whether MeitY's shorter timeline is in force. That date sets the deadline for every item below.
2. **Verifiable consent for a child.** Today a parent or guardian confirms with a tick. Decide whether a tick is enough, or which check of the adult the app needs.
3. **An account owner under 18.** Since MEDI-165, sign-up asks the user to confirm an age of 18 or older. The app does not check the age. Decide whether a self-declared age is enough.
4. **A child who turns 18.** The guardian record stays on the profile. Decide whether the app asks the owner to confirm the person's own permission at 18.
5. **Unconfirmed profiles.** A profile without a permission time can still get new reports. Decide whether uploads stop until the owner confirms.
6. **How long the deletion log stays.** Decided in MEDI-167: 2 years. The retention sweep deletes older rows (see Deletion log).
7. **The hash in the deletion log.** A plain SHA-256 lets anyone with a user id find that user's row. Decide whether a keyed hash (a new secret) is needed.
8. **Removing one family profile.** Only account deletion writes a log row. Decide whether removing one profile also writes a row.
9. **EU and UK representatives.** GDPR Article 27 and the UK GDPR need a representative for a controller outside the EU and the UK. None is appointed. The policy names none.
10. **DPIA.** Health data processed at scale with an LLM needs a data protection impact assessment. None is written.
11. **SCCs with Anthropic and Render.** The policy says transfers use the standard contractual clauses. Sign the data processing agreements with the SCCs (and the UK Addendum) with Anthropic and Render, and add a transfer impact assessment for India.
12. **Zero data retention.** Ask Anthropic for zero data retention on the MediWise organisation. Today the default commercial retention applies.
13. **Other Claude calls without the health data consent.** Only a new report, its upload confirmation and a retry check the consent. The Ask page, the year in review and the episode summary still send stored values to Anthropic for an account with no consent record, for example an account made before MEDI-165. Decide whether these calls also need the consent and a gate on their pages.
