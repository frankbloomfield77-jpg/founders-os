"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";

export default function HomePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<any>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setSession(session);
      }
    );

    return () => {
      listener.subscription.unsubscribe();
    };
  }, []);

  if (loading) {
    return <main style={{ padding: 40 }}>Loading…</main>;
  }

  return (
    <main style={{ padding: 40, maxWidth: 900, margin: "0 auto" }}>
      <h1 style={{ fontSize: 42, fontWeight: 800 }}>
        Founders OS
      </h1>

      <p style={{ marginTop: 12, fontSize: 18 }}>
        Diagnose what’s missing. Get the next best action. Build in the right order.
      </p>

      {!session ? (
        <div style={{ marginTop: 24 }}>
          <button
            style={{ padding: "10px 16px", marginRight: 10 }}
            onClick={() => router.push("/signup")}
          >
            Sign up
          </button>

          <button
            style={{ padding: "10px 16px" }}
            onClick={() => router.push("/login")}
          >
            Log in
          </button>
        </div>
      ) : (
        <div style={{ marginTop: 24 }}>
          <button
            style={{ padding: "10px 16px", marginRight: 10 }}
            onClick={() => router.push("/app")}
          >
            Go to App
          </button>

          <button
            style={{ padding: "10px 16px" }}
            onClick={() => supabase.auth.signOut()}
          >
            Sign out
          </button>
        </div>
      )}
    </main>
  );
}
