import API_BASE_URL from "./api";
import { getToken } from "./auth";

export const bookingNailArt = async (formData: FormData) => {
  const token = getToken();

  const response = await fetch(
    `${API_BASE_URL}/pelanggan/pesanan/nail-art`,
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || "Booking gagal");
  }

  return result;
};

export const bookingPressOn = async (formData: FormData) => {
  const token = getToken();

  const response = await fetch(
    `${API_BASE_URL}/pelanggan/pesanan/press-on`,
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || "Booking press on gagal");
  }

  return result;
};

export const bookingEyelash = async (formData: FormData) => {
  const token = getToken();

  const response = await fetch(
    `${API_BASE_URL}/pelanggan/pesanan/eyelash`,
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || "Booking eyelash gagal");
  }

  return result;
};

export const bookingRemove = async (formData: FormData) => {
  const token = getToken();

  const response = await fetch(
    `${API_BASE_URL}/pelanggan/pesanan/remove`,
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || "Booking remove gagal");
  }

  return result;
};

export const bookingLayananTambahan = async (formData: FormData) => {
  const token = getToken();

  const response = await fetch(
    `${API_BASE_URL}/pelanggan/pesanan/layanan-tambahan`,
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || "Booking layanan gagal");
  }

  return result;
};

