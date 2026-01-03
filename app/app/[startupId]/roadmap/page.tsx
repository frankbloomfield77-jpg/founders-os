"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Plan = {
  id: string;
  startup_id: string;
  duration_weeks: number;
};

type Week = {
  id: string;
  plan_id: string;
  week_number: number;
  milestone_title: string;
  milestone_description: string | null;
};

type Task = {
  id: string;
  week_id: string;
  category: string;
  title: string;
  description: string | null;
  task_type: "template" | "output" | "action";
  status: "todo" | "doing" | "done" | "blocked";
  estimated_minutes: number;
};

type Startup = {
  id: string;
  name: string;
  industry: string;
  business_model: string;
  stage: string;
  icp_text: string | null;
};

type StartupState = {
  startup_id: string;
  problem_statement: string | null;
  solution_summary: string | null;
  pricing_hypothesis: string | null;
  notes?: any; // jsonb
};

const STATUS_ORDER: Task["status"][] = ["todo", "doing", "done", "blocked"];

/**
 * IMPORTANT:
 * Your DB constraint allows:
 * ('interview_script','pricing_model','icp','copy','other')
 * So we map app "kinds" into those allowed values.
 */
function guessKindFromTask(t: Task) {
  const s = `${t.title} ${t.description || ""}`.toLowerCase();

  if (s.includes("icp")) return "icp";
  if (s.includes("pricing")) return "pricing_model";
  if (s.includes("interview")) return "interview_script";
  if (s.includes("landing") || s.includes("copy")) return "copy";

  return "other";
}

type Target =
  | { mode: "column"; table: "startups"; field: "icp_text" }
  | { mode: "column"; table: "startup_state"; field: "problem_statement" | "solution_summary" | "pricing_hypothesis" }
  | { mode: "notes"; key: "mvp_scope" | "interview_script" | "landing_copy" };

function kindToTarget(kind: string): Target | null {
  if (kind === "icp") return { mode: "column", table: "startups", field: "icp_text" };
  return null;
}

