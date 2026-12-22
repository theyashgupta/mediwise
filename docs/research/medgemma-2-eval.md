# MedGemma 2 report evaluation

Can MedGemma read the printed results and write both report narratives with the current prompts?
The evaluation uses the same tools, validators and retries as the product.
It sends only made-up data.

## Results

<!-- results:start -->

| Run (model, input, thinking)               | Mode   | Reports | JSON parses first | JSON parses final | Passes product check | Found   | Missed | Invented | Value   | Unit    | Date  | Range   | Mean s per report | Over context | Errors |
| :----------------------------------------- | :----- | :------ | :---------------- | :---------------- | :------------------- | :------ | :----- | :------- | :------ | :------ | :---- | :------ | :---------------- | :----------- | :----- |
| e4b text off                               | schema | 5       | 5/5               | 5/5               | 5/5                  | 264/264 | 0/264  | 0/264    | 264/264 | 264/264 | 4/10  | 264/264 | 60.52             | 0            | 0      |
| e4b image off                              | schema | 6       | 6/6               | 6/6               | 6/6                  | 275/283 | 8/283  | 7/282    | 255/283 | 266/283 | 2/11  | 268/283 | 56.54             | 0            | 0      |
| e4b text on                                | schema | 5       | 5/5               | 5/5               | 5/5                  | 264/264 | 0/264  | 0/264    | 264/264 | 262/264 | 2/10  | 260/264 | 209.94            | 0            | 0      |
| 26b text off                               | schema | 5       | 5/5               | 5/5               | 5/5                  | 264/264 | 0/264  | 0/264    | 264/264 | 264/264 | 8/10  | 264/264 | 39.32             | 0            | 0      |
| 26b image off                              | schema | 6       | 6/6               | 6/6               | 6/6                  | 258/283 | 25/283 | 19/277   | 257/283 | 253/283 | 8/11  | 248/283 | 37.39             | 0            | 0      |
| claude-haiku-5-5 text off                  | tools  | 5       | 5/5               | 5/5               | 5/5                  | 264/264 | 0/264  | 0/264    | 264/264 | 264/264 | 10/10 | 264/264 | 6.66              | 0            | 0      |
| claude-haiku-5-5 image off                 | tools  | 6       | 6/6               | 6/6               | 6/6                  | 283/283 | 0/283  | 0/283    | 283/283 | 283/283 | 11/11 | 283/283 | 6.05              | 0            | 0      |
| e4b text off intl-au-hba1c-dual (1 report) | tools  | 1       | 1/1               | 0/1               | 0/1                  | 0/14    | 14/14  | 0/0      | 0/14    | 0/14    | 0/2   | 0/14    | 150.64            | 0            | 0      |
| e4b text on intl-au-hba1c-dual (1 report)  | tools  | 1       | 1/1               | 0/1               | 0/1                  | 0/14    | 14/14  | 0/0      | 0/14    | 0/14    | 0/2   | 0/14    | 219.04            | 0            | 0      |
| 26b text off intl-au-hba1c-dual (1 report) | tools  | 1       | 0/1               | 0/1               | 0/1                  | 0/14    | 14/14  | 0/0      | 0/14    | 0/14    | 0/2   | 0/14    | 27.09             | 0            | 0      |

### Narrative summary

| Run (model, input, thinking)   | Mode   | Language | Hindi source                 | Passed                                     | Failures by rule                                                                                                                                                             | Over context | Errors |
| :----------------------------- | :----- | :------- | :--------------------------- | :----------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------- | :----- |
| e4b narrative off              | schema | English  | -                            | 6/8                                        | too_many_sentences 4, long_sentence 3                                                                                                                                        | 0            | 0      |
| e4b narrative off              | schema | Hindi    | model English, fixed English | 7/8 (model English 5/6, fixed English 2/2) | Hindi It changes the numbers . 3                                                                                                                                             | 0            | 0      |
| 26b narrative off              | schema | English  | -                            | 8/8                                        | none                                                                                                                                                                         | 0            | 0      |
| 26b narrative off              | schema | Hindi    | model English                | 6/8 (model English 6/8)                    | Hindi It changes the numbers . 6                                                                                                                                             | 0            | 0      |
| claude-haiku-5-5 narrative off | tools  | English  | -                            | 8/8                                        | absentMarkerNames 1                                                                                                                                                          | 0            | 0      |
| claude-haiku-5-5 narrative off | tools  | Hindi    | model English                | 7/8 (model English 7/8)                    | Hindi absentMarkerNames 1, Hindi It drops "HDL cholesterol". 1, Hindi It drops "Non-HDL cholesterol". 2, Hindi It drops "Triglycerides". 1, Hindi It changes the numbers . 2 | 0            | 0      |

