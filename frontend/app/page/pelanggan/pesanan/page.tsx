"use client";

import type { PesananApi } from "@/app/lib/pesanan";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, CreditCard  } from "lucide-react";
import "./pesanan.css";
import Judul_Halaman from "@/app/components/ui/judul_halaman";
import TabPesanan from "./components/tab_pesanan_pelanggan";
import TabelPesananPelanggan from "./components/tabel_pesanan_pelanggan";
import ModalDetailPesananPelanggan from "./components/modal_detail_pesanan_pelanggan";
import { DetailPesananPelanggan } from "./components/detail_pesanan_pelanggan/detail_pesanan_types";
import { getPesananSaya } from "@/app/lib/pesanan";
import { getCurrentUser } from "@/app/lib/auth";

const statusAktif = ["Menunggu Pembayaran", "Menunggu Konfirmasi", "Terjadwal", "Diproses", "Siap Diambil"];
const statusRiwayat = ["Selesai", "Dibatalkan"];

const formatStatus = (status: string) => {
  const statusMap: Record<string, string> = {
    menunggu_pembayaran: "Menunggu Pembayaran",
    menunggu_konfirmasi: "Menunggu Konfirmasi",
    terjadwal: "Terjadwal",
    diproses: "Diproses",
    siap_diambil: "Siap Diambil",
    selesai: "Selesai",
    dibatalkan: "Dibatalkan",
  };

  return statusMap[status] || status;
};

