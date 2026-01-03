"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";

export default function SignupPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  return (
    <main style={{ padding: 40, maxWidth: 520, margin: "0 auto" }}>
      <h1 style={{ fontSize: 28, fontWeight: 800 }}>Sign up</h1>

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
        placeholder="Minimum 6 characters"
      />

      <button
        style={{ marginTop: 16, padding: "10px 16px" }}
        disabled={loading}
        onClick={async () => {
          setLoading(true);
          const { error } = await supabase.auth.signUp({ email, password });
          setLoading(false);

          if (error) return alert(error.message);

          alert("Account created. Now log in.");
          router.push("/login");
        }}
      >
        {loading ? "Creating..." : "Create account"}
      </button>

      <p style={{ marginTop: 14 }}>
        Already have an account?{" "}
        <a href="/login" style={{ textDecoration: "underline" }}>
          Log in
        </a>
      </p>
    </main>
  );
}
