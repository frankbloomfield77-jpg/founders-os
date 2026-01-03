"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function OnboardingPage() {
  const params = useParams();
  const startupId = useMemo(() => String(params.startupId), [params]);
  const router = useRouter();

  const [loading, setLoading] = useState(true);

  const [problem, setProblem] = useState("");
  const [solution, setSolution] = useState("");
  const [pricing, setPricing] = useState("");
  const [icp, setIcp] = useState("");

  useEffect(() => {
    (async () => {
      const { data: userRes } = await supabase.auth.getUser();
      if (!userRes.user) return router.push("/login");

      const { data, error } = await supabase
        .from("startups")
        .select("*")
        .eq("id", startupId)
        .single();

      if (error) return alert(error.message);

      setIcp(data.icp_text || "");
      setLoading(false);
    })();
  }, [router, startupId]);

  if (loading) return <main style={{ padding: 40 }}>Loading…</main>;

  return (
    <main style={{ padding: 40, maxWidth: 720, margin: "0 auto" }}>
      <h1 style={{ fontSize: 28, fontWeight: 800 }}>
        Startup Onboarding
      </h1>

      <p style={{ marginTop: 6, opacity: 0.85 }}>
        Answer once. Founders OS will diagnose what’s missing.
      </p>

      <label style={{ display: "block", marginTop: 20 }}>
        Who is your ideal customer?
      </label>
      <textarea
        style={{ width: "100%", padding: 10, marginTop: 6, minHeight: 70 }}
        value={icp}
        onChange={(e) => setIcp(e.target.value)}
      />

      <label style={{ display: "block", marginTop: 14 }}>
        What problem are you solving?
      </label>
      <textarea
        style={{ width: "100%", padding: 10, marginTop: 6, minHeight: 70 }}
        value={problem}
        onChange={(e) => setProblem(e.target.value)}
      />

      <label style={{ display: "block", marginTop: 14 }}>
        What is your solution?
      </label>
      <textarea
        style={{ width: "100%", padding: 10, marginTop: 6, minHeight: 70 }}
        value={solution}
        onChange={(e) => setSolution(e.target.value)}
      />

      <label style={{ display: "block", marginTop: 14 }}>
        How will you price it?
      </label>
      <textarea
        style={{ width: "100%", padding: 10, marginTop: 6, minHeight: 60 }}
        value={pricing}
        onChange={(e) => setPricing(e.target.value)}
      />

      <button
        style={{ marginTop: 18, padding: "10px 16px" }}
        onClick={async () => {
          const { error } = await supabase
            .from("startups")
            .update({
              icp_text: icp,
            })
            .eq("id", startupId);

          if (error) return alert(error.message);

          await supabase.from("startup_state").upsert({
            startup_id: startupId,
            problem_statement: problem,
            solution_summary: solution,
            pricing_hypothesis: pricing,
            last_updated_at: new Date().toISOString(),
          });

          router.push(`/app/${startupId}/dashboard`);
        }}
      >
        Save & Continue
      </button>
    </main>
  );
}
