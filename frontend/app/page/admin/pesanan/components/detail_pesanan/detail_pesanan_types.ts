export type DetailPesanan = {
  ringkasanPembayaran?: import("@/app/lib/ringkasan_pembayaran").RingkasanPembayaran;
  id_pesanan?: number;
  no?: number;
  kode?: string;
  pelanggan?: string;
  layanan?: string;
  tanggal?: string;
  jam?: string;
  status?: string;

  // Nail Art
  gambarReferensi?: string | null;
  bagianKuku?: string;
  layananTambahan?: string;

  // Press On
  fotoJariKanan?: string | null;
  fotoJempolKanan?: string | null;
  fotoJariKiri?: string | null;
  fotoJempolKiri?: string | null;
  shapeKuku?: string;
  metodePengambilan?: string;
  alamatPengiriman?: string;

  // Eyelash
  jenisLash?: string;

  // Layanan tambahan
  areaWaxing?: string;

  // Umum
  catatan?: string;
  catatanAdmin?: string;

  // Pembayaran
  kodePembayaran?: string;
  nominalPembayaran?: string;
  hargaFinal?: string;
  statusPembayaran?: string;
  tanggalPembayaran?: string;
  tanggalVerifikasi?: string;
  catatanPembayaran?: string;
  buktiTransfer?: string | null;
};