export default function PesananSayaPage() {
    const router = useRouter();
    const [isCheckingAuth, setIsCheckingAuth] = useState(true);
    const [activeTab, setActiveTab] = useState<"aktif" | "riwayat">("aktif");
    const [openModalDetail, setOpenModalDetail] = useState(false);
    const [selectedPesanan, setSelectedPesanan] = useState<DetailPesananPelanggan | null>(null);
    const [dataPesanan, setDataPesanan] = useState<DetailPesananPelanggan[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        const cekAuthDanFetchPesanan = async () => {
            try {
                const user = await getCurrentUser();

                if (!user) {
                    router.push("/auth/login");
                    return;
                }

                if (user.role !== "pelanggan") {
                    router.push("/auth/login");
                    return;
                }

                setIsCheckingAuth(false);
                setLoading(true);

                const result = await getPesananSaya();

                const mappedData: DetailPesananPelanggan[] = result.map(
                    (item: PesananApi, index: number) => ({
                        no: index + 1,
                        id_pesanan: item.id_pesanan,
                        ringkasanPembayaran: item.ringkasan_pembayaran,
                        kode: item.kode_pesanan,
                        layanan: item.layanan?.nama_layanan || "-",
                        tanggal: item.tanggal_pesanan || "-",
                        jam: item.jam_pesanan || "-",
                        status: formatStatus(item.status),

                        bagianKuku:
                            item.detail_nail_art?.bagian_kuku ||
                            item.detail_remove?.bagian_kuku ||
                            "-",

                        layananTambahan:
                            item.detail_nail_art?.layanan_tambahan || "-",

                        catatan:
                            item.detail_nail_art?.catatan ||
                            item.detail_press_on?.catatan ||
                            item.detail_eyelash?.catatan ||
                            item.detail_remove?.catatan ||
                            item.detail_layanan_tambahan?.catatan ||
                            "-",

                        gambarReferensi:
                            item.detail_nail_art?.url_gambar_inspo ||
                            item.detail_press_on?.url_gambar_inspo ||
                            undefined,

                        fotoJariKanan:
                            item.detail_press_on?.url_foto_jari_kanan || undefined,

                        fotoJempolKanan:
                            item.detail_press_on?.url_foto_jempol_kanan || undefined,

                        fotoJariKiri:
                            item.detail_press_on?.url_foto_jari_kiri || undefined,

                        fotoJempolKiri:
                            item.detail_press_on?.url_foto_jempol_kiri || undefined,

                        shapeKuku:
                            item.detail_press_on?.shape_kuku || "-",

                        metodePengambilan:
                            item.detail_press_on?.metode_pengambilan === "antar"
                                ? "Diantar ke rumah"
                                : item.detail_press_on?.metode_pengambilan === "ambil"
                                ? "Ambil ke studio"
                                : "-",

                        alamatPengiriman:
                            item.detail_press_on?.alamat_pengiriman || "-",

                        jenisLash:
                            item.detail_eyelash?.jenis_lash || "-",

                        areaWaxing:
                            item.detail_layanan_tambahan?.area_waxing || "-",

                        kodePembayaran:
                            item.pembayaran?.kode_pembayaran || "-",

                        hargaFinal:
                            String(item.harga_final ?? ""),

                        buktiTransfer:
                            item.pembayaran?.url_bukti_pembayaran || undefined,

                        catatanAdmin: item.catatan_admin || "-",
                    })
                );

                setDataPesanan(mappedData);
            } catch (err) {
                setError(err instanceof Error && err.message ? err.message : "Gagal memuat data pesanan");
            } finally {
                setLoading(false);
            }
        };

        cekAuthDanFetchPesanan();
    }, [router]);

    const filteredData = dataPesanan.filter((item) => {
        if (activeTab === "aktif") {
            return statusAktif.includes(item.status ?? "");
        } else {
            return statusRiwayat.includes(item.status ?? "");
        }
    })
    .map((item, index) => ({
        ...item,
        no: index + 1,
    }));

    if (isCheckingAuth) {
        return (
            <section className="flex min-h-screen items-center justify-center">
                <p className="text-sm font-semibold text-[#7D344B]">
                    Memeriksa akses...
                </p>
            </section>
        );
    }

    return (
        <>
            <section className="pesanan-saya">
                {loading && (
                    <p className="mb-4 text-sm text-gray-500">
                        Memuat data pesanan...
                    </p>
                )}

                {error && (
                    <p className="mb-4 text-sm text-red-500">
                        {error}
                    </p>
                )}
                {/* Judul halaman */}
                <Judul_Halaman title="Pesanan Saya" />

                <TabPesanan activeTab={activeTab} onChangeTab={setActiveTab} />

                <TabelPesananPelanggan
                    data={filteredData}
                    renderActions={(item) => (
                    <div className="flex flex-col items-center gap-1 sm:flex-row sm:justify-center sm:gap-2">
                        {item.status === "Menunggu Pembayaran" && !item.ringkasanPembayaran?.is_paid && item.ringkasanPembayaran?.provider !== "manual" && (
                        <button
                            type="button"
                            onClick={() =>
                            window.location.href = `/page/pemesanan/pembayaran?id=${item.id_pesanan}`
                            }
                            className="flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-[2px] sm:rounded bg-gradient-to-r from-[#E45082] to-[#7D344B] px-1 py-0.5 text-[9px] text-white transition-all duration-200 ease-out hover:-translate-y-[2px] hover:opacity-95 cursor-pointer sm:gap-1 sm:px-2 sm:py-1 sm:text-sm shadow-soft-text"
                        >
                            <>
                                <CreditCard size={12} className="sm:hidden" />
                                <CreditCard size={15} className="hidden sm:block" />
                            </>
                            Bayar
                        </button>
                        )}

                        <button
                        type="button"
                        onClick={() => {
                            setSelectedPesanan(item);
                            setOpenModalDetail(true);
                        }}
                        className="flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-[2px] sm:rounded bg-gradient-to-r from-[#E45082] to-[#7D344B] px-1 py-0.5 text-[9px] text-white transition-all duration-200 ease-out hover:-translate-y-[2px] hover:opacity-95 cursor-pointer sm:gap-1 sm:px-2 sm:py-1 sm:text-sm shadow-soft-text"
                        >
                        <>
                            <Eye size={12} className="sm:hidden" />
                            <Eye size={15} className="hidden sm:block" />
                        </>
                        Detail
                        </button>
                    </div>
                    )}
                />
            </section>

            {/* Modal detail pesanan */}
            <ModalDetailPesananPelanggan
                isOpen={openModalDetail}
                onClose={() => setOpenModalDetail(false)}
                data={selectedPesanan}
            />
        </>
    );
}