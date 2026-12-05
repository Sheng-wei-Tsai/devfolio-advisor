import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

function getServiceSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

function isAuthenticated(req: NextRequest): boolean {
  return Boolean(req.cookies.get("gh_token")?.value);
}

export async function GET(req: NextRequest) {
  if (!isAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const repoId = req.nextUrl.searchParams.get("repoId");
  if (!repoId) return NextResponse.json({});

  const supabase = getServiceSupabase();
  if (!supabase) return NextResponse.json({});

  const { data } = await supabase
    .from("analysis_results")
    .select("persona, content")
    .eq("repo_id", repoId);

  const results: Record<string, string> = {};
  for (const row of data ?? []) {
    results[row.persona] = row.content;
  }
  return NextResponse.json(results);
}

export async function POST(req: NextRequest) {
  if (!isAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { repoId, persona, content } = await req.json();
  if (!repoId || !persona) {
    return NextResponse.json({ error: "Missing fields" }, { status: 400 });
  }

  const supabase = getServiceSupabase();
  if (!supabase) return NextResponse.json({ ok: false, warning: "Supabase not configured" });

  await supabase.from("analysis_results").upsert(
    { repo_id: repoId, persona, content, updated_at: new Date().toISOString() },
    { onConflict: "repo_id,persona" }
  );

  return NextResponse.json({ ok: true });
}
