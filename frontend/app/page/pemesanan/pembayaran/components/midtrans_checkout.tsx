"use client";

import Script from "next/script";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { buatCheckoutDp, cekStatusDp, labelStatusDp, PembayaranApiError, ulangPembayaranDp, type StatusPembayaran } from "@/app/lib/pembayaran";

type Snap = {
  pay: (token: string, options: {
    language: "id";
    onSuccess: () => void; onPending: () => void; onError: () => void; onClose: () => void;
  }) => void;
  hide?: () => void;
};

declare global { interface Window { snap?: Snap } }

const clientKey = process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY || "";
const isProduction = process.env.NEXT_PUBLIC_MIDTRANS_IS_PRODUCTION === "true";
const scriptUrl = isProduction
  ? "https://app.midtrans.com/snap/snap.js"
  : "https://app.sandbox.midtrans.com/snap/snap.js";

type Props = { idPesanan: number; statusPesanan: string; pembayaranManual: boolean };

export default function MidtransCheckout({ idPesanan, statusPesanan, pembayaranManual }: Props) {
  const router = useRouter();
  const [payment, setPayment] = useState<StatusPembayaran | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [popupOpen, setPopupOpen] = useState(false);
  const [scriptReady, setScriptReady] = useState(false);
  const [scriptError, setScriptError] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const mounted = useRef(false);
  const running = useRef(false);

  const applyStatus = useCallback((result: StatusPembayaran) => {
    if (!mounted.current) return;
    if (result.is_production !== isProduction) {
      throw new Error("Konfigurasi layanan pembayaran berbeda. Hubungi admin studio.");
    }
    setPayment(result);
    if (result.is_paid) {
      window.snap?.hide?.();
      router.replace(`/page/pemesanan/notif_berhasil?id=${idPesanan}`);
    }
  }, [idPesanan, router]);

  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    const initialize = async () => {
      if (pembayaranManual) {
        if (!cancelled) setLoading(false);
        return;
      }
      try {
        const result = await cekStatusDp(idPesanan);
        if (!cancelled) applyStatus(result);
      } catch (cause) {
        if (!cancelled && !(cause instanceof PembayaranApiError && cause.status === 404)) {
          setError(cause instanceof Error ? cause.message : "Status pembayaran belum dapat diperiksa.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void initialize();
    return () => {
      cancelled = true;
      mounted.current = false;
      window.snap?.hide?.();
    };
  }, [idPesanan, pembayaranManual, applyStatus]);

  const refresh = useCallback(async (quiet = false) => {
    if (running.current) return;
    running.current = true;
    if (!quiet) { setBusy(true); setError(""); }
    try {
      const result = await cekStatusDp(idPesanan);
      if (mounted.current) {
        applyStatus(result);
        setError("");
        if (!quiet && !result.is_paid) setNotice("Status terbaru sudah diperiksa. Pembayaran belum dinyatakan berhasil.");
      }
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : "Status pembayaran belum dapat diperiksa.");
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }, [idPesanan, applyStatus]);

  useEffect(() => {
    if (!payment || payment.is_paid || payment.can_retry) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh(true);
    }, 10000);
    return () => window.clearInterval(timer);
  }, [payment, refresh]);

  const openCheckout = async () => {
    if (running.current || popupOpen) return;
    if (!window.snap || !scriptReady) {
      setError("Halaman pembayaran belum siap. Tunggu sebentar lalu coba lagi.");
      return;
    }
    running.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = payment?.can_retry
        ? await ulangPembayaranDp(idPesanan)
        : await buatCheckoutDp(idPesanan);
      if (!mounted.current) return;
      applyStatus(result);
      if (result.is_paid) return;
      if (!result.snap_token) {
        setNotice("Checkout belum dapat dibuka. Periksa status pembayaran untuk melanjutkan.");
        return;
      }
      setPopupOpen(true);
      const finish = (message: string) => {
        if (!mounted.current) return;
        setPopupOpen(false);
        setNotice(message);
        // Callback memicu pemeriksaan backend tanpa menetapkan DP lunas dari browser.
        void refresh(true);
      };
      window.snap.pay(result.snap_token, {
        language: "id",
        onSuccess: () => finish("Pembayaran sedang dikonfirmasi. Mohon tunggu."),
        onPending: () => finish("Pembayaran menunggu penyelesaian. Kamu dapat melanjutkannya dari halaman ini."),
        onError: () => finish("Pembayaran belum berhasil. Status terbaru akan diperiksa."),
        onClose: () => finish("Popup ditutup. Pesanan tetap tersimpan dan pembayaran dapat dilanjutkan."),
      });
    } catch (cause) {
      if (mounted.current) {
        setPopupOpen(false);
        setError(cause instanceof Error ? cause.message : "Pembayaran belum dapat diproses.");
      }
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const canPay = statusPesanan === "menunggu_pembayaran" && !payment?.is_paid;
  const noCheckout = Boolean(payment && !payment.snap_token && !payment.can_retry);
  const paymentLabel = payment ? labelStatusDp(payment) : "DP belum dibayar";
  const deadline = payment?.expires_at || payment?.snap_expires_at;

  if (pembayaranManual) return (
    <section className="pembayaran-panel p-4">
      <h2 className="font-semibold">Pembayaran sudah tercatat</h2>
      <p className="mt-2">Pesanan ini memiliki pembayaran manual. Lihat perkembangannya di Pesanan Saya.</p>
      <Link href="/page/pelanggan/pesanan" className="pembayaran-link">Lihat Pesanan Saya</Link>
    </section>
  );

  return (
    <section className="pembayaran-panel pembayaran-midtrans p-4" aria-labelledby="judul-dp">
      {clientKey && <Script id="midtrans-snap" src={scriptUrl} data-client-key={clientKey}
        strategy="afterInteractive" onReady={() => { setScriptReady(Boolean(window.snap)); setScriptError(false); }}
        onError={() => { setScriptError(true); setScriptReady(false); }} />}
      <h2 id="judul-dp" className="text-sm font-semibold sm:text-base">Pembayaran DP</h2>
      <p className="pembayaran-dp-amount">Rp50.000</p>
      <p className="leading-relaxed">DP menjadi komitmen pemesanan untuk semua layanan. Sisa pembayaran dilakukan di studio setelah harga final ditentukan admin.</p>
      {!payment && <p className="pembayaran-notice">Selesaikan pembayaran dalam 10 menit sejak checkout dibuat.</p>}
      <p className="pembayaran-status" role="status" aria-live="polite">{loading ? "Memeriksa pembayaran..." : paymentLabel}</p>
      {payment && <p className="break-all text-xs">ID pembayaran · {payment.midtrans_order_id}</p>}
      {payment?.payment_type && <p>Metode pembayaran · {payment.payment_type.replaceAll("_", " ")}</p>}
      {deadline && <p>Batas pembayaran · {new Date(deadline).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB</p>}
      {notice && <p className="pembayaran-notice" role="status">{notice}</p>}
      {error && <p className="pembayaran-error" role="alert">{error}</p>}
      {(!clientKey || scriptError) && <p className="pembayaran-error" role="alert">Layanan pembayaran belum dapat dimuat. Muat ulang halaman atau coba lagi nanti.</p>}
      {!canPay && !loading && !payment?.is_paid && <p className="pembayaran-notice">Pesanan pada status ini tidak dapat dibayar. Silakan periksa Pesanan Saya.</p>}
      {canPay && <button type="button" onClick={() => void openCheckout()}
        disabled={loading || busy || popupOpen || !scriptReady || noCheckout}
        className="pembayaran-submit w-full text-white disabled:cursor-not-allowed disabled:opacity-60">
        {busy ? "Memproses..." : popupOpen ? "Pembayaran sedang dibuka" : payment?.can_retry ? "Coba Bayar Lagi" : payment ? "Lanjutkan Pembayaran" : "Bayar Sekarang"}
      </button>}
      {payment && !payment.is_paid && <button type="button" onClick={() => void refresh()} disabled={busy || popupOpen}
        className="pembayaran-check w-full disabled:opacity-60">Cek Status Pembayaran</button>}
      <Link href="/page/pelanggan/pesanan" className="pembayaran-link">Lihat Pesanan Saya</Link>
      <p className="mt-3 text-center text-xs">Pembayaran diproses melalui Midtrans.</p>
    </section>
  );
}
