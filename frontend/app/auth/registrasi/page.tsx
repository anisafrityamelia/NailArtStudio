"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import API_BASE_URL from "@/app/lib/api";
import "./registrasi.css";

export default function RegistrasiPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [nama, setNama] = useState("");
  const [noHp, setNoHp] = useState("");
  const [kataSandi, setKataSandi] = useState("");
  const [konfirmasiKataSandi, setKonfirmasiKataSandi] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");

    if (kataSandi !== konfirmasiKataSandi) {
      setError("Kata sandi dan konfirmasi sandi tidak sama!");
      return;
    }

    try {
      setLoading(true);

      const response = await fetch(`${API_BASE_URL}/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          nama_pengguna: nama,
          email: email,
          no_hp: noHp,
          password: kataSandi,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        if (result.errors) {
          const firstError = Object.values(result.errors)[0] as string[];
          setError(firstError[0]);
        } else {
          setError(result.message || "Registrasi gagal.");
        }
        return;
      }

      localStorage.setItem("token", result.token);
      localStorage.setItem("user", JSON.stringify(result.user));

      router.push("/auth/login");
    } catch {
      setError("Tidak bisa terhubung ke server. Pastikan backend Laravel sudah berjalan.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="register-page auth-ambient min-h-screen overflow-hidden bg-[radial-gradient(ellipse_at_top_left,_#fffaf8_0%,_transparent_55%),radial-gradient(ellipse_at_bottom_right,_#e7b8c5_0%,_transparent_55%),linear-gradient(135deg,_#f9ecee_0%,_#f3dce2_50%,_#f8eeeb_100%)] px-4 py-8 sm:px-6 lg:px-8">
      <div className="auth-sparkles" aria-hidden="true"><span /><span /><span /><span /><span /><span /><span /><span /></div>
      <div className="relative z-10 mx-auto flex min-h-[calc(100vh-4rem)] max-w-5xl items-center justify-center">
        <section className="register-card grid w-full max-w-[760px] overflow-hidden rounded-[24px] border border-white/70 bg-white/70 shadow-[0_20px_60px_rgba(106,48,68,0.16)] backdrop-blur-[10px] md:grid-cols-[1fr_1fr]">
          {/* Card kiri */}
          <div className="register-form-panel bg-[linear-gradient(145deg,#fff9f8,#f8e8eb)] px-6 py-8 sm:px-8 md:px-8 md:py-10">
            <div className="mx-auto w-full max-w-[320px]">
              <h1 className="mb-6 text-center text-[22px] font-semibold text-[#7D344B] sm:text-[26px]">
                Membuat Akun
              </h1>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="flex flex-col gap-1">
                  <label className="text-sm font-semibold text-[#7D344B]">
                    Email
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Masukkan Email Anda"
                    className="h-11 w-full rounded-lg border border-[#dfc3cb] bg-white/80 px-3 text-base text-[#7D344B] outline-none transition placeholder:text-[#a98590] focus:border-[#a94d68] focus:ring-2 focus:ring-[#eac8d2]"
                    required
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-sm font-semibold text-[#7D344B]">
                    Nama
                  </label>
                  <input
                    type="text"
                    value={nama}
                    onChange={(e) => setNama(e.target.value)}
                    placeholder="Masukkan Nama Anda"
                    className="h-11 w-full rounded-lg border border-[#dfc3cb] bg-white/80 px-3 text-base text-[#7D344B] outline-none transition placeholder:text-[#a98590] focus:border-[#a94d68] focus:ring-2 focus:ring-[#eac8d2]"
                    required
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-sm font-semibold text-[#7D344B]">
                    No HP
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={noHp}
                    onChange={(e) => {
                      const value = e.target.value.replace(/\D/g, "");
                      setNoHp(value);
                    }}
                    placeholder="Masukkan No WA (Aktif)"
                    className="h-11 w-full rounded-lg border border-[#dfc3cb] bg-white/80 px-3 text-base text-[#7D344B] outline-none transition placeholder:text-[#a98590] focus:border-[#a94d68] focus:ring-2 focus:ring-[#eac8d2]"
                    required
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-sm font-semibold text-[#7D344B]">
                    Kata Sandi
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={kataSandi}
                      onChange={(e) => setKataSandi(e.target.value)}
                      placeholder="Minimal 6 Karakter"
                      minLength={6}
                      className="h-11 w-full rounded-lg border border-[#dfc3cb] bg-white/80 px-3 text-base text-[#7D344B] outline-none transition placeholder:text-[#a98590] focus:border-[#a94d68] focus:ring-2 focus:ring-[#eac8d2]"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword
                          ? "Sembunyikan kata sandi"
                          : "Tampilkan kata sandi"
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9a6377] transition hover:text-[#7D344B] cursor-pointer"
                    >
                      {showPassword ? <Eye size={16} /> : <EyeOff size={16} />}
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-sm font-semibold text-[#7D344B]">
                    Konfirmasi Kata Sandi
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      value={konfirmasiKataSandi}
                      onChange={(e) => setKonfirmasiKataSandi(e.target.value)}
                      placeholder="Konfirmasi Kata Sandi Anda"
                      className="h-11 w-full rounded-lg border border-[#dfc3cb] bg-white/80 px-3 text-base text-[#7D344B] outline-none transition placeholder:text-[#a98590] focus:border-[#a94d68] focus:ring-2 focus:ring-[#eac8d2]"
                      required
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setShowConfirmPassword((prev) => !prev)
                      }
                      aria-label={
                        showConfirmPassword
                          ? "Sembunyikan konfirmasi kata sandi"
                          : "Tampilkan konfirmasi kata sandi"
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9a6377] transition hover:text-[#7D344B] cursor-pointer"
                    >
                      {showConfirmPassword ? <Eye size={16} /> : <EyeOff size={16} />}
                    </button>
                  </div>
                </div>

                {error && (
                  <p className="rounded-md bg-red-100 px-3 py-2 text-sm font-medium text-red-700">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="register-submit mt-4 flex h-11 w-full items-center justify-center rounded-lg bg-gradient-to-r from-[#a94d68] to-[#713047] text-sm font-semibold text-white shadow-md transition duration-200 hover:brightness-110 hover:shadow-[0_12px_24px_rgba(125,52,75,0.28)] focus:outline-none focus:shadow-[0_0_0_4px_rgba(255,255,255,0.2)] text-shadow-soft cursor-pointer"
                >
                  {loading ? "Memproses..." : "Buat Akun"}
                </button>
              </form>

              <p className="mt-5 mb-2 text-center text-sm font-semibold text-[#7D344B] sm:text-[15px]">
                Sudah punya akun?{" "}
                <Link
                  href="/auth/login"
                  className="font-semibold text-[#a04460] underline decoration-[#c98b9d] underline-offset-4 transition-all duration-200 ease-out inline-block"
                >
                  Ayo Masuk!
                </Link>
              </p>
            </div>
          </div>

          {/* Card kanan */}
          <div className="register-logo-panel order-first flex items-center justify-center bg-[#fffaf9] md:order-none px-6 py-6 md:min-h-full md:px-10 md:py-10">
            <div className="relative flex w-full max-w-[110px] items-center justify-center md:max-w-[190px] lg:max-w-[240px]">
              <Image
                src="/logo2.png"
                alt="Logo Registrasi"
                width={220}
                height={220}
                className="auth-logo-motion h-auto w-full object-contain drop-shadow-[0_10px_20px_rgba(125,52,75,0.18)]"
                priority
              />
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
