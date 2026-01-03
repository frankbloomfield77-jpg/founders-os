"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";

export default function AppHub() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [startups, setStartups] = useState<any[]>([]);

  useEffect(() => {
    (async () => {
      const { data: userRes } = await supabase.auth.getUser();
      if (!userRes.user) return router.push("/login");

      const { data, error } = await supabase
        .from("startups")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) alert(error.message);
      setStartups(data || []);
      setLoading(false);
    })();
  }, [router]);

  if (loading) return <main style={{ padding: 40 }}>Loading…</main>;

  return (
    <main style={{ padding: 40, maxWidth: 900, margin: "0 auto" }}>
      <h1 style={{ fontSize: 28, fontWeight: 800 }}>Your Startups</h1>

      <div style={{ marginTop: 14 }}>
        <button
          style={{ padding: "10px 16px" }}
          onClick={() => router.push("/app/new")}
        >
          + Create Startup
        </button>{" "}
        <button
          style={{ padding: "10px 16px" }}
          onClick={() => supabase.auth.signOut().then(() => router.push("/"))}
        >
          Sign out
        </button>
      </div>

      <div style={{ marginTop: 20 }}>
        {startups.map((s) => (
          <div
            key={s.id}
            style={{
              border: "1px solid #333",
              borderRadius: 12,
              padding: 14,
              marginBottom: 12,
            }}
          >
            <div style={{ fontSize: 18, fontWeight: 700 }}>{s.name}</div>
            <div style={{ opacity: 0.8, marginTop: 4 }}>
              Stage: {s.stage} • Model: {s.business_model}
            </div>

            <div style={{ marginTop: 10 }}>
              <button
                style={{ padding: "8px 12px", marginRight: 8 }}
                onClick={() => router.push(`/app/${s.id}/onboarding`)}
              >
                Onboarding
              </button>
              <button
                style={{ padding: "8px 12px" }}
                onClick={() => router.push(`/app/${s.id}/dashboard`)}
              >
                Dashboard
              </button>
            </div>
          </div>
        ))}

        {!startups.length && (
          <p style={{ marginTop: 14, opacity: 0.85 }}>
            No startups yet — click “Create Startup”.
          </p>
        )}
      </div>
    </main>
  );
}
