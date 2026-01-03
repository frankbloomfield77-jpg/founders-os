"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type GapDefinition = {
  id: string; // e.g. "GAP_MKT_ICP_001"
  category: string; // e.g. "Marketing"
  name: string; // e.g. "ICP not defined"
  description: string | null;
};

type StartupGapRow = {
  id: string;
  startup_id: string;
  gap_definition_id: string;
  status: string; // 'red' | 'amber' | 'green'
  priority: number; // 1..5
  reason: string | null;
  snapshot_at: string | null;
};

type ComputedGap = {
  gap_definition_id: string;
  priority: number; // 1 = highest
  reason: string;
  status: "red" | "amber" | "green";
};

export default function DashboardPage() {
  const params = useParams();
  const startupId = useMemo(() => String((params as any)?.startupId || ""), [params]);
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [startupName, setStartupName] = useState<string>("");

  const [problem, setProblem] = useState("");
  const [solution, setSolution] = useState("");
  const [pricing, setPricing] = useState("");
  const [icp, setIcp] = useState("");

  const [definitions, setDefinitions] = useState<GapDefinition[]>([]);
  const [gaps, setGaps] = useState<StartupGapRow[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // NEW: credits UI
  const [creditsRemaining, setCreditsRemaining] = useState<number | null>(null);
  const [creditsReset, setCreditsReset] = useState<string | null>(null);
  const [creditsLoading, setCreditsLoading] = useState(false);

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

  function diagnoseGaps(defs: GapDefinition[]): ComputedGap[] {
    const hasIcp = icp.trim().length >= 30;
    const hasProblem = problem.trim().length >= 25;
    const hasSolution = solution.trim().length >= 25;
    const hasPricing = pricing.trim().length >= 10;

    const pick = (id: string) => defs.find((d) => d.id === id) || null;

    const out: ComputedGap[] = [];

    if (!hasIcp && pick("GAP_MKT_ICP_001")) {
      out.push({
        gap_definition_id: "GAP_MKT_ICP_001",
        priority: 1,
        status: "red",
        reason:
          "ICP is missing/too short. Define one beachhead customer: role, context, trigger, current workaround, and why now. Validate with 5 interviews.",
      });
    }

    if (!hasProblem && pick("GAP_PROD_PROBLEM_001")) {
      out.push({
        gap_definition_id: "GAP_PROD_PROBLEM_001",
        priority: 2,
        status: "red",
        reason:
          "Problem statement is missing/too light. Rewrite as WHO + PROBLEM + IMPACT + CURRENT WORKAROUND. Add 5 customer quotes + one success metric.",
      });
    }

    if (!hasSolution && pick("GAP_PROD_SOLUTION_001")) {
      out.push({
        gap_definition_id: "GAP_PROD_SOLUTION_001",
        priority: 3,
        status: "amber",
        reason:
          "Solution summary is missing/too short. Describe workflow (input→steps→output), define a 2-week MVP, and write 3 user stories with acceptance criteria.",
      });
    }

    if (!hasPricing && pick("GAP_FIN_PRICING_001")) {
      out.push({
        gap_definition_id: "GAP_FIN_PRICING_001",
        priority: 4,
        status: "amber",
        reason:
          "Pricing hypothesis missing. Pick a model (subscription/usage/service), define 3 tiers, and run 5 willingness-to-pay conversations.",
      });
    }

    return out.slice(0, 5).map((g, idx) => ({ ...g, priority: idx + 1 }));
  }

  async function loadAll() {
    setErrorMsg(null);
    setLoading(true);

    if (!startupId) {
      setErrorMsg("Missing startupId in the URL.");
      setLoading(false);
      return;
    }

    const { data: userRes } = await supabase.auth.getUser();
    if (!userRes.user) {
      setLoading(false);
      router.push("/login");
      return;
    }

    // NEW: load credits on dashboard
    await fetchCredits();

    const s = await supabase.from("startups").select("*").eq("id", startupId).single();
    if (s.error) {
      setErrorMsg(s.error.message);
      setLoading(false);
      return;
    }

    setStartupName(s.data?.name || "");
    setIcp(s.data?.icp_text || "");

    const st = await supabase.from("startup_state").select("*").eq("startup_id", startupId).single();
    if (!st.error && st.data) {
      setProblem(st.data.problem_statement || "");
      setSolution(st.data.solution_summary || "");
      setPricing(st.data.pricing_hypothesis || "");
    }

    const defs = await supabase.from("gap_definitions").select("id,category,name,description");
    if (defs.error) {
      setErrorMsg(defs.error.message);
      setLoading(false);
      return;
    }
    setDefinitions(defs.data as GapDefinition[]);

    const existing = await supabase
      .from("startup_gaps")
      .select("*")
      .eq("startup_id", startupId)
      .order("priority", { ascending: true });

    if (!existing.error && existing.data) {
      setGaps(existing.data as any);
    }

    setLoading(false);
  }

  async function runDiagnosis() {
    setErrorMsg(null);

    if (!startupId) return alert("Missing startupId in URL.");
    if (!definitions.length) return alert("No gap definitions found.");

    const { data: userRes } = await supabase.auth.getUser();
    if (!userRes.user) return router.push("/login");

    const computed = diagnoseGaps(definitions);

    const del = await supabase.from("startup_gaps").delete().eq("startup_id", startupId);
    if (del.error) return alert(del.error.message);

    if (computed.length) {
      const ins = await supabase
        .from("startup_gaps")
        .insert(
          computed.map((g) => ({
            startup_id: startupId,
            gap_definition_id: g.gap_definition_id,
            status: g.status,
            priority: g.priority,
            reason: g.reason,
            snapshot_at: new Date().toISOString(),
          }))
        )
        .select("*");

      if (ins.error) return alert(`Insert failed: ${ins.error.message}`);
    }

    const refreshed = await supabase
      .from("startup_gaps")
      .select("*")
      .eq("startup_id", startupId)
      .order("priority", { ascending: true });

    if (refreshed.error) return alert(refreshed.error.message);

    setGaps(refreshed.data as any);
    alert("Diagnosis complete.");
  }

  async function generateRoadmap() {
    setErrorMsg(null);

    if (!startupId) return alert("Missing startupId.");

    const { data: userRes } = await supabase.auth.getUser();
    if (!userRes.user) return router.push("/login");

    // Optional: prevent roadmap generation when out of credits
    // (Roadmap generation itself doesn't consume credits; this is just UX gating)
    if (creditsRemaining !== null && creditsRemaining <= 0) {
      return alert(`Out of AI credits. Resets ${creditsReset || "next month"}.`);
    }

    // Load current gaps
    const g = await supabase
      .from("startup_gaps")
      .select("gap_definition_id,priority,status,reason")
      .eq("startup_id", startupId)
      .order("priority", { ascending: true });

    if (g.error) return alert(g.error.message);

    // Create plan
    const planRes = await supabase
      .from("roadmap_plans")
      .insert({ startup_id: startupId, duration_weeks: 12 })
      .select("*")
      .single();

    if (planRes.error) return alert(planRes.error.message);

    const planId = planRes.data.id;

    const weekMilestones = [
      { title: "Define ICP + interview script", desc: "Lock the beachhead and schedule 5 interviews." },
      { title: "Problem validation", desc: "Run interviews and capture pain, triggers, and outcomes." },
      { title: "Solution + MVP scope", desc: "Define workflow and smallest MVP to prove value." },
      { title: "Landing page + positioning", desc: "Draft copy and run early interest tests." },
      { title: "Pricing hypothesis", desc: "Pick model + tiers and test willingness-to-pay." },
      { title: "Build MVP sprint 1", desc: "Ship the smallest usable version." },
      { title: "Build MVP sprint 2", desc: "Finish core loop + polish onboarding." },
      { title: "Beta users + feedback loop", desc: "Recruit 5–10 testers and iterate." },
      { title: "GTM channel experiment 1", desc: "Run one channel with a clear success metric." },
      { title: "GTM channel experiment 2", desc: "Run a second channel and compare CAC/activation." },
      { title: "Launch prep", desc: "Fix blockers, write launch plan, instrument analytics." },
      { title: "Launch + review", desc: "Launch, measure, and re-run diagnosis." },
    ];

    const weeksInsert = await supabase
      .from("roadmap_weeks")
      .insert(
        weekMilestones.map((w, i) => ({
          plan_id: planId,
          week_number: i + 1,
          milestone_title: w.title,
          milestone_description: w.desc,
        }))
      )
      .select("*");

    if (weeksInsert.error) return alert(weeksInsert.error.message);

    const weeks = weeksInsert.data as any[];

    const week1 = weeks.find((w) => w.week_number === 1)?.id;
    const week2 = weeks.find((w) => w.week_number === 2)?.id;
    const week3 = weeks.find((w) => w.week_number === 3)?.id;
    const week4 = weeks.find((w) => w.week_number === 4)?.id;

    const tasks: any[] = [];

    if (week1) {
      tasks.push(
        {
          week_id: week1,
          category: "Marketing",
          title: "Write ICP (2–3 paragraphs)",
          description: "Role, context, trigger, alternatives, why now.",
          task_type: "output",
          estimated_minutes: 60,
        },
        {
          week_id: week1,
          category: "Sales",
          title: "Create interview script",
          description: "10 questions focused on pain, workaround, and outcome.",
          task_type: "output",
          estimated_minutes: 45,
        },
        {
          week_id: week1,
          category: "Sales",
          title: "Schedule 5 interviews",
          description: "Book times with target users.",
          task_type: "action",
          estimated_minutes: 60,
        }
      );
    }

    if (week2) {
      tasks.push(
        { week_id: week2, category: "Sales", title: "Run 5 interviews", description: "Record notes + quotes.", task_type: "action", estimated_minutes: 180 },
        {
          week_id: week2,
          category: "Product",
          title: "Rewrite problem statement",
          description: "WHO + PROBLEM + IMPACT + CURRENT WORKAROUND.",
          task_type: "output",
          estimated_minutes: 45,
        }
      );
    }

    if (week3) {
      tasks.push(
        { week_id: week3, category: "Product", title: "Define MVP scope", description: "Smallest MVP that proves value in <2 weeks.", task_type: "output", estimated_minutes: 60 },
        { week_id: week3, category: "Product", title: "Write 3 user stories", description: "Include acceptance criteria.", task_type: "output", estimated_minutes: 60 }
      );
    }

    if (week4) {
      tasks.push(
        { week_id: week4, category: "Marketing", title: "Draft landing page copy", description: "Headline, subhead, benefits, CTA.", task_type: "output", estimated_minutes: 60 },
        { week_id: week4, category: "Marketing", title: "Publish simple landing page", description: "Collect emails for early access.", task_type: "action", estimated_minutes: 60 }
      );
    }

    // Add “address gap” tasks for top gaps
    const top = (g.data || []).slice(0, 4);
    for (const gap of top) {
      tasks.push({
        week_id: week1 || weeks[0].id,
        category: "Gap",
        title: `Address gap: ${gap.gap_definition_id}`,
        description: gap.reason || "Complete the recommended action for this gap.",
        task_type: "action",
        estimated_minutes: 45,
      });
    }

    if (tasks.length) {
      const insTasks = await supabase.from("tasks").insert(tasks);
      if (insTasks.error) return alert(insTasks.error.message);
    }

    router.push(`/app/${startupId}/roadmap`);
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startupId]);

  if (loading) return <main style={{ padding: 40 }}>Loading…</main>;

  const outOfCredits = creditsRemaining !== null && creditsRemaining <= 0;

  return (
    <main style={{ padding: 40, maxWidth: 980, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 800 }}>
            Dashboard {startupName ? `— ${startupName}` : ""}
          </h1>
          <p style={{ marginTop: 6, opacity: 0.85 }}>
            Diagnose what’s missing, then do the next best actions.
          </p>
        </div>

        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          {/* NEW: credits pill */}
          <div
            style={{
              padding: "10px 14px",
              border: "1px solid #333",
              borderRadius: 12,
              opacity: 0.9,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
            title="AI credits refresh monthly"
          >
            <span style={{ opacity: 0.85 }}>AI credits:</span>
            <b>{creditsRemaining ?? "—"}</b>
            {creditsReset ? <span style={{ opacity: 0.75 }}>(resets {creditsReset})</span> : null}
            {creditsLoading ? <span style={{ opacity: 0.6 }}>…</span> : null}
          </div>

          {outOfCredits && (
            <button
              style={{ padding: "10px 14px" }}
              onClick={() => router.push("/billing")}
              title="Upgrade to get more credits"
            >
              Upgrade
            </button>
          )}

          <button style={{ padding: "10px 14px" }} onClick={() => router.push(`/app/${startupId}/onboarding`)}>
            Edit Onboarding
          </button>
          <button style={{ padding: "10px 14px" }} onClick={runDiagnosis}>
            Run Diagnosis
          </button>
          <button
            style={{ padding: "10px 14px", opacity: outOfCredits ? 0.5 : 1 }}
            onClick={generateRoadmap}
            disabled={outOfCredits}
            title={outOfCredits ? `Out of credits. Resets ${creditsReset || "next month"}.` : ""}
          >
            Generate Roadmap
          </button>
          <button style={{ padding: "10px 14px" }} onClick={() => loadAll()}>
            Refresh
          </button>
          <button style={{ padding: "10px 14px" }} onClick={() => router.push("/app")}>
            Back to Startups
          </button>
        </div>
      </div>

      {errorMsg && (
        <div style={{ marginTop: 16, padding: 12, border: "1px solid #a33", borderRadius: 10 }}>
          <b>Error:</b> {errorMsg}
        </div>
      )}

      <section style={{ marginTop: 18, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <div style={{ border: "1px solid #333", borderRadius: 12, padding: 14 }}>
          <h2 style={{ fontSize: 16, fontWeight: 800 }}>Current inputs</h2>
          <p style={{ marginTop: 8, opacity: 0.85 }}>
            <b>ICP:</b> {icp ? "✅" : "—"}
          </p>
          <p style={{ marginTop: 6, opacity: 0.85 }}>
            <b>Problem:</b> {problem ? "✅" : "—"}
          </p>
          <p style={{ marginTop: 6, opacity: 0.85 }}>
            <b>Solution:</b> {solution ? "✅" : "—"}
          </p>
          <p style={{ marginTop: 6, opacity: 0.85 }}>
            <b>Pricing:</b> {pricing ? "✅" : "—"}
          </p>
        </div>

        <div style={{ border: "1px solid #333", borderRadius: 12, padding: 14 }}>
          <h2 style={{ fontSize: 16, fontWeight: 800 }}>How to use this</h2>
          <ol style={{ marginTop: 8, opacity: 0.9 }}>
            <li>Fill onboarding (clear, specific answers).</li>
            <li>Run diagnosis to detect the highest risk gaps.</li>
            <li>Do the reasons/actions for the top 1–2 gaps first.</li>
          </ol>
        </div>
      </section>

      <section style={{ marginTop: 16 }}>
        <h2 style={{ fontSize: 18, fontWeight: 800 }}>Top gaps</h2>
        <p style={{ marginTop: 6, opacity: 0.85 }}>Ordered by priority (1 is highest).</p>

        <div style={{ marginTop: 10 }}>
          {gaps.map((g) => {
            const def = definitions.find((d) => d.id === g.gap_definition_id) || null;

            return (
              <div key={g.id} style={{ border: "1px solid #333", borderRadius: 12, padding: 14, marginBottom: 12 }}>
                <div style={{ fontSize: 16, fontWeight: 800 }}>{def?.name || g.gap_definition_id}</div>
                <div style={{ opacity: 0.8, marginTop: 4 }}>
                  Category: {def?.category || "—"} • Priority: {g.priority} • Status: {g.status}
                </div>

                <p style={{ marginTop: 10, opacity: 0.9 }}>
                  <b>Why this matters:</b> {g.reason || def?.description || "—"}
                </p>
              </div>
            );
          })}

          {!gaps.length && (
            <div style={{ marginTop: 10, padding: 14, border: "1px solid #333", borderRadius: 12 }}>
              No gaps detected yet. Click <b>Run Diagnosis</b>.
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