### Detail per report

#### Text

| Report                | Backend  | Model                | Mode   | Thinking | Answer via | Valid JSON first / final | Found of total | Missed | Invented | Value | Unit | Date | Range | Wall s | Tokens per wall second |
| :-------------------- | :------- | :------------------- | :----- | :------- | :--------- | :----------------------- | :------------- | :----- | :------- | :---- | :--- | :--- | :---- | :----- | :--------------------- |
| intl-au-hba1c-dual    | MedGemma | medgemma2:e4b-q4_K_M | schema | off      | content    | yes / yes                | 14/14          | 0      | 0        | 14    | 14   | 0/2  | 14    | 9.53   | 52.58                  |
| intl-de-decimal-comma | MedGemma | medgemma2:e4b-q4_K_M | schema | off      | content    | yes / yes                | 16/16          | 0      | 0        | 16    | 16   | 0/2  | 16    | 22.11  | 31.57                  |
| intl-us-quest-style   | MedGemma | medgemma2:e4b-q4_K_M | schema | off      | content    | yes / yes                | 16/16          | 0      | 0        | 16    | 16   | 2/2  | 16    | 24.01  | 34.36                  |
| sample-2024           | MedGemma | medgemma2:e4b-q4_K_M | schema | off      | content    | yes / yes                | 109/109        | 0      | 0        | 109   | 109  | 1/2  | 109   | 148.63 | 32.87                  |
| sample-2025           | MedGemma | medgemma2:e4b-q4_K_M | schema | off      | content    | yes / yes                | 109/109        | 0      | 0        | 109   | 109  | 1/2  | 109   | 98.35  | 33.14                  |
| intl-au-hba1c-dual    | MedGemma | medgemma2:e4b-q4_K_M | schema | on       | content    | yes / yes                | 14/14          | 0      | 0        | 14    | 14   | 0/2  | 14    | 35.62  | 47.07                  |
| intl-de-decimal-comma | MedGemma | medgemma2:e4b-q4_K_M | schema | on       | content    | yes / yes                | 16/16          | 0      | 0        | 16    | 16   | 0/2  | 16    | 198.39 | 34.23                  |
| intl-us-quest-style   | MedGemma | medgemma2:e4b-q4_K_M | schema | on       | content    | yes / yes                | 16/16          | 0      | 0        | 16    | 16   | 0/2  | 16    | 152.03 | 34.39                  |
| sample-2024           | MedGemma | medgemma2:e4b-q4_K_M | schema | on       | content    | yes / yes                | 109/109        | 0      | 0        | 109   | 107  | 1/2  | 107   | 332.32 | 32.72                  |
| sample-2025           | MedGemma | medgemma2:e4b-q4_K_M | schema | on       | content    | yes / yes                | 109/109        | 0      | 0        | 109   | 109  | 1/2  | 107   | 331.33 | 40.71                  |
| intl-au-hba1c-dual    | MedGemma | medgemma2:26b-q4_K_M | schema | off      | content    | yes / yes                | 14/14          | 0      | 0        | 14    | 14   | 2/2  | 14    | 11.82  | 38.67                  |
| intl-de-decimal-comma | MedGemma | medgemma2:26b-q4_K_M | schema | off      | content    | yes / yes                | 16/16          | 0      | 0        | 16    | 16   | 2/2  | 16    | 17.46  | 43.25                  |
| intl-us-quest-style   | MedGemma | medgemma2:26b-q4_K_M | schema | off      | content    | yes / yes                | 16/16          | 0      | 0        | 16    | 16   | 2/2  | 16    | 12.94  | 40.42                  |
| sample-2024           | MedGemma | medgemma2:26b-q4_K_M | schema | off      | content    | yes / yes                | 109/109        | 0      | 0        | 109   | 109  | 1/2  | 109   | 77.61  | 45.06                  |
| sample-2025           | MedGemma | medgemma2:26b-q4_K_M | schema | off      | content    | yes / yes                | 109/109        | 0      | 0        | 109   | 109  | 1/2  | 109   | 76.77  | 41.03                  |
| intl-au-hba1c-dual    | Claude   | claude-haiku-5-5     | tools  | off      | tool       | yes / yes                | 14/14          | 0      | 0        | 14    | 14   | 2/2  | 14    | 3.25   | 229.29                 |
| intl-de-decimal-comma | Claude   | claude-haiku-5-5     | tools  | off      | tool       | yes / yes                | 16/16          | 0      | 0        | 16    | 16   | 2/2  | 16    | 2.91   | 245.80                 |
| intl-us-quest-style   | Claude   | claude-haiku-5-5     | tools  | off      | tool       | yes / yes                | 16/16          | 0      | 0        | 16    | 16   | 2/2  | 16    | 3.17   | 276.44                 |
| sample-2024           | Claude   | claude-haiku-5-5     | tools  | off      | tool       | yes / yes                | 109/109        | 0      | 0        | 109   | 109  | 2/2  | 109   | 11.36  | 327.51                 |
| sample-2025           | Claude   | claude-haiku-5-5     | tools  | off      | tool       | yes / yes                | 109/109        | 0      | 0        | 109   | 109  | 2/2  | 109   | 12.61  | 331.77                 |
| intl-au-hba1c-dual    | MedGemma | medgemma2:e4b-q4_K_M | tools  | off      | tool       | yes / no                 | 0/14           | 14     | 0        | 0     | 0    | 0/2  | 0     | 150.64 | -                      |
| intl-au-hba1c-dual    | MedGemma | medgemma2:e4b-q4_K_M | tools  | on       | tool       | yes / no                 | 0/14           | 14     | 0        | 0     | 0    | 0/2  | 0     | 219.04 | -                      |
| intl-au-hba1c-dual    | MedGemma | medgemma2:26b-q4_K_M | tools  | off      | tool       | no / no                  | 0/14           | 14     | 0        | 0     | 0    | 0/2  | 0     | 27.09  | -                      |

