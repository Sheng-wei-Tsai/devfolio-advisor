import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { extractChecklistItems, mergeChecklistItems, type ChecklistItem, type ChecklistCategory } from "@/lib/extractChecklist";

function getServiceSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

function isAuthenticated(req: NextRequest): boolean {
  return Boolean(req.cookies.get("gh_token")?.value);
}

export type { ChecklistItem };

// GET — fetch saved items + completion state for a repo
export async function GET(req: NextRequest) {
  if (!isAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const repoId = req.nextUrl.searchParams.get("repoId");
  if (!repoId) return NextResponse.json({ items: [], completed: {} });

  const supabase = getServiceSupabase();
  if (!supabase) return NextResponse.json({ items: [], completed: {} });

  const { data, error } = await supabase
    .from("repo_checklist")
    .select("items, completed")
    .eq("repo_id", repoId)
    .single();

  if (error && error.code !== "PGRST116") {
    console.error("Supabase GET error:", error);
    // Table may not exist yet — return empty gracefully
    return NextResponse.json({ items: [], completed: {} });
  }

  return NextResponse.json({
    items: data?.items ?? [],
    completed: data?.completed ?? {},
  });
}

// POST — extract checklist items from analyses and save to DB
export async function POST(req: NextRequest) {
  if (!isAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { repoId, analyses } = await req.json() as {
    repoId: string;
    analyses: Record<ChecklistCategory, string>;
  };

  if (!repoId || !analyses) {
    return NextResponse.json({ error: "Missing fields" }, { status: 400 });
  }

  const newItems = extractChecklistItems(analyses);

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json({ items: newItems, warning: "Supabase not configured" });
  }

  // Load existing items + completion state, then merge
  const { data: existing } = await supabase
    .from("repo_checklist")
    .select("items, completed")
    .eq("repo_id", repoId)
    .single();

  const existingItems: ChecklistItem[] = existing?.items ?? [];
  const items = mergeChecklistItems(existingItems, newItems);

  const { error } = await supabase.from("repo_checklist").upsert(
    { repo_id: repoId, items, completed: existing?.completed ?? {}, updated_at: new Date().toISOString() },
    { onConflict: "repo_id" }
  );

  if (error) {
    console.error("Supabase upsert error:", error);
    // Return items even if DB save failed (client already has them in localStorage)
    return NextResponse.json({ items, warning: error.message });
  }

  return NextResponse.json({ items });
}

// PATCH — toggle completion state for an item
export async function PATCH(req: NextRequest) {
  if (!isAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { repoId, completed } = await req.json() as {
    repoId: string;
    completed: Record<string, boolean>;
  };
  if (!repoId) return NextResponse.json({ error: "Missing repoId" }, { status: 400 });

  const supabase = getServiceSupabase();
  if (!supabase) return NextResponse.json({ ok: false, warning: "Supabase not configured" });

  await supabase
    .from("repo_checklist")
    .update({ completed, updated_at: new Date().toISOString() })
    .eq("repo_id", repoId);

  return NextResponse.json({ ok: true });
}
