import API_BASE_URL from "./api";
import { getToken } from "./auth";

export type StatusPembayaran = {
  id_pesanan: number;
  id_pembayaran: number;
  midtrans_order_id: string;
  nominal_dp: number;
  currency: string;
  is_production: boolean;
  transaction_status: string | null;
  payment_type: string | null;
  is_paid: boolean;
  status_pesanan: string;
  paid_at: string | null;
  expires_at: string | null;
  snap_expires_at: string | null;
  can_retry: boolean;
  snap_token: string | null;
  redirect_url: string | null;
};

export class PembayaranApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
    this.name = "PembayaranApiError";
  }
}

async function requestPembayaran(path: string, method: "GET" | "POST", body?: object): Promise<StatusPembayaran> {
  const token = getToken();
  if (!token) throw new PembayaranApiError("Silakan login untuk melanjutkan pembayaran.", 401);
  const response = await fetch(`${API_BASE_URL}/pelanggan/pembayaran${path}`, {
    method,
    cache: "no-store",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }).catch(() => {
    throw new PembayaranApiError("Tidak dapat terhubung ke layanan pembayaran. Periksa koneksi lalu coba lagi.", 0);
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const message = response.status === 401
      ? "Sesi login berakhir. Silakan login kembali."
      : result?.message || "Pembayaran belum dapat diproses. Coba lagi nanti.";
    throw new PembayaranApiError(message, response.status);
  }
  if (!result?.data || typeof result.data.is_paid !== "boolean") {
    throw new Error("Respons pembayaran tidak dapat dibaca. Silakan periksa status lagi.");
  }
  return result.data as StatusPembayaran;
}

export const buatCheckoutDp = (idPesanan: number) => requestPembayaran("/snap", "POST", { id_pesanan: idPesanan });
export const cekStatusDp = (idPesanan: number) => requestPembayaran(`/${idPesanan}/status`, "GET");
export const ulangPembayaranDp = (idPesanan: number) => requestPembayaran(`/${idPesanan}/retry`, "POST");

export function labelStatusDp(status: StatusPembayaran): string {
  if (status.is_paid) return "DP berhasil dibayar";
  const labels: Record<string, string> = {
    pending: "Menunggu pembayaran", expire: "Pembayaran kedaluwarsa",
    cancel: "Pembayaran dibatalkan", deny: "Pembayaran ditolak",
    failure: "Pembayaran belum berhasil", capture: "Pembayaran sedang diperiksa",
    settlement: "Pembayaran perlu diperiksa", authorize: "Pembayaran sedang diperiksa",
    refund: "Pembayaran dikembalikan", partial_refund: "Pembayaran dikembalikan sebagian",
    chargeback: "Pembayaran dibatalkan oleh bank", partial_chargeback: "Pembayaran dibatalkan sebagian oleh bank",
  };
  return status.transaction_status ? labels[status.transaction_status] || "Status sedang diperiksa" : "Pilih metode pembayaran";
}
