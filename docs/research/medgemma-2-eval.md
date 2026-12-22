# MedGemma 2 report evaluation

Can MedGemma read the printed results and write both report narratives with the current prompts?
The evaluation uses the same tools, validators and retries as the product.
It sends only made-up data.

## Results

<!-- results:start -->

| Run (model, input, thinking) | Mode | Reports | Valid JSON first | Valid JSON final | Found | Missed | Invented | Value | Unit | Date | Range | Mean s per report | Over context | Errors |
| :--------------------------- | :--- | :------ | :--------------- | :--------------- | :---- | :----- | :------- | :---- | :--- | :--- | :---- | :---------------- | :----------- | :----- |

### Narrative summary

| Run (model, input, thinking) | Mode | Language | Hindi source | Passed | Failures by rule | Over context | Errors |
| :--------------------------- | :--- | :------- | :----------- | :----- | :--------------- | :----------- | :----- |

### Detail per report

#### Text

| Report | Backend | Model | Mode | Thinking | Answer via | Valid JSON first / final | Found of total | Missed | Invented | Value | Unit | Date | Range | Wall s | Tokens per wall second |
| :----- | :------ | :---- | :--- | :------- | :--------- | :----------------------- | :------------- | :----- | :------- | :---- | :--- | :--- | :---- | :----- | :--------------------- |

#### Image

| Report | Backend | Model | Mode | Thinking | Answer via | Valid JSON first / final | Found of total | Missed | Invented | Value | Unit | Date | Range | Wall s | Tokens per wall second |
| :----- | :------ | :---- | :--- | :------- | :--------- | :----------------------- | :------------- | :----- | :------- | :---- | :--- | :--- | :---- | :----- | :--------------------- |

#### Narrative

| Report | Backend | Model | Mode | Thinking | Answer via | English passed | Hindi source | Hindi passed | Failures by rule | Wall s |
| :----- | :------ | :---- | :--- | :------- | :--------- | :------------- | :----------- | :----------- | :--------------- | :----- |

<!-- results:end -->

Schema mode forces the JSON shape.

Each run writes JSON in `docs/research/medgemma-2-results/`.
The filename includes the backend, model, input, mode and thinking setting.
A single sample adds its name to the filename. Narrative Markdown uses the same name.
Repeating the same settings replaces that run. The script reads all result files to update these tables.

Reports counts all rows. The script excludes errors, budget stops and reports over context from extraction scores and mean time.
Found, missed, value, unit and range use all expected markers in scored reports.
Invented uses all returned markers. Date uses all date checks.
The JSON columns count answers that parse on the first and final attempts.
The narrative summary counts each language separately and lists the source for Hindi.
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
The current server uses 32768 tokens. The script assumes this limit.
For a larger context, set `OLLAMA_CONTEXT_LENGTH=131072` on the model server if memory permits.
Set `MEDGEMMA_CONTEXT` to match the server limit if it differs from 32768.
Supply an Ollama endpoint that supports `/v1/chat/completions`.
Set `MEDGEMMA_BASE_URL` to the server URL, with or without `/v1`.
Set `MEDGEMMA_MODEL` to `medgemma2:e4b-q4_K_M` or `medgemma2:26b-q4_K_M`.

Run these commands from the repository root. Choose one command per run.

```sh
pnpm eval:medgemma
pnpm eval:medgemma --input=text --mode=tools --sample=sample-2024
pnpm eval:medgemma --input=image --mode=schema --thinking=on
pnpm eval:medgemma --input=narrative --backend=medgemma
```

The default run uses MedGemma function tools for all three inputs.
The default `--thinking=off` requests a direct answer. Use `--thinking=on` to keep the Ollama default.
Use `--sample` with the filename without its extension.
Without `--input`, a sample runs for each input that contains it. Unknown names stop the run.
Schema mode sends the tool schema as the JSON response format.
Ollama 0.40.25 rejects `items: false` beside `prefixItems`.
In schema mode only, the client removes `items` from these tuples in the outgoing schema.
It sets `minItems` and `maxItems` to the number of entries in `prefixItems`.
Tools mode keeps the original schema. Both modes use the original Zod validation.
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
A request reaches the context limit when prompt and completion tokens together reach the configured limit.
A length stop before 16000 completion tokens also counts as over context.
The script stops that report and counts it separately.
A length stop at the output limit alone counts as a model failure.

The JSON shows parse success and schema validity for the first and final attempts.
Each request records the response source, elapsed time and available token counts.
Each request keeps the raw answer. MedGemma records the finish reason and the character count of the reasoning.
Each extraction row lists mismatches. These include missed and invented markers, incorrect fields and incorrect dates.
In tools mode, Ollama can return HTTP 500 with “invalid arguments in call to tool”.
The script keeps that response as an invalid model answer. The product validator controls retries.
Other HTTP errors include the first 500 characters of the response body.
If the model does not support tools, use `--mode=schema`.
Check prompt counts for possible context truncation. Counts alone cannot prove truncation.
Completion tokens per wall second include page preparation and retries.
This rate differs from the endpoint generation rate. Missing token totals appear as null.

## Narrative

The engine runs on eight made-up inputs with matching expected files in `packages/engine/fixtures`.
The evaluation uses no extraction results here.
English validation counts sentences over 20 words, semicolons, unknown keys and other production rule failures.
An extra check counts absent marker names in each English and Hindi draft. This check does not trigger retries.
Hindi uses the final English sentences when English passes.
If English fails validation, the script translates a fixed English example instead.
The fixture index selects one of two examples. A single sample keeps its original index.
The Markdown file identifies the source and includes the fixed text when applicable.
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
