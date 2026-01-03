import { NextResponse } from "next/server";
import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";

function getSupabaseClientWithToken(token: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  return createClient(url, anon, {
    global: {
      headers: { Authorization: `Bearer ${token}` },
    },
  });
}

const ALLOWED_KINDS = new Set(["interview_script", "pricing_model", "icp", "copy", "other"]);

function normalizeKind(input: any): string {
  const k = String(input || "").toLowerCase().trim();
  if (ALLOWED_KINDS.has(k)) return k;

  if (k.includes("pricing")) return "pricing_model";
  if (k.includes("interview")) return "interview_script";
  if (k.includes("icp")) return "icp";
  if (k.includes("landing") || k.includes("copy")) return "copy";

  return "other";
}

function isUuid(v: any): v is string {
  if (typeof v !== "string") return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
}

export async function POST(req: Request) {
  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

  let token = "";

  try {
    const authHeader = req.headers.get("authorization") || "";
    token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    if (!token) return NextResponse.json({ error: "Missing auth token" }, { status: 401 });

    const supa = getSupabaseClientWithToken(token);

    // validate session
    const userRes = await supa.auth.getUser();
    if (userRes.error || !userRes.data.user) {
      return NextResponse.json({ error: "Invalid session" }, { status: 401 });
    }

    const body = await req.json();

    // NEW: cap payload size (prevents abuse / accidental huge bodies)
    const rawSize = JSON.stringify(body || {}).length;
    if (rawSize > 60_000) {
      return NextResponse.json({ error: "Payload too large" }, { status: 413 });
    }

    const kind = normalizeKind(body?.kind);
    const startupIdRaw = body?.startupId ?? null;
    const startupId: string | null = isUuid(startupIdRaw) ? startupIdRaw : null;

    // Optional: ownership check. If RLS blocks it, it will look like "not found" -> treat as forbidden.
    if (startupId) {
      const own = await supa.from("startups").select("id").eq("id", startupId).maybeSingle();
      if (own.error) return NextResponse.json({ error: own.error.message }, { status: 500 });
      if (!own.data) return NextResponse.json({ error: "Forbidden: invalid startupId" }, { status: 403 });
    }

    // 1) consume credit (atomic + logged)
    const credit = await supa.rpc("consume_ai_credit", {
      p_kind: kind,
      p_startup_id: startupId,
    });

    if (credit.error) return NextResponse.json({ error: credit.error.message }, { status: 500 });

    const row = Array.isArray(credit.data) ? credit.data[0] : credit.data;

    if (!row?.allowed) {
      return NextResponse.json(
        {
          error: `Out of AI credits. Resets on ${row?.period_end}.`,
          credits_remaining: row?.credits_remaining ?? 0,
          period_end: row?.period_end ?? null,
        },
        { status: 402 }
      );
    }

    // 2) generate (NEW: refund only if generation fails)
    try {
      const prompt = buildPrompt({ ...body, kind });

      const completion = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: "You are a startup operator. Be practical and structured." },
          { role: "user", content: prompt },
        ],
        temperature: 0.4,
      });

      const text = completion.choices?.[0]?.message?.content || "";

      return NextResponse.json({
        text,
        kind,
        credits_remaining: row?.credits_remaining ?? null,
        period_end: row?.period_end ?? null,
      });
    } catch (genErr: any) {
      // Refund ONLY if OpenAI/prompt generation failed AFTER charging
      try {
        const supa2 = getSupabaseClientWithToken(token);
        await supa2.rpc("refund_ai_credit");
      } catch {
        // ignore refund issues
      }

      return NextResponse.json({ error: genErr?.message || "AI generation failed" }, { status: 500 });
    }
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Server error" }, { status: 500 });
  }
}

function buildPrompt(payload: any) {
  const kind = payload?.kind || "other";
  const name = payload?.startupName || "the startup";
  const industry = payload?.industry || "unknown";
  const stage = payload?.stage || "unknown";
  const taskTitle = payload?.taskTitle || "";
  const taskDescription = payload?.taskDescription || "";
  const inputs = payload?.currentInputs || {};

  return `
Task kind: ${kind}
Startup: ${name}
Industry: ${industry}
Stage: ${stage}

Task:
- Title: ${taskTitle}
- Description: ${taskDescription}

Current inputs:
- ICP: ${inputs.icp || ""}
- Problem: ${inputs.problem || ""}
- Solution: ${inputs.solution || ""}
- Pricing: ${inputs.pricing || ""}

Write a clear, actionable output for the task. Use headings and bullet points.
`.trim();
}
