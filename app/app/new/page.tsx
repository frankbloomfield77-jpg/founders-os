"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";

export default function NewStartup() {
  const router = useRouter();

  const [name, setName] = useState("My Startup");
  const [industry, setIndustry] = useState("SaaS");
  const [businessModel, setBusinessModel] = useState("saas");
  const [stage, setStage] = useState("idea");
  const [loading, setLoading] = useState(false);

  return (
    <main style={{ padding: 40, maxWidth: 520, margin: "0 auto" }}>
      <h1 style={{ fontSize: 28, fontWeight: 800 }}>Create Startup</h1>

      <label style={{ display: "block", marginTop: 16 }}>Name</label>
      <input
        style={{ width: "100%", padding: 10, marginTop: 6 }}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />

      <label style={{ display: "block", marginTop: 12 }}>Industry</label>
      <input
        style={{ width: "100%", padding: 10, marginTop: 6 }}
        value={industry}
        onChange={(e) => setIndustry(e.target.value)}
      />

      <label style={{ display: "block", marginTop: 12 }}>
        Business model (saas/marketplace/service)
      </label>
      <input
        style={{ width: "100%", padding: 10, marginTop: 6 }}
        value={businessModel}
        onChange={(e) => setBusinessModel(e.target.value)}
      />

      <label style={{ display: "block", marginTop: 12 }}>
        Stage (idea/validate/build/launched/revenue)
      </label>
      <input
        style={{ width: "100%", padding: 10, marginTop: 6 }}
        value={stage}
        onChange={(e) => setStage(e.target.value)}
      />

      <button
        style={{ marginTop: 16, padding: "10px 16px" }}
        disabled={loading}
        onClick={async () => {
          setLoading(true);
          const { data: userRes } = await supabase.auth.getUser();
          if (!userRes.user) {
            setLoading(false);
            return router.push("/login");
          }

          const { data, error } = await supabase
            .from("startups")
            .insert({
              owner_user_id: userRes.user.id,
              name,
              industry,
              business_model: businessModel,
              stage,
            })
            .select("*")
            .single();

          setLoading(false);
          if (error) return alert(error.message);

          router.push(`/app/${data.id}/onboarding`);
        }}
      >
        {loading ? "Creating…" : "Create"}
      </button>

      <p style={{ marginTop: 14 }}>
        <a href="/app" style={{ textDecoration: "underline" }}>
          ← Back
        </a>
      </p>
    </main>
  );
}
