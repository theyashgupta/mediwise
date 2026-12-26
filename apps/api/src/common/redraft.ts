/** Retry the original request with only the latest validation feedback. */
export async function redraft<T>(
  attempts: number,
  ask: string,
  draft: (text: string) => Promise<{ value: T } | { feedback: string }>,
): Promise<T | undefined> {
  let text = ask;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const result = await draft(text);
    if ("value" in result) return result.value;
    text = `${ask}\n\n${result.feedback}`;
  }
}
