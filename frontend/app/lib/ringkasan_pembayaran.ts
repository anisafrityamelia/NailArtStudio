export type RingkasanPembayaran = {
  provider: "manual" | "midtrans" | null;
  kode_pembayaran: string | null;
  is_paid: boolean;
  status_verifikasi: string | null;
  nominal_dp: number;
  dp_diterima: number;
  harga_final: number | null;
  sisa_pembayaran: number | null;
  selisih_dp: number;
  transaction_status: string | null;
  payment_type: string | null;
  midtrans_order_id: string | null;
  transaction_id: string | null;
  paid_at: string | null;
};

export const formatRupiah = (value: number) => `Rp${new Intl.NumberFormat("id-ID").format(value)}`;

export function labelStatusRingkasan(summary?: RingkasanPembayaran | null): string {
  if (summary?.is_paid) return "DP Berhasil";
  if (!summary?.provider) return "DP Belum Dibayar";
  if (summary.provider === "manual") {
    return summary.status_verifikasi === "ditolak" ? "DP Manual Ditolak" : "Menunggu Verifikasi Manual";
  }
  const names: Record<string, string> = {
    pending: "Menunggu Pembayaran DP", expire: "DP Kedaluwarsa", cancel: "DP Dibatalkan",
    deny: "DP Ditolak", failure: "DP Belum Berhasil", capture: "DP Sedang Diperiksa",
    settlement: "DP Perlu Diperiksa", authorize: "DP Sedang Diperiksa", refund: "DP Dikembalikan",
    partial_refund: "DP Dikembalikan Sebagian", chargeback: "DP Dibatalkan Bank", partial_chargeback: "DP Dibatalkan Sebagian",
  };
  return names[summary.transaction_status || ""] || "DP Belum Dibayar";
}

export function labelMetodePembayaran(summary: RingkasanPembayaran): string {
  if (summary.provider === "manual") return "Transfer Manual";
  const names: Record<string, string> = {
    bank_transfer: "Virtual Account", echannel: "Mandiri Bill", qris: "QRIS", gopay: "GoPay",
    shopeepay: "ShopeePay", credit_card: "Kartu Kredit/Debit", cstore: "Gerai Pembayaran",
    dana: "DANA", ovo: "OVO",
  };
  return summary.payment_type ? names[summary.payment_type] || summary.payment_type.replaceAll("_", " ") : "Belum dipilih";
}
