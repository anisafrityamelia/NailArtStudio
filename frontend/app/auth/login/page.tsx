"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import "./login.css";
import API_BASE_URL from "@/app/lib/api";
import { saveToken, saveUser } from "@/app/lib/auth";

export default function LoginPage() {
  const router = useRouter();

  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API_BASE_URL}/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          email,
          password,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.message || "Email atau kata sandi salah");
        return;
      }

      saveToken(data.token);
      saveUser(data.user);

      if (data.user.role === "admin") {
        router.push("/page/admin/dasbor_admin");
      } else if (data.user.role === "pelanggan") {
        router.push("/page/pelanggan/dasbor_pelanggan");
      } else {
        setError("Role pengguna tidak dikenali");
      }
    } catch {
      setError("Tidak dapat terhubung ke server");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="login-page auth-ambient">
      <div className="auth-sparkles" aria-hidden="true"><span /><span /><span /><span /><span /><span /><span /><span /></div>
      <section className="login-card">
        <div className="login-content">
          <div className="login-brand">
            <Image src="/logo full 2 nailart .png" alt="AO Logo" width={300} height={200} className="auth-logo-motion login-logo" />
          </div>
          <form onSubmit={handleLogin} className="login-form">
            <div className="login-field">
              <input type="email" placeholder="Email" aria-label="Email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div className="login-field login-password-field">
              <input type={showPassword ? "text" : "password"} placeholder="Kata Sandi" aria-label="Kata Sandi" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"} className="login-password-toggle">{showPassword ? <Eye size={18} /> : <EyeOff size={18} />}</button>
            </div>
            {error && <p className="login-error" role="alert">{error}</p>}
            <button type="submit" disabled={loading} className="login-submit">{loading ? "Memproses..." : "Masuk"}</button>
          </form>
          <div className="login-divider" />
          <p className="login-register">Belum punya akun? <Link href="/auth/registrasi">Daftar disini!</Link></p>
        </div>
      </section>
    </main>
  );
}
