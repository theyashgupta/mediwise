# MedGemma 2 E4B report evaluation

Can MedGemma read the printed results and write both report narratives with the current prompts?
The evaluation uses the same tools, validators and retries as the product.
It sends only made-up data.

## Results

<!-- results:start -->

### Text

| Report | Backend  | Model          | Mode | Answer via | Valid JSON first / final | Found of total | Missed | Invented | Value | Unit | Date | Range | Wall s | Tokens per wall second |
| :----- | :------- | :------------- | :--- | :--------- | :----------------------- | :------------- | :----- | :------- | :---- | :--- | :--- | :---- | :----- | :--------------------- |
| -      | MedGemma | no result file | -    | -          | -                        | -              | -      | -        | -     | -    | -    | -     | -      | -                      |
| -      | Claude   | no result file | -    | -          | -                        | -              | -      | -        | -     | -    | -    | -     | -      | -                      |

### Image

| Report | Backend  | Model          | Mode | Answer via | Valid JSON first / final | Found of total | Missed | Invented | Value | Unit | Date | Range | Wall s | Tokens per wall second |
| :----- | :------- | :------------- | :--- | :--------- | :----------------------- | :------------- | :----- | :------- | :---- | :--- | :--- | :---- | :----- | :--------------------- |
| -      | MedGemma | no result file | -    | -          | -                        | -              | -      | -        | -     | -    | -    | -     | -      | -                      |
| -      | Claude   | no result file | -    | -          | -                        | -              | -      | -        | -     | -    | -    | -     | -      | -                      |

### Narrative

| Report | Backend  | Model          | Mode | Answer via | English passed | Hindi passed | Failures by rule | Wall s |
| :----- | :------- | :------------- | :--- | :--------- | :------------- | :----------- | :--------------- | :----- |
| -      | MedGemma | no result file | -    | -          | -              | -            | -                | -      |
| -      | Claude   | no result file | -    | -          | -              | -            | -                | -      |

<!-- results:end -->

Each run replaces one JSON file per selected input and backend in `docs/research/medgemma-2-results/`.
The script reads those files to update these tables. Each pair of rows compares the same report.
Check the model, mode and sample counts before you compare runs.
Mode shows the request format. Answer via lists the response sources across attempts.
An error cell shows a transport or setup problem. The JSON file contains the full error message.
The script excludes errors and budget stops from model scores.
A budget stop can leave a partial set. The table marks the affected report with `stopped: budget`.

## Run the evaluation

First, build the API dependencies from the repository root.

```sh
pnpm --filter "@mediwise/api^..." build
```

Install Poppler for `pdftotext` and `pdftoppm`.
The script needs the API environment variables even for MedGemma.
For MedGemma, you can use dummy values that pass the API checks.
Set `DATABASE_URL` and `SUPABASE_URL` to valid URLs.
Set `SUPABASE_SERVICE_ROLE_KEY` to a nonempty string.
Set `DATA_KEY_V1` to 32 bytes in Base64.

Ollama needs a large context for report pages and answers.
Set `OLLAMA_CONTEXT_LENGTH=131072` on the model server.
Use a smaller value if the machine cannot hold that context.
Supply an Ollama endpoint that supports `/v1/chat/completions`.
Set `MEDGEMMA_BASE_URL` to the server URL, with or without `/v1`.
Set `MEDGEMMA_MODEL` to the E4B model name on that server.

Run these commands from the repository root. Choose one command per run.

```sh
pnpm eval:medgemma
pnpm eval:medgemma --input=text --mode=tools
pnpm eval:medgemma --input=image --mode=schema
pnpm eval:medgemma --input=narrative --backend=medgemma
```

The default run uses MedGemma function tools for all three inputs.
Schema mode sends the tool schema as the JSON response format.
Each MedGemma request has a ten-minute timeout.

**Claude calls cost money.** Use `pnpm eval:medgemma --backend=claude` only for a paid comparison.
Claude uses the API model settings and native tools. The script rejects Claude runs when `CLAUDE_STUB` is true.
The script estimates the next sample cost from the largest sample so far.
It stops if that estimate plus current spend exceeds $1.
A larger sample can exceed the estimate.

## Extraction

The six PDFs in `apps/api/fixtures/golden` contain 283 marker rows.

- Text uses only the text from `readPages`. It omits the letterhead image.
- Image uses a JPEG of every page. It sends no PDF text.
- The UK report contains three screenshots. It has no text layer. The text run excludes it and reads five reports.

The files in `apps/api/fixtures/printed` preserve the printed values. The golden JSON files use converted units.
Five transcriptions use `pdftotext -layout`. A test checks each row against the text and compares counts with golden totals.
The UK transcription uses visual review. A checksum protects the reviewed PDF and transcription together.
The UK report shows only “Date”. Either date field can match it for one point. Missing fields use null.
The US range column includes units. We separate the unit from the bounds and omit flags.
The US sample accepts both `%` and `% of total Hgb`. It accepts the LDL unit with or without `(calc)`.
The script accepts the printed eGFR name and the matching equation in parentheses.
It applies Unicode NFKC normalization to names, units, values and ranges on both sides.

Names ignore case, spaces and punctuation. Duplicate names match by exact unit first, then by order.
Decimal commas and points match on both sides. Plain numbers ignore trailing zeros.
The script counts exact values, units and reference ranges among matched rows.
A range matches when its numeric bounds match, even if the model includes the unit.
For complex ranges, the script compares text after it collapses whitespace.
Two missing ranges match. A missing range cannot match a printed range.
The date column shows matches over checks. Other reports have two checks, including checks for missing dates.
If both answers fail validation, the script counts every marker as missed.
An output token limit also counts as a model failure. The script does not retry that answer.

The JSON shows parse success and schema validity for the first and final attempts.
Each request records the response source, elapsed time and available token counts.
MedGemma records the finish reason when available.
HTTP errors include the first 500 characters of the response body.
If the model does not support tools, use `--mode=schema`.
Check prompt counts for possible context truncation. Counts alone cannot prove truncation.
Completion tokens per wall second include page preparation and retries.
This rate differs from the endpoint generation rate. Missing token totals appear as null.

## Narrative

The engine runs on eight made-up inputs with matching expected files in `packages/engine/fixtures`.
The evaluation uses no extraction results here.
English validation counts sentences over 20 words, semicolons, unknown keys and other production rule failures.
An extra check counts absent marker names in each English and Hindi draft. This check does not trigger retries.
Hindi uses the final English sentences. English failure skips Hindi.
The JSON counts Hindi validator problems by rule across attempts.
Read each backend's narrative Markdown file for raw drafts, corrections and final sentences.

## Not measured

- Name mapping, page classification, study reading, findings and the assistant
- Lab identification, patient details, page numbers and panel headings
- Engine accuracy or medical accuracy of the narrative
- Hindi quality by a person
- Real lab reports or real phone photos
- On-device speed and memory on a phone
- Repeatability across runs or performance under concurrent requests