#### Image

| Report                | Backend  | Model                | Mode   | Thinking | Answer via | Valid JSON first / final | Found of total | Missed | Invented | Value | Unit | Date | Range | Wall s | Tokens per wall second |
| :-------------------- | :------- | :------------------- | :----- | :------- | :--------- | :----------------------- | :------------- | :----- | :------- | :---- | :--- | :--- | :---- | :----- | :--------------------- |
| intl-au-hba1c-dual    | MedGemma | medgemma2:e4b-q4_K_M | schema | off      | content    | yes / yes                | 14/14          | 0      | 0        | 14    | 14   | 0/2  | 14    | 18.34  | 36.21                  |
| intl-de-decimal-comma | MedGemma | medgemma2:e4b-q4_K_M | schema | off      | content    | yes / yes                | 16/16          | 0      | 0        | 16    | 15   | 0/2  | 15    | 13.60  | 34.48                  |
| intl-uk-nhs-app-style | MedGemma | medgemma2:e4b-q4_K_M | schema | off      | content    | yes / yes                | 18/19          | 1      | 1        | 0     | 18   | 0/1  | 18    | 33.58  | 35.61                  |
| intl-us-quest-style   | MedGemma | medgemma2:e4b-q4_K_M | schema | off      | content    | yes / yes                | 16/16          | 0      | 0        | 16    | 14   | 0/2  | 16    | 16.89  | 37.25                  |
| sample-2024           | MedGemma | medgemma2:e4b-q4_K_M | schema | off      | content    | yes / yes                | 105/109        | 4      | 3        | 104   | 102  | 1/2  | 101   | 125.62 | 37.60                  |
| sample-2025           | MedGemma | medgemma2:e4b-q4_K_M | schema | off      | content    | yes / yes                | 106/109        | 3      | 3        | 105   | 103  | 1/2  | 104   | 131.22 | 36.75                  |
| intl-au-hba1c-dual    | MedGemma | medgemma2:26b-q4_K_M | schema | off      | content    | yes / yes                | 14/14          | 0      | 0        | 14    | 13   | 2/2  | 14    | 11.48  | 39.71                  |
| intl-de-decimal-comma | MedGemma | medgemma2:26b-q4_K_M | schema | off      | content    | yes / yes                | 15/16          | 1      | 1        | 15    | 15   | 2/2  | 15    | 14.64  | 34.83                  |
| intl-uk-nhs-app-style | MedGemma | medgemma2:26b-q4_K_M | schema | off      | content    | yes / yes                | 19/19          | 0      | 0        | 19    | 19   | 1/1  | 19    | 22.89  | 28.75                  |
| intl-us-quest-style   | MedGemma | medgemma2:26b-q4_K_M | schema | off      | content    | yes / yes                | 16/16          | 0      | 0        | 16    | 16   | 1/2  | 15    | 21.24  | 39.07                  |
| sample-2024           | MedGemma | medgemma2:26b-q4_K_M | schema | off      | content    | yes / yes                | 86/109         | 23     | 17       | 86    | 84   | 1/2  | 81    | 73.66  | 38.44                  |
| sample-2025           | MedGemma | medgemma2:26b-q4_K_M | schema | off      | content    | yes / yes                | 108/109        | 1      | 1        | 107   | 106  | 1/2  | 104   | 80.40  | 39.07                  |
| intl-au-hba1c-dual    | Claude   | claude-haiku-5-5     | tools  | off      | tool       | yes / yes                | 14/14          | 0      | 0        | 14    | 14   | 2/2  | 14    | 3.11   | 221.14                 |
| intl-de-decimal-comma | Claude   | claude-haiku-5-5     | tools  | off      | tool       | yes / yes                | 16/16          | 0      | 0        | 16    | 16   | 2/2  | 16    | 2.97   | 241.08                 |
| intl-uk-nhs-app-style | Claude   | claude-haiku-5-5     | tools  | off      | tool       | yes / yes                | 19/19          | 0      | 0        | 19    | 19   | 1/1  | 19    | 3.84   | 233.18                 |
| intl-us-quest-style   | Claude   | claude-haiku-5-5     | tools  | off      | tool       | yes / yes                | 16/16          | 0      | 0        | 16    | 16   | 2/2  | 16    | 3.72   | 239.55                 |
| sample-2024           | Claude   | claude-haiku-5-5     | tools  | off      | tool       | yes / yes                | 109/109        | 0      | 0        | 109   | 109  | 2/2  | 109   | 10.97  | 326.64                 |
| sample-2025           | Claude   | claude-haiku-5-5     | tools  | off      | tool       | yes / yes                | 109/109        | 0      | 0        | 109   | 109  | 2/2  | 109   | 11.69  | 323.46                 |

