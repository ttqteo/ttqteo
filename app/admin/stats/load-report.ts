import { createSupabaseServerClient } from "@/lib/supabase-server";

/** null when the SQL file that makes the function was never run (the API does not know it). */
export async function loadReport<T>(name: string): Promise<T | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc(name);
  if (error?.code === "PGRST202") return null;
  // Not an empty page: that would read as "nobody came".
  if (error) throw new Error(`[stats] supabase error: ${error.message}`);
  return data as T;
}
