import { supabase } from "./supabase.js";

/** A retry and a rejected session can both finish the same sign-in deletion. */
export async function deleteSignIn(userId: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Sign-in deletion timed out")), 6000);
    });
    const { error } = await Promise.race([supabase.auth.admin.deleteUser(userId), timeout]);
    if (!error || error.code === "user_not_found") return;
    return { status: error.status, code: error.code };
  } catch {
    return { status: undefined, code: "request_failed" };
  } finally {
    clearTimeout(timer);
  }
}