#### Narrative

| Report                | Backend  | Model                | Mode   | Thinking | Answer via | English passed | Hindi source  | Hindi passed | Failures by rule                                                                                                                                  | Wall s |
| :-------------------- | :------- | :------------------- | :----- | :------- | :--------- | :------------- | :------------ | :----------- | :------------------------------------------------------------------------------------------------------------------------------------------------ | :----- |
| full-panel            | MedGemma | medgemma2:e4b-q4_K_M | schema | off      | content    | no             | fixed English | yes          | too_many_sentences 2                                                                                                                              | 51.26  |
| intl-au-hba1c-dual    | MedGemma | medgemma2:e4b-q4_K_M | schema | off      | content    | yes            | model English | yes          | too_many_sentences 1                                                                                                                              | 45.42  |
| intl-de-decimal-comma | MedGemma | medgemma2:e4b-q4_K_M | schema | off      | content    | no             | fixed English | yes          | too_many_sentences 1, long_sentence 3                                                                                                             | 34.47  |
| intl-uk-nhs-app-style | MedGemma | medgemma2:e4b-q4_K_M | schema | off      | content    | yes            | model English | yes          | none                                                                                                                                              | 27.00  |
| intl-us-quest-style   | MedGemma | medgemma2:e4b-q4_K_M | schema | off      | content    | yes            | model English | no           | Hindi It changes the numbers . 3                                                                                                                  | 32.85  |
| lipid-only            | MedGemma | medgemma2:e4b-q4_K_M | schema | off      | content    | yes            | model English | yes          | none                                                                                                                                              | 24.56  |
| thyroid-only          | MedGemma | medgemma2:e4b-q4_K_M | schema | off      | content    | yes            | model English | yes          | none                                                                                                                                              | 16.76  |
| unknown-units         | MedGemma | medgemma2:e4b-q4_K_M | schema | off      | content    | yes            | model English | yes          | none                                                                                                                                              | 16.79  |
| full-panel            | MedGemma | medgemma2:26b-q4_K_M | schema | off      | content    | yes            | model English | yes          | none                                                                                                                                              | 19.01  |
| intl-au-hba1c-dual    | MedGemma | medgemma2:26b-q4_K_M | schema | off      | content    | yes            | model English | no           | Hindi It changes the numbers . 3                                                                                                                  | 18.04  |
| intl-de-decimal-comma | MedGemma | medgemma2:26b-q4_K_M | schema | off      | content    | yes            | model English | yes          | none                                                                                                                                              | 15.23  |
| intl-uk-nhs-app-style | MedGemma | medgemma2:26b-q4_K_M | schema | off      | content    | yes            | model English | yes          | none                                                                                                                                              | 16.10  |
| intl-us-quest-style   | MedGemma | medgemma2:26b-q4_K_M | schema | off      | content    | yes            | model English | yes          | none                                                                                                                                              | 16.25  |
| lipid-only            | MedGemma | medgemma2:26b-q4_K_M | schema | off      | content    | yes            | model English | no           | Hindi It changes the numbers . 3                                                                                                                  | 15.58  |
| thyroid-only          | MedGemma | medgemma2:26b-q4_K_M | schema | off      | content    | yes            | model English | yes          | none                                                                                                                                              | 14.16  |
| unknown-units         | MedGemma | medgemma2:26b-q4_K_M | schema | off      | content    | yes            | model English | yes          | none                                                                                                                                              | 12.59  |
| full-panel            | Claude   | claude-haiku-5-5     | tools  | off      | tool       | yes            | model English | yes          | none                                                                                                                                              | 5.61   |
| intl-au-hba1c-dual    | Claude   | claude-haiku-5-5     | tools  | off      | tool       | yes            | model English | yes          | absentMarkerNames 1, Hindi absentMarkerNames 1                                                                                                    | 5.81   |
| intl-de-decimal-comma | Claude   | claude-haiku-5-5     | tools  | off      | tool       | yes            | model English | yes          | none                                                                                                                                              | 5.19   |
| intl-uk-nhs-app-style | Claude   | claude-haiku-5-5     | tools  | off      | tool       | yes            | model English | no           | Hindi It drops "HDL cholesterol". 1, Hindi It drops "Non-HDL cholesterol". 1, Hindi It drops "Triglycerides". 1, Hindi It changes the numbers . 2 | 9.01   |
| intl-us-quest-style   | Claude   | claude-haiku-5-5     | tools  | off      | tool       | yes            | model English | yes          | none                                                                                                                                              | 5.15   |
| lipid-only            | Claude   | claude-haiku-5-5     | tools  | off      | tool       | yes            | model English | yes          | Hindi It drops "Non-HDL cholesterol". 1                                                                                                           | 5.81   |
| thyroid-only          | Claude   | claude-haiku-5-5     | tools  | off      | tool       | yes            | model English | yes          | none                                                                                                                                              | 3.71   |
| unknown-units         | Claude   | claude-haiku-5-5     | tools  | off      | tool       | yes            | model English | yes          | none                                                                                                                                              | 6.46   |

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