export default function RoadmapPage() {
  const params = useParams();
  const startupId = useMemo(() => String((params as any)?.startupId || ""), [params]);
  const router = useRouter();

  const [plan, setPlan] = useState<Plan | null>(null);
  const [weeks, setWeeks] = useState<Week[]>([]);
  const [tasksByWeek, setTasksByWeek] = useState<Record<string, Task[]>>({});
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const [startup, setStartup] = useState<Startup | null>(null);
  const [state, setState] = useState<StartupState | null>(null);

  // Credits UI
  const [creditsRemaining, setCreditsRemaining] = useState<number | null>(null);
  const [creditsReset, setCreditsReset] = useState<string | null>(null);
  const [creditsLoading, setCreditsLoading] = useState(false);

  // AI modal state
  const [aiOpen, setAiOpen] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiText, setAiText] = useState("");
  const [aiTask, setAiTask] = useState<Task | null>(null);

  async function fetchCredits() {
    setCreditsLoading(true);
    const cr = await supabase.rpc("get_ai_credits");
    setCreditsLoading(false);

    if (!cr.error) {
      const row = Array.isArray(cr.data) ? cr.data[0] : (cr.data as any);
      setCreditsRemaining(row?.credits_remaining ?? null);
      setCreditsReset(row?.period_end ?? null);
    }
  }

  async function load() {
    setErr(null);
    setLoading(true);

    const { data: userRes } = await supabase.auth.getUser();
    if (!userRes.user) return router.push("/login");

    await fetchCredits();

    const s = await supabase.from("startups").select("*").eq("id", startupId).single();
    if (!s.error) setStartup(s.data as any);

    const st = await supabase.from("startup_state").select("*").eq("startup_id", startupId).maybeSingle();
    if (!st.error) setState(st.data as any);

    const p = await supabase
      .from("roadmap_plans")
      .select("*")
      .eq("startup_id", startupId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (p.error) {
      setErr(p.error.message);
      setLoading(false);
      return;
    }

    if (!p.data) {
      setPlan(null);
      setWeeks([]);
      setTasksByWeek({});
      setLoading(false);
      return;
    }

    setPlan(p.data);

    const w = await supabase
      .from("roadmap_weeks")
      .select("*")
      .eq("plan_id", p.data.id)
      .order("week_number", { ascending: true });

    if (w.error) {
      setErr(w.error.message);
      setLoading(false);
      return;
    }

    setWeeks(w.data || []);

    const weekIds = (w.data || []).map((x) => x.id);
    if (!weekIds.length) {
      setTasksByWeek({});
      setLoading(false);
      return;
    }

    const t = await supabase
      .from("tasks")
      .select("*")
      .in("week_id", weekIds)
      .order("estimated_minutes", { ascending: true });

    if (t.error) {
      setErr(t.error.message);
      setLoading(false);
      return;
    }

    const map: Record<string, Task[]> = {};
    for (const task of t.data || []) {
      map[task.week_id] = map[task.week_id] || [];
      map[task.week_id].push(task);
    }

    setTasksByWeek(map);
    setLoading(false);
  }

  async function toggleTask(task: Task) {
    const next = STATUS_ORDER[(STATUS_ORDER.indexOf(task.status) + 1) % STATUS_ORDER.length];

    const res = await supabase.from("tasks").update({ status: next }).eq("id", task.id).select("*").single();
    if (res.error) return alert(res.error.message);

    setTasksByWeek((prev) => {
      const copy = { ...prev };
      copy[task.week_id] = copy[task.week_id].map((t) => (t.id === task.id ? { ...t, status: next } : t));
      return copy;
    });
  }

  function weekProgress(weekId: string) {
    const tasks = tasksByWeek[weekId] || [];
    if (!tasks.length) return 0;
    const done = tasks.filter((t) => t.status === "done").length;
    return Math.round((done / tasks.length) * 100);
  }

  /**
   * SERVER-ONLY CHARGING:
   * This function does NOT call consume_ai_credit().
   * The API route handles credits and returns updated counters.
   */
  async function generateAIForTask(task: Task) {
    setAiTask(task);
    setAiOpen(true);
    setAiLoading(true);
    setAiText("");

    const kind = guessKindFromTask(task);

    const payload = {
      kind,
      startupId,
      startupName: startup?.name || undefined,
      industry: startup?.industry || undefined,
      businessModel: startup?.business_model || undefined,
      stage: startup?.stage || undefined,
      taskTitle: task.title,
      taskDescription: task.description || undefined,
      currentInputs: {
        icp: startup?.icp_text || "",
        problem: state?.problem_statement || "",
        solution: state?.solution_summary || "",
        pricing: state?.pricing_hypothesis || "",
        notes: (state as any)?.notes || {},
      },
    };

    try {
      const session = await supabase.auth.getSession();
      const token = session.data.session?.access_token;
      if (!token) throw new Error("Missing session token. Please log in again.");

      const r = await fetch("/api/ai/task", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const raw = await r.text();
      let j: any;
      try {
        j = JSON.parse(raw);
      } catch {
        throw new Error(`API returned non-JSON (HTTP ${r.status}). First 200 chars:\n${raw.slice(0, 200)}`);
      }

      if (r.status === 402) {
        setCreditsRemaining(j?.credits_remaining ?? 0);
        setCreditsReset(j?.period_end ?? null);
        throw new Error(j?.error || "Out of AI credits.");
      }

      if (!r.ok) throw new Error(j?.error || "AI failed");

      setAiText(j.text || "");

      // Update credits UI from server response (authoritative)
      if (typeof j.credits_remaining === "number") setCreditsRemaining(j.credits_remaining);
      if (j.period_end) setCreditsReset(j.period_end);
    } catch (e: any) {
      alert(e?.message || "AI failed");
      setAiOpen(false);

      // Keep UI in sync (optional)
      await fetchCredits();
    } finally {
      setAiLoading(false);
    }
  }

  async function saveAIToAssets() {
    if (!aiTask || !aiText) return;

    const assetType = `task_output:${guessKindFromTask(aiTask)}`;

    const ins = await supabase.from("assets").insert({
      startup_id: startupId,
      asset_type: assetType,
      content: {
        task_id: aiTask.id,
        task_title: aiTask.title,
        text: aiText,
        generated_at: new Date().toISOString(),
      },
      source: "AI",
      version: 1,
    });

    if (ins.error) return alert(ins.error.message);

    alert("Saved to Assets.");
    setAiOpen(false);
  }

  async function applyAIToStartup() {
    if (!aiTask || !aiText) return;

    const kind = guessKindFromTask(aiTask);
    const target = kindToTarget(kind);

    if (!target) {
      return alert("This output type can’t be applied automatically yet. Use Save to Assets.");
    }

    const needsState = target.mode === "notes" || (target.mode === "column" && target.table === "startup_state");
    if (needsState) {
      const upsertState = await supabase
        .from("startup_state")
        .upsert({ startup_id: startupId }, { onConflict: "startup_id" });
      if (upsertState.error) return alert(upsertState.error.message);
    }

    if (target.mode === "column") {
      const update =
        target.table === "startups"
          ? await supabase.from("startups").update({ [target.field]: aiText }).eq("id", startupId)
          : await supabase.from("startup_state").update({ [target.field]: aiText }).eq("startup_id", startupId);

      if (update.error) return alert(update.error.message);
    } else {
      const currentNotes = (state as any)?.notes || {};
      const nextNotes = { ...currentNotes, [target.key]: aiText };

      const update = await supabase.from("startup_state").update({ notes: nextNotes }).eq("startup_id", startupId);
      if (update.error) return alert(update.error.message);
    }

    alert("Applied to startup.");
    await load();
    setAiOpen(false);
  }

  async function copyAIToClipboard() {
    if (!aiText) return;
    try {
      await navigator.clipboard.writeText(aiText);
      alert("Copied.");
    } catch {
      alert("Copy failed. Select the text and copy manually.");
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startupId]);

  if (loading) return <main style={{ padding: 40 }}>Loading…</main>;

  const aiDisabled = creditsRemaining !== null && creditsRemaining <= 0;

  return (
    <main style={{ padding: 40, maxWidth: 980, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 800 }}>Roadmap</h1>
          <p style={{ opacity: 0.85 }}>Click a task to change status. Use AI on output tasks.</p>
        </div>

        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <div style={{ opacity: 0.85 }}>
            AI credits: <b>{creditsRemaining ?? "—"}</b>
            {creditsReset ? <span style={{ marginLeft: 8 }}>(resets {creditsReset})</span> : null}
            {creditsLoading ? <span style={{ marginLeft: 8, opacity: 0.7 }}>…</span> : null}
          </div>
          <button onClick={() => router.push(`/app/${startupId}/dashboard`)}>Back to Dashboard</button>
          <button onClick={load}>Refresh</button>
        </div>
      </div>

      {err && (
        <div style={{ marginTop: 16, padding: 12, border: "1px solid #a33" }}>
          <b>Error:</b> {err}
        </div>
      )}

      {!plan && <div style={{ marginTop: 20 }}>No roadmap yet. Generate one from the Dashboard.</div>}

      {weeks.map((w) => (
        <div
          key={w.id}
          style={{
            marginTop: 20,
            padding: 16,
            border: "1px solid #333",
            borderRadius: 12,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <div>
              <h2>
                Week {w.week_number}: {w.milestone_title}
              </h2>
              <p style={{ opacity: 0.85 }}>{w.milestone_description}</p>
            </div>
            <div style={{ fontWeight: 700 }}>{weekProgress(w.id)}%</div>
          </div>

          <div style={{ marginTop: 10 }}>
            {(tasksByWeek[w.id] || []).map((t) => {
              const canAI = t.task_type === "output";

              return (
                <div
                  key={t.id}
                  style={{
                    marginTop: 8,
                    padding: 10,
                    border: "1px solid #444",
                    borderRadius: 8,
                    background:
                      t.status === "done"
                        ? "#0f5132"
                        : t.status === "doing"
                        ? "#1c4966"
                        : t.status === "blocked"
                        ? "#842029"
                        : "transparent",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                    <div
                      onClick={() => toggleTask(t)}
                      style={{ cursor: "pointer", flex: 1 }}
                      title="Click to change status"
                    >
                      <b>[{t.status}]</b> {t.title} ({t.estimated_minutes} min)
                      {t.description && <div style={{ opacity: 0.85 }}>{t.description}</div>}
                    </div>

                    {canAI && (
                      <button
                        disabled={aiDisabled || aiLoading}
                        onClick={() => generateAIForTask(t)}
                        style={{ height: 36, alignSelf: "flex-start", opacity: aiDisabled ? 0.5 : 1 }}
                        title={aiDisabled ? `Out of credits. Resets ${creditsReset || "next month"}.` : ""}
                      >
                        Generate with AI
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {/* AI Modal */}
      {aiOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.6)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
          onClick={() => !aiLoading && setAiOpen(false)}
        >
          <div
            style={{
              width: "min(900px, 100%)",
              background: "#0b0b0b",
              border: "1px solid #333",
              borderRadius: 12,
              padding: 16,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: 16 }}>AI Draft</div>
                <div style={{ opacity: 0.8, marginTop: 4 }}>{aiTask?.title}</div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button disabled={aiLoading || !aiText} onClick={applyAIToStartup}>
                  Apply
                </button>
                <button disabled={aiLoading || !aiText} onClick={saveAIToAssets}>
                  Save to Assets
                </button>
                <button disabled={aiLoading || !aiText} onClick={copyAIToClipboard}>
                  Copy
                </button>
                <button disabled={aiLoading} onClick={() => setAiOpen(false)}>
                  Close
                </button>
              </div>
            </div>

            <div style={{ marginTop: 12 }}>
              {aiLoading ? (
                <div style={{ opacity: 0.85 }}>Generating…</div>
              ) : (
                <textarea
                  value={aiText}
                  onChange={(e) => setAiText(e.target.value)}
                  style={{
                    width: "100%",
                    minHeight: 360,
                    background: "#111",
                    color: "white",
                    border: "1px solid #333",
                    borderRadius: 10,
                    padding: 12,
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
