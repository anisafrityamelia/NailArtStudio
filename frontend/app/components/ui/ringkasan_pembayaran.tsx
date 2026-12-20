import { formatRupiah, labelMetodePembayaran, labelStatusRingkasan, type RingkasanPembayaran } from "@/app/lib/ringkasan_pembayaran";

export function StatusDpBadge({ summary }: { summary?: RingkasanPembayaran | null }) {
  return <span className={`mt-1 block rounded-md px-1 py-1 text-[9px] leading-tight sm:text-[10px] ${summary?.is_paid ? "bg-[#e2f1e6] text-[#285c3a]" : "bg-[#f6dce5] text-[#7d344b]"}`}>
    {labelStatusRingkasan(summary)}
  </span>;
}

export default function RingkasanPembayaranPanel({ summary, statusPesanan, ringkas = false }: {
  summary?: RingkasanPembayaran | null;
  statusPesanan?: string;
  ringkas?: boolean;
}) {
  if (!summary) return <p className="text-sm text-[#7d344b]">Informasi pembayaran belum tersedia.</p>;
  const fields: [string, string][] = [
    ["Penyedia Pembayaran", summary.provider === "midtrans" ? "Midtrans" : summary.provider === "manual" ? "Manual (riwayat)" : "Belum ada pembayaran"],
    ["Metode Pembayaran", labelMetodePembayaran(summary)],
    ["Nominal DP", formatRupiah(summary.nominal_dp)],
    ...(!ringkas ? [["DP Diterima", formatRupiah(summary.dp_diterima)] as [string, string]] : []),
    ["Harga Final", summary.harga_final === null ? "Belum ditentukan admin" : formatRupiah(summary.harga_final)],
    [statusPesanan === "Selesai" ? "Bagian Pelunasan di Studio" : "Sisa Pembayaran di Studio", summary.sisa_pembayaran === null ? "Menunggu harga final" : formatRupiah(summary.sisa_pembayaran)],
  ];
  if (summary.kode_pembayaran) fields.push(["Kode Pembayaran", summary.kode_pembayaran]);
  if (!ringkas && summary.midtrans_order_id) fields.push(["Order ID Midtrans", summary.midtrans_order_id]);
  if (!ringkas && summary.transaction_id) fields.push(["ID Transaksi Midtrans", summary.transaction_id]);
  if (summary.paid_at) fields.push(["Waktu Pembayaran", new Date(summary.paid_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }) + " WIB"]);
  return <div role="region" aria-label="Ringkasan Pembayaran" className="space-y-4 text-[#7d344b]">
    <div className="flex flex-wrap items-center gap-3">
      <StatusDpBadge summary={summary} />
      {summary.provider === "midtrans" && <span className="text-xs">{summary.is_paid ? "Dikonfirmasi otomatis oleh Midtrans" : "Status diperbarui dari Midtrans"}</span>}
    </div>
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {fields.map(([label, value]) => <div key={label} className="min-w-0 rounded-xl border border-white/80 bg-white/40 px-3 py-2">
        <dt className="text-xs font-medium opacity-80">{label}</dt>
        <dd className="mt-1 break-words text-sm font-semibold">{value}</dd>
      </div>)}
    </dl>
    {summary.selisih_dp > 0 && <p className="rounded-lg bg-[#fff3df] px-3 py-2 text-sm">
      DP melebihi harga final sebesar {formatRupiah(summary.selisih_dp)}. Konfirmasikan selisih ini dengan admin studio.
    </p>}
    <p className="text-xs leading-relaxed">DP sudah termasuk dalam harga final. Pelunasan dilakukan langsung di studio.</p>
  </div>;
}