## Real run

Setup: one run for each row, on the made-up samples only. Ollama 0.40.25 served both MedGemma models with a context of 32768 tokens.
E4B is the phone-size model. 26B is a second data point. Claude is `claude-haiku-5-5`, the code default for extraction and narrative.
The Claude run cost less than 5 US cents, estimated from token counts and the repository price table.

### How this run differs from the product

- All full MedGemma runs use schema mode. Tools mode failed for both models on the one report that tried it.
- In tools mode, E4B wrote row objects, not the tuples that the product schema requires.
- In tools mode, 26B wrote arguments that Ollama could not parse, on both attempts.
- The client rewrites `items: false` in schema mode, because Ollama rejects it.
- Ollama does not add the schema to the prompt. The prompt token count was the same with and without it.
- The text run omits the letterhead image, for Claude also. The product sends it.
- Name mapping did not run. In the product it uses a different Claude model.

### What the numbers show

- Text input: E4B, 26B and Claude found all 264 markers, with exact values, units and ranges.
- Image input: Claude found 283 of 283 markers, E4B found 275 and 26B found 258.
- E4B image values: 255 of 283 are exact. 18 of the wrong values are UK screenshot values with the unit attached, for example `128 g/L`.
- E4B dates from text: of 8 printed dates it read 2, left out 6 and misread none.
- E4B dates from images: of 9 printed dates it read none, left out 7 and misread 2.
- E4B mostly left out the header fields (both dates and the lab name) in schema mode.
- In the one tools mode answer, E4B did read the collection date and the lab name. The cause is not tested.
- 26B dates: it read 8 of 8 from text and 8 of 9 from images. For two reports it copied the collection date into the blank report date.
- 26B image misses: 23 of its 25 missed markers are in one report, `sample-2024`.
- E4B with thinking took about 3.5 times as long in this run. It found the same markers, with 2 fewer units and 4 fewer ranges.
- Unit matching is case sensitive. 4 of the 9 E4B image unit misses differ only in letter case, `mg/dL` for a printed `mg/dl`.
- English narrative: E4B passed 6 of 8, 26B passed 8 of 8 and Claude passed 8 of 8.
- Hindi narrative: E4B passed 7 of 8, 26B passed 6 of 8 and Claude passed 7 of 8. Two E4B passes use the fixed English text.
- Time: Claude took about 6 s for each report, 26B about 38 s and E4B about 58 s. The server speed changed between calls, so treat MedGemma times as rough. A phone will differ.
- E4B wrote pretty-printed JSON and often more tokens than 26B, for example 4723 against 2832 for the `sample-2024` images.

