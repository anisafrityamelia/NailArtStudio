"use client";

import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "next/link";
import { cekStatusDp, labelStatusDp, type StatusPembayaran } from "@/app/lib/pembayaran";
import "./notif-berhasil.css";


export default function NotifBerhasil() {
  const searchParams = useSearchParams();
  const rawId = searchParams.get("id") || "";
  const id = /^[1-9]\d*$/.test(rawId) && Number.isSafeInteger(Number(rawId)) ? Number(rawId) : null;
  return <KonfirmasiPembayaran key={rawId} idPesanan={id} />;
}

function KonfirmasiPembayaran({ idPesanan }: { idPesanan: number | null }) {
  const router = useRouter();
  const [payment, setPayment] = useState<StatusPembayaran | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!idPesanan) return;
    let cancelled = false;
    const check = async () => {
      try {
        const result = await cekStatusDp(idPesanan);
        if (!cancelled) setPayment(result);
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "Status pembayaran belum dapat diperiksa.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void check();
    return () => { cancelled = true; };
  }, [idPesanan]);

  return (
    <main className="relative min-h-screen overflow-y-auto px-4 sm:px-6">
      {/* Background */}
      <div
        className="fixed inset-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('/background (burgundy).png')" }}
      />

      {/* Overlay */}
      <div className="fixed inset-0 bg-black/40" />

      {/* Content */}
      <div className="relative z-10 flex min-h-screen items-center justify-center px-4 py-6 sm:px-6 md:px-8 lg:px-10">
        <section className="notif-berhasil-card w-full max-w-[320px] rounded-lg bg-[#ffecf2] px-5 py-6 shadow-[0_12px_35px_rgba(125,52,75,0.22)] sm:max-w-[380px] sm:px-6 sm:py-7 md:max-w-[390px] md:px-7 md:py-8 lg:max-w-[410px]">
          {/* Logo */}
          <div className="flex justify-center">
            <Image
              src="/logo full 1 alia oye (burgundy).png"
              alt="Alia Oye Studio"
              width={260}
              height={260}
              className="h-auto w-[150px] object-contain sm:w-[180px] md:w-[190px] lg:w-[200px]"
              priority
            />
          </div>

          {/* Text */}
          <div className="mt-5 text-center text-[#7d344b]" aria-live="polite">
            <h1 className="text-base font-semibold">
              {!idPesanan ? "Periksa pembayaran pesanan" : loading ? "Memeriksa pembayaran..." : payment?.is_paid ? "Pembayaran DP Berhasil" : "Pembayaran belum dikonfirmasi"}
            </h1>
            {payment?.is_paid ? <>
              <p className="mt-3">DP Rp50.000 sudah diterima dan dikonfirmasi otomatis.</p>
              <p className="mt-2 text-sm">Sisa pembayaran dilakukan di studio setelah admin menentukan harga final.</p>
            </> : <p className="mt-3 text-sm">{error || (payment ? labelStatusDp(payment) : "Lihat status terbaru melalui Pesanan Saya.")}</p>}
            {error && <p role="alert" className="mt-2 text-sm">Pembayaran belum dapat dipastikan. Silakan periksa kembali.</p>}
          </div>

          {/* Button */}
          <div className="mt-6 sm:mt-7">
            <button
              type="button"
              onClick={() => router.push("/page/pelanggan/pesanan")}
              className="notif-berhasil-button w-full cursor-pointer rounded-md bg-gradient-to-r from-[#E45082] to-[#7D344B] px-4 py-2 text-sm font-semibold text-white transition-all duration-200 ease-out hover:-translate-y-[2px] hover:opacity-95 shadow-soft-text"
            >
              Lihat Pesanan Saya
            </button>
            {idPesanan && !payment?.is_paid && !loading && <Link href={`/page/pemesanan/pembayaran?id=${idPesanan}`}
              className="mt-4 block text-center text-sm text-[#7d344b] underline">Kembali ke Pembayaran</Link>}
          </div>
        </section>
      </div>
    </main>
  );
}
