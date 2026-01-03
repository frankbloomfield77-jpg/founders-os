"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  return (
    <main style={{ padding: 40, maxWidth: 520, margin: "0 auto" }}>
      <h1 style={{ fontSize: 28, fontWeight: 800 }}>Log in</h1>

      <label style={{ display: "block", marginTop: 16 }}>Email</label>
      <input
        style={{ width: "100%", padding: 10, marginTop: 6 }}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="you@email.com"
      />

      <label style={{ display: "block", marginTop: 12 }}>Password</label>
      <input
        style={{ width: "100%", padding: 10, marginTop: 6 }}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        type="password"
        placeholder="Your password"
      />

      <button
        style={{ marginTop: 16, padding: "10px 16px" }}
        disabled={loading}
        onClick={async () => {
          setLoading(true);
          const { error } = await supabase.auth.signInWithPassword({
            email,
            password,
          });
          setLoading(false);

          if (error) return alert(error.message);

          router.push("/app");
        }}
      >
        {loading ? "Logging in..." : "Log in"}
      </button>

      <p style={{ marginTop: 14 }}>
        No account yet?{" "}
        <a href="/signup" style={{ textDecoration: "underline" }}>
          Sign up
        </a>
      </p>
    </main>
  );
}