### Five worst E4B errors

All five come from image input.

| Printed line | E4B returned | Effect |
| :--- | :--- | :--- |
| `Urea 17.9 mg/dL 19.3 - 42.6` | `eGFR by CKD EPI 2021`, 17.9, range 19.3 - 42.6 | A urea value becomes a very low kidney result |
| `Total Iron Binding Capacity 366.4 µg/dL 265 - 497` | Two TIBC rows: 162.1 with range 49 - 181 (the Iron line), and 366.4 | Iron is missing and TIBC has two values |
| `Eosinophils 2.3 % 2-6` | 2.6 | A wrong value that looks correct |
| `Collected: 14/03/2025 ... Reported: 15/03/2025` | 2025-04-13 and 2025-05-13 | Invented dates |
| `Globulin 3 g/dL 2.0 - 3.5` | `GGT`, 3 g/dL, range 2.0 - 3.5 | A value under the wrong test name |

## Narrative samples from E4B

These three passed the validator in both languages. A person did not check the Hindi.

### intl-au-hba1c-dual

English:

- Seven of twelve markers sit in your calibrated ranges.
- HbA1c is the marker to move first.
- HbA1c is 6.6 percent, which has risk status.
- Fasting glucose is 115 mg/dL, which has watch status.
- HDL cholesterol is 43 mg/dL, which has watch status.
- LDL cholesterol is 124 mg/dL, which has watch status.
- Triglycerides is 168 mg/dL, which has watch status.
- Urea is 37 mg/dL, which has optimal status.
- Creatinine is 0.92 mg/dL, which has optimal status.
- Uric acid is 6.4 mg/dL, which has optimal status.
- Retest HbA1c in 8 to 12 weeks.

Hindi:

- बारह मार्करों में से सात आपके कैलिब्रेटेड रेंज में हैं।
- HbA1c पहला मार्कर है जिसे बदलना चाहिए।
- HbA1c 6.6 प्रतिशत है, जो जोखिम वाली स्थिति में है।
- Fasting glucose 115 mg/dL है, जो ध्यान दें वाली स्थिति में है।
- HDL cholesterol 43 mg/dL है, जो ध्यान दें वाली स्थिति में है।
- LDL cholesterol 124 mg/dL है, जो ध्यान दें वाली स्थिति में है।
- Triglycerides 168 mg/dL है, जो ध्यान दें वाली स्थिति में है।
- Urea 37 mg/dL है, जो सबसे अच्छी स्थिति में है।
- Creatinine 0.92 mg/dL है, जो सबसे अच्छी स्थिति में है।
- Uric acid 6.4 mg/dL है, जो सबसे अच्छी स्थिति में है।
- HbA1c का दोबारा टेस्ट 8 से 12 हफ़्ते में करें।

