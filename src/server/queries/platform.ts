import "server-only";
import { cache } from "react";
import { createSupabaseServerClient } from "@/server/supabase/server";
import type { PlatformSettings } from "@/types/database";

const DEFAULTS: PlatformSettings = {
  platform_name: "Finanças",
  logo_url: null,
  primary_color: "#6366f1",
  support_email: null,
  support_phone: null,
  website_url: null,
  address: null,
  default_plan_id: null,
  max_support_access_hours: 24,
};

/** Configurações públicas da marca (legíveis inclusive sem login). */
export const getPlatformSettings = cache(async (): Promise<PlatformSettings> => {
  try {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.from("platform_settings").select("*").eq("id", true).maybeSingle();
    return { ...DEFAULTS, ...(data ?? {}) } as PlatformSettings;
  } catch {
    return DEFAULTS;
  }
});
