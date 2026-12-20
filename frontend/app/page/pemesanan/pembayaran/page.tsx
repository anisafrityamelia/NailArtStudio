"use client";

import type { PesananApi } from "@/app/lib/pesanan";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import "./pembayaran.css";
import {
  InputReadonly,
  TextareaReadonly,
  UploadPreviewReadonly,
} from "./components/detail_pesanan_fields";
import { getDetailPesanan } from "@/app/lib/pesanan";
import MidtransCheckout from "./components/midtrans_checkout";

export default function PembayaranUniversal() {
  const searchParams = useSearchParams();
  const idPesanan = searchParams.get("id");

  if (!idPesanan || !/^[1-9]\d*$/.test(idPesanan) || !Number.isSafeInteger(Number(idPesanan))) {
    return <main className="p-8 text-center text-[#7d344b]">
      <h1 className="font-semibold">Pesanan tidak ditemukan</h1>
      <p>Pilih pesanan yang ingin dibayar melalui Pesanan Saya.</p>
      <a href="/page/pelanggan/pesanan" className="underline">Lihat Pesanan Saya</a>
    </main>;
  }

  return <PembayaranPesanan key={idPesanan} idPesanan={idPesanan} />;
}

function PembayaranPesanan({ idPesanan }: { idPesanan: string }) {
  const router = useRouter();

  const [pesanan, setPesanan] = useState<PesananApi | null>(null);
  const [loadingPesanan, setLoadingPesanan] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const fetchPesanan = async () => {
      try {
        const data = await getDetailPesanan(idPesanan);
        if (!cancelled) setPesanan(data);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Permintaan gagal.");
      } finally {
        if (!cancelled) setLoadingPesanan(false);
      }
    };

    fetchPesanan();
    return () => { cancelled = true; };
  }, [idPesanan]);

  const renderDetailLayanan = () => {
    if (pesanan?.detail_nail_art) {
      return (
        <>
          <InputReadonly label="Tanggal" value={pesanan?.tanggal_pesanan || "-"} />
          <InputReadonly label="Jam" value={pesanan?.jam_pesanan || "-"} />

          <UploadPreviewReadonly
            label="Gambar Referensi"
            src={pesanan?.detail_nail_art?.url_gambar_inspo}
            alt="Gambar Referensi"
          />

          <InputReadonly
            label="Bagian Kuku"
            value={pesanan?.detail_nail_art?.bagian_kuku || "-"}
          />

          <InputReadonly
            label="Layanan Tambahan"
            value={pesanan?.detail_nail_art?.layanan_tambahan || "-"}
          />

          <TextareaReadonly
            label="Catatan"
            value={pesanan?.detail_nail_art?.catatan || "-"}
          />
        </>
      );
    }

    if (pesanan?.detail_press_on) {
      const metodePengambilan =
        pesanan?.detail_press_on?.metode_pengambilan === "antar"
          ? "Diantar ke rumah (ongkir menyesuaikan jarak)"
          : "Ambil ke studio";

      return (
        <>
          <UploadPreviewReadonly
            label="Gambar Referensi"
            src={pesanan?.detail_press_on?.url_gambar_inspo}
            alt="Gambar Referensi"
          />

          <UploadPreviewReadonly
            label="Foto Jari Kanan"
            src={pesanan?.detail_press_on?.url_foto_jari_kanan}
            alt="Foto Jari Kanan"
          />

          <UploadPreviewReadonly
            label="Foto Jempol Kanan"
            src={pesanan?.detail_press_on?.url_foto_jempol_kanan}
            alt="Foto Jempol Kanan"
          />

          <UploadPreviewReadonly
            label="Foto Jari Kiri"
            src={pesanan?.detail_press_on?.url_foto_jari_kiri}
            alt="Foto Jari Kiri"
          />

          <UploadPreviewReadonly
            label="Foto Jempol Kiri"
            src={pesanan?.detail_press_on?.url_foto_jempol_kiri}
            alt="Foto Jempol Kiri"
          />

          <InputReadonly
            label="Shape Kuku"
            value={pesanan?.detail_press_on?.shape_kuku || "-"}
          />

          <InputReadonly
            label="Metode Pengambilan"
            value={metodePengambilan}
          />

          {pesanan?.detail_press_on?.metode_pengambilan === "antar" && (
            <TextareaReadonly
              label="Alamat Pengiriman"
              value={pesanan?.detail_press_on?.alamat_pengiriman || "-"}
            />
          )}

          <TextareaReadonly
            label="Catatan"
            value={pesanan?.detail_press_on?.catatan || "-"}
          />
        </>
      );
    }

    if (pesanan?.detail_eyelash) {
      return (
        <>
          <InputReadonly
            label="Tanggal"
            value={pesanan?.tanggal_pesanan || "-"}
          />

          <InputReadonly
            label="Jam"
            value={pesanan?.jam_pesanan || "-"}
          />

          <InputReadonly
            label="Jenis Lash"
            value={pesanan?.detail_eyelash?.jenis_lash || "-"}
          />

          <TextareaReadonly
            label="Catatan"
            value={pesanan?.detail_eyelash?.catatan || "-"}
          />
        </>
      );
    }

    if (pesanan?.detail_remove) {
      return (
        <>
          <InputReadonly
            label="Tanggal"
            value={pesanan?.tanggal_pesanan || "-"}
          />

          <InputReadonly
            label="Jam"
            value={pesanan?.jam_pesanan || "-"}
          />

          <InputReadonly
            label="Bagian Kuku"
            value={pesanan?.detail_remove?.bagian_kuku || "-"}
          />

          <TextareaReadonly
            label="Catatan"
            value={pesanan?.detail_remove?.catatan || "-"}
          />
        </>
      );
    }

    if (pesanan?.detail_layanan_tambahan) {
      return (
        <>
          <InputReadonly
            label="Tanggal"
            value={pesanan?.tanggal_pesanan || "-"}
          />

          <InputReadonly
            label="Jam"
            value={pesanan?.jam_pesanan || "-"}
          />

          {pesanan?.layanan?.kategori_layanan === "waxing" && (
            <InputReadonly
              label="Area Waxing"
              value={pesanan?.detail_layanan_tambahan?.area_waxing || "-"}
            />
          )}

          <TextareaReadonly
            label="Catatan"
            value={pesanan?.detail_layanan_tambahan?.catatan || "-"}
          />
        </>
      );
    }

    return (
      <p className="text-center text-sm text-red-600">
        Detail layanan tidak ditemukan.
      </p>
    );
  };

  return (
    <main className="pembayaran-page relative min-h-screen overflow-y-auto px-4 sm:px-6">
      <div
        className="fixed inset-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('/background (burgundy).png')" }}
      />
      <div className="fixed inset-0 bg-black/40" />

      <div className="relative z-10 flex min-h-screen items-center justify-center">
        <section className="pembayaran-card max-h-[90vh] w-full max-w-md overflow-y-auto rounded-lg bg-[#ffecf2] shadow-[0_12px_35px_rgba(125,52,75,0.20)] shadow-soft-text">
          <div className="pembayaran-header sticky top-0 z-10 flex items-center border-b border-[#dd98ad] bg-[#ffecf2] px-5 py-3 shadow-soft-text">
            <button
              type="button"
              aria-label="Kembali"
              onClick={() => router.back()}
              className="cursor-pointer rounded-full p-1 text-[#7D344B] hover:bg-[#f8dfe8]"
            >
              <ArrowLeft size={20} />
            </button>

            <h1 className="flex-1 text-center text-sm font-semibold text-[#7d344b] sm:text-base">
              Pembayaran
            </h1>

            <div className="w-[18px]" />
          </div>

          <div className="space-y-4 px-5 py-4 text-xs text-[#7D344B] sm:text-sm">
            {loadingPesanan ? (
              <p className="text-center text-sm font-medium">
                Memuat detail pesanan...
              </p>
            ) : pesanan ? (
              <>
                <div className="pembayaran-panel rounded-lg border border-[#dd98ad] bg-[#ffecf2] p-4 shadow-soft-text">
                  <h2 className="mb-4 text-sm font-semibold sm:text-base">
                    Detail Pesanan
                  </h2>

                  <div className="space-y-3">
                    <InputReadonly
                      label="Kode Pesanan"
                      value={pesanan?.kode_pesanan || "-"}
                    />

                    <InputReadonly
                      label="Nama Pelanggan"
                      value={pesanan?.user?.nama_pengguna || "-"}
                    />

                    <InputReadonly
                      label="Layanan"
                      value={pesanan?.layanan?.nama_layanan || "-"}
                    />

                    {renderDetailLayanan()}
                  </div>
                </div>

                <MidtransCheckout idPesanan={Number(idPesanan)} statusPesanan={pesanan.status}
                  pembayaranManual={Boolean(pesanan.pembayaran && pesanan.pembayaran.payment_provider !== "midtrans")} />
              </>
            ) : null}

            {error && (
              <p role="alert" className="text-center text-sm text-red-600">
                {error}
              </p>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