### lipid-only

English:

- Two of eight markers sit in your calibrated ranges.
- LDL cholesterol is the one to move first.
- LDL cholesterol is 138 mg/dL. This value has risk status.
- Non-HDL cholesterol is 164 mg/dL. This value has risk status.
- HDL cholesterol is 48 mg/dL. This value has risk status.
- The LDL to HDL ratio is 2.9. This value has watch status.
- The total cholesterol to HDL ratio is 4.4. This value has watch status.
- Triglycerides is 128 mg/dL. This value has optimal status.
- VLDL cholesterol is 25.6 mg/dL. This value has optimal status.
- Retest LDL cholesterol in 8 to 12 weeks.
- Retest Non-HDL cholesterol in 8 to 12 weeks.
- Retest HDL cholesterol in 8 to 12 weeks.

Hindi:

- आठ में से दो मार्कर आपकी कैलिब्रेटेड रेंज में हैं।
- LDL cholesterol पहले बदलने वाला मार्कर है।
- LDL cholesterol 138 mg/dL है। इस वैल्यू में जोखिम वाली स्थिति है।
- Non-HDL cholesterol 164 mg/dL है। इस वैल्यू में जोखिम वाली स्थिति है।
- HDL cholesterol 48 mg/dL है। इस वैल्यू में जोखिम वाली स्थिति है।
- LDL to HDL ratio 2.9 है। इस वैल्यू में ध्यान दें वाली स्थिति है।
- total cholesterol to HDL ratio 4.4 है। इस वैल्यू में ध्यान दें वाली स्थिति है।
- Triglycerides 128 mg/dL है। इस वैल्यू में सबसे अच्छी स्थिति है।
- VLDL cholesterol 25.6 mg/dL है। इस वैल्यू में सबसे अच्छी स्थिति है।
- LDL cholesterol का दोबारा टेस्ट 8 से 12 हफ़्ते में करें।
- Non-HDL cholesterol का दोबारा टेस्ट 8 से 12 हफ़्ते में करें।
- HDL cholesterol का दोबारा टेस्ट 8 से 12 हफ़्ते में करें।

### thyroid-only

English:

- Three of four markers sit in your calibrated ranges.
- Anti-TPO antibodies is the one to move first.
- Anti-TPO antibodies is 62 IU/mL.
- This value has a risk status.
- Thyroid stimulating hormone is optimal.
- Free T4 is optimal.
- Free T3 is optimal.
- Retest Anti-TPO antibodies in 8 to 12 weeks.

Hindi:

- चार में से तीन मार्कर आपकी कैलिब्रेटेड रेंज में हैं।
- Anti-TPO antibodies पहला बदलने वाले हैं।
- Anti-TPO antibodies 62 IU/mL है।
- इस वैल्यू का जोखिम वाली स्थिति है।
- Thyroid stimulating hormone सबसे अच्छी स्थिति में है।
- Free T4 सबसे अच्छी स्थिति में है।
- Free T3 सबसे अच्छी स्थिति में है।
- Anti-TPO antibodies का 8 से 12 हफ़्ते में दोबारा टेस्ट करें।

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
pnpm eval:medgemma --mode=schema
pnpm eval:medgemma --mode=schema --input=image --thinking=on
pnpm eval:medgemma --mode=tools --input=text --sample=sample-2024
pnpm eval:medgemma --mode=schema --input=narrative
```

The default run uses MedGemma function tools for all three inputs.
Tools mode failed for both MedGemma models, so use `--mode=schema` for them.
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
- Speed and memory on a phone
- The LiteRT phone build. This run uses the Ollama Q4_K_M build.
- Photos taken by a phone camera, and real lab reports
- Lab identification, patient details, page numbers and panel headings
- Engine accuracy or medical accuracy of the narrative
- Hindi quality by a person
- Repeatability across runs. Each row is one run.
- Extraction with the header fields required in the schema
- A row shape that E4B follows in tools mode. It returned the AU rows as objects.
- Performance under concurrent requests
