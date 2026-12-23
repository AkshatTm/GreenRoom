import { createClient } from "@supabase/supabase-js";

export const SUPABASE_URL = "https://iczdnujanlnmizdogdwb.supabase.co";
export const SUPABASE_KEY = "sb_publishable_12FWZOJabVYF_rL3KRfWNA_XaXL0xJF";

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { flowType: "pkce" },
});

export async function googleEnabled(): Promise<boolean> {
  try {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: SUPABASE_KEY },
    });
    const settings = (await response.json()) as { external?: { google?: boolean } };
    return settings.external?.google === true;
  } catch {
    return false;
  }
}