export const getDetailPesanan = async (
  id: string
) => {

  const token = getToken();

  const response = await fetch(
    `${API_BASE_URL}/pelanggan/pesanan/${id}`,
    {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(
      result.message || "Gagal mengambil detail pesanan"
    );
  }

  return result.data;
};

export const getPesananSaya = async () => {
  const token = getToken();

  const response = await fetch(
    `${API_BASE_URL}/pelanggan/pesanan`,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(
      result.message || "Gagal mengambil data pesanan"
    );
  }

  return result.data;
};

export const getPesananAktifAdmin = async () => {
  const token = getToken();

  const response = await fetch(
    `${API_BASE_URL}/admin/pesanan/aktif`,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(
      result.message || "Gagal mengambil data pesanan aktif"
    );
  }

  return result.data;
};

export const updateStatusPesananAktif = async (
  id: number,
  payload: {
    status: string;
    catatan_admin: string;
    harga_final?: string;
  }
) => {
  const token = getToken();

  const response = await fetch(
    `${API_BASE_URL}/admin/pesanan/${id}/status-aktif`,
    {
      method: "PUT",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(
      result.message || "Gagal mengubah status pesanan aktif"
    );
  }

  return result.data;
};

export const getRiwayatPesananAdmin = async () => {
  const token = getToken();

  const response = await fetch(
    `${API_BASE_URL}/admin/pesanan/riwayat`,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(
      result.message || "Gagal mengambil data riwayat pesanan"
    );
  }

  return result.data;
};

export type SlotBooking = {
  jam: string;
  tersedia: boolean;
  sisa_kapasitas: number;
};

export type ResponseSlotBooking = {
  slots: SlotBooking[];
  status_jadwal: "Default" | "Buka" | "Tutup";
  catatan_jadwal: string | null;
  message: string;
};

export const getSlotBooking = async (
  tanggal: string,
  idLayanan: number
): Promise<ResponseSlotBooking> => {
  const token = getToken();

  const response = await fetch(
    `${API_BASE_URL}/pelanggan/slot-booking?tanggal=${tanggal}&id_layanan=${idLayanan}`,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || "Gagal mengambil slot booking");
  }

  return {
    slots: result.data || [],
    status_jadwal: result.status_jadwal || "Default",
    catatan_jadwal: result.catatan_jadwal || null,
    message: result.message,
  };
};

export type StatistikDasborAdmin = {
  jumlah_pelanggan: number;
  pesanan_aktif: number;
  pesanan_selesai: number;
};

export const getStatistikDasborAdmin = async (): Promise<StatistikDasborAdmin> => {
  const token = getToken();

  const response = await fetch(
    `${API_BASE_URL}/admin/dasbor/statistik`,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(
      result.message || "Gagal mengambil statistik dasbor admin"
    );
  }

  return result.data;
};

export type JadwalBulananAdmin = {
  kode?: string;
  pelanggan?: string;
  layanan?: string;
  tanggal?: string;
  jam?: string;
};

export const getJadwalBulananAdmin = async (
  bulan: number,
  tahun: number
): Promise<JadwalBulananAdmin[]> => {
  const token = getToken();

  const response = await fetch(
    `${API_BASE_URL}/admin/dasbor/jadwal-bulanan?bulan=${bulan}&tahun=${tahun}`,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(
      result.message || "Gagal mengambil jadwal bulanan admin"
    );
  }

  return result.data;
};

export type NotifikasiNavbar = {
  id: number;
  judul: string;
  deskripsi: string;
  status: string;
  href: string;
};

const labelStatusPesanan = (status: string) => {
  const map: Record<string, string> = {
    menunggu_konfirmasi: "Menunggu Konfirmasi",
    terjadwal: "Terjadwal",
    diproses: "Diproses",
    siap_diambil: "Siap Diambil",
    selesai: "Selesai",
    dibatalkan: "Dibatalkan",
  };

  return map[status] || status;
};

export const getNotifikasiAdminNavbar = async (): Promise<NotifikasiNavbar[]> => {
  const pesanan = await getPesananAktifAdmin();

  return pesanan
    .filter((item: PesananApi) => item.status === "menunggu_konfirmasi")
    .map((item: PesananApi) => ({
      id: item.id_pesanan,
      judul: "Pesanan baru masuk",
      deskripsi: `${item.kode_pesanan} - ${item.pengguna?.nama_pengguna || "Pelanggan"}`,
      status: labelStatusPesanan(item.status),
      href: "/page/admin/pesanan/pesanan_aktif",
    }));
};

export const getNotifikasiPelangganNavbar = async (): Promise<NotifikasiNavbar[]> => {
  const pesanan = await getPesananSaya();

  return pesanan
    .filter((item: PesananApi) =>
      ["menunggu_konfirmasi", "terjadwal", "diproses", "siap_diambil", "selesai", "dibatalkan"].includes(item.status)
    )
    .slice(0, 5)
    .map((item: PesananApi) => ({
      id: item.id_pesanan,
      judul: "Update status pesanan",
      deskripsi: `${item.kode_pesanan} - ${labelStatusPesanan(item.status)}`,
      status: labelStatusPesanan(item.status),
      href: "/page/pelanggan/pesanan",
    }));
};
export type PesananApi = {
  ringkasan_pembayaran?: import("./ringkasan_pembayaran").RingkasanPembayaran;
  id_pesanan: number;
  kode_pesanan: string;
  status: string;
  tanggal_pesanan: string;
  jam_pesanan: string;
  harga_final?: string | number | null;
  catatan_admin?: string;
  pengguna?: { nama_pengguna: string };
  user?: { nama_pengguna: string };
  layanan?: { nama_layanan: string; kategori_layanan: string };
  detail_nail_art?: { bagian_kuku: string; layanan_tambahan?: string; url_gambar_inspo?: string; catatan?: string };
  detail_press_on?: {
    metode_pengambilan: string;
    shape_kuku: string;
    alamat_pengiriman?: string;
    url_gambar_inspo?: string;
    url_foto_jari_kanan?: string;
    url_foto_jari_kiri?: string;
    url_foto_jempol_kanan?: string;
    url_foto_jempol_kiri?: string;
    catatan?: string;
  };
  detail_remove?: { bagian_kuku: string; catatan?: string };
  detail_eyelash?: { jenis_lash: string; catatan?: string };
  detail_layanan_tambahan?: { area_waxing?: string; catatan?: string };
  pembayaran?: {
    payment_provider?: "manual" | "midtrans";
    kode_pembayaran: string;
    nominal_pembayaran: string;
    status_verifikasi: string;
    tanggal_pembayaran: string;
    tanggal_verifikasi?: string;
    url_bukti_pembayaran?: string;
  };
  ulasan?: { id_ulasan: number; rating: string; ulasan: string; url_gambar_ulasan?: string };
};
