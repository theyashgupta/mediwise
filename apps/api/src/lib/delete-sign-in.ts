import { supabase } from "./supabase.js";

/** A retry and a rejected session can both finish the same sign-in deletion. */
export async function deleteSignIn(userId: string) {
  try {
    const { error } = await supabase.auth.admin.deleteUser(userId);
    if (!error || error.code === "user_not_found") return;
    return { status: error.status, code: error.code };
  } catch {
    return { status: undefined, code: "request_failed" };
  }
}
