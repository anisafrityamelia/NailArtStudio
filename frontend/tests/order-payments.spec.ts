import { test, expect, type Page } from "@playwright/test";
import type { RingkasanPembayaran } from "../app/lib/ringkasan_pembayaran";

const paidSummary: RingkasanPembayaran = {
  provider: "midtrans", kode_pembayaran: "DP-STEP7", is_paid: true, status_verifikasi: "terverifikasi",
  nominal_dp: 50000, dp_diterima: 50000, harga_final: 175000, sisa_pembayaran: 125000, selisih_dp: 0,
  transaction_status: "settlement", payment_type: "bank_transfer", midtrans_order_id: "DP-MIDTRANS-STEP7",
  transaction_id: "TRANSACTION-STEP7", paid_at: "2026-12-20T03:00:00Z",
};
const proof = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";

async function setup(page: Page, role: "admin" | "pelanggan") {
  const state = {
    summary: { ...paidSummary }, orderStatus: "terjadwal", finalPrice: 175000 as number | null,
    proof: null as string | null, rejectSave: false, updates: [] as Record<string, string>[],
  };
  const user = { id_pengguna: 1, nama_pengguna: "Pengguna Tes", role, email: "test@example.test" };
  await page.addInitScript((user) => {
    localStorage.setItem("token", "test-session");
    localStorage.setItem("user", JSON.stringify(user));
  }, user);
  const order = () => ({
    id_pesanan: 123, kode_pesanan: "ORD-STEP7", status: state.orderStatus,
    tanggal_pesanan: "2026-12-25", jam_pesanan: "10:00", harga_final: state.finalPrice,
    pengguna: user, user, layanan: { nama_layanan: "Nail Art", kategori_layanan: "nail_art" },
    detail_nail_art: { bagian_kuku: "Tangan", catatan: "Desain sederhana" },
    pembayaran: { kode_pembayaran: "DP-STEP7", nominal_pembayaran: 50000, payment_provider: state.summary.provider,
      status_verifikasi: state.summary.status_verifikasi, tanggal_pembayaran: "2026-12-20 10:00:00", url_bukti_pembayaran: state.proof },
    ringkasan_pembayaran: state.summary,
  });
  await page.route("http://localhost:8000/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization,Content-Type", "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const json = (data: object, status = 200) => route.fulfill({ status, headers, json: data });
    if (path === "/api/me") return json({ user });
    if (path === "/api/layanan") return json({ data: [{ id_layanan: 1, nama_layanan: "Nail Art" }] });
    if (path === "/api/admin/laporan") return json({
      data: [{ id: 123, kodePesanan: "ORD-STEP7", tanggal: "25-Dec-26", pelanggan: "Pengguna Tes", layanan: "Nail Art",
        hargaFinal: "Rp175.000", dp: "Rp50.000", pelunasan: "Rp125.000", status: "Selesai" }],
      statistik: [
        { id: 1, judul: "Total Pesanan", nilai: 2, keterangan: "Semua periode" },
        { id: 2, judul: "Pesanan Selesai", nilai: 1, keterangan: "50% dari total pesanan" },
        { id: 3, judul: "DP Masuk", nilai: "Rp50.000", keterangan: "1 pembayaran tervalidasi" },
        { id: 5, judul: "Nilai Pesanan", nilai: "Rp175.000", keterangan: "Harga final sudah termasuk DP" },
        { id: 4, judul: "Pelunasan di Studio (Estimasi)", nilai: "Rp125.000", keterangan: "Harga final dikurangi DP pesanan selesai; penerimaan belum dicatat" },
        { id: 6, judul: "Sisa Pelunasan", nilai: "Rp0", keterangan: "0 pesanan aktif dengan sisa pembayaran\n1 pesanan sudah membayar DP, masih menunggu harga final" },
      ], layananTerlaris: [],
    });
    if (path.endsWith("/admin/pesanan/123/status-aktif")) {
      state.updates.push(route.request().postDataJSON());
      if (state.rejectSave) return json({ message: "Harga final belum dapat disimpan. Coba lagi." }, 409);
      state.finalPrice = 200000;
      state.summary = { ...state.summary, harga_final: 200000, sisa_pembayaran: 150000 };
      return json({ data: order() });
    }
    if (path.endsWith("/admin/pesanan/aktif")) return json({ data: state.orderStatus === "selesai" ? [] : [order()] });
    if (path.endsWith("/admin/pesanan/riwayat")) return json({ data: [order()] });
    if (path.endsWith("/pelanggan/pesanan")) return json({ data: [order()] });
    return json({ data: [] });
  });
  return state;
}

async function openDetail(page: Page) {
  await page.getByRole("button", { name: "Detail", exact: true }).click();
  return page.getByRole("dialog", { name: "Detail Pesanan", exact: true });
}

test("pelanggan melihat DP, metode, harga final, dan sisa bayar tanpa bukti transfer Midtrans", async ({ page }) => {
  const state = await setup(page, "pelanggan"); state.proof = proof;
  await page.goto("/page/pelanggan/pesanan");
  const dialog = await openDetail(page);
  const summary = dialog.getByRole("region", { name: "Ringkasan Pembayaran" });
  await expect(summary.getByText("Virtual Account", { exact: true })).toBeVisible();
  await expect(summary.getByText("Rp175.000", { exact: true })).toBeVisible();
  await expect(summary.getByText("Rp125.000", { exact: true })).toBeVisible();
  await expect(summary.getByText("Dikonfirmasi otomatis oleh Midtrans")).toBeVisible();
  await expect(dialog.getByAltText("Bukti Transfer", { exact: true })).toHaveCount(0);
});

test("harga final yang belum ditentukan tidak tampil sebagai sisa nol", async ({ page }) => {
  const state = await setup(page, "pelanggan");
  state.finalPrice = null;
  state.summary = { ...state.summary, harga_final: null, sisa_pembayaran: null };
  await page.goto("/page/pelanggan/pesanan");
  const dialog = await openDetail(page);
  await expect(dialog.getByText("Belum ditentukan admin", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Menunggu harga final", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Rp0", { exact: true })).toHaveCount(0);
});

for (const role of ["admin", "pelanggan"] as const) {
  test(`modal detail ${role} tetap terbuka saat isi diklik dan tertutup saat area luar diklik`, async ({ page }) => {
    await setup(page, role);
    await page.goto(role === "admin" ? "/page/admin/pesanan/pesanan_aktif" : "/page/pelanggan/pesanan");
    const dialog = await openDetail(page);
    await dialog.getByRole("heading", { name: "Detail Pembayaran", exact: true }).click();
    await expect(dialog).toBeVisible();
    await dialog.click({ position: { x: 5, y: 5 } });
    await expect(dialog).toHaveCount(0);
  });
}

test("modal edit pesanan tertutup lewat area luar tanpa menyimpan perubahan", async ({ page }) => {
  const state = await setup(page, "admin");
  await page.goto("/page/admin/pesanan/pesanan_aktif");
  await page.getByRole("button", { name: "Kelola pesanan ORD-STEP7", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Harga Final dan Status Pesanan" });
  await dialog.getByLabel("Harga Final", { exact: true }).fill("200000");
  await expect(dialog).toBeVisible();
  await dialog.click({ position: { x: 5, y: 5 } });
  await expect(dialog).toHaveCount(0);
  expect(state.updates).toHaveLength(0);
});

test("pelanggan tetap dapat melihat bukti transfer riwayat manual", async ({ page }) => {
  const state = await setup(page, "pelanggan");
  state.proof = proof;
  state.summary = { ...state.summary, provider: "manual", payment_type: null, midtrans_order_id: null, transaction_id: null };
  await page.goto("/page/pelanggan/pesanan");
  const dialog = await openDetail(page);
  await expect(dialog.getByAltText("Bukti Transfer", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Manual (riwayat)", { exact: true })).toBeVisible();
});

test("admin menyimpan harga final tanpa mengganti status dan melihat sisa terbaru", async ({ page }) => {
  const state = await setup(page, "admin");
  await page.goto("/page/admin/pesanan/pesanan_aktif");
  await page.getByRole("button", { name: "Kelola pesanan ORD-STEP7", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Harga Final dan Status Pesanan" });
  await dialog.getByLabel("Harga Final", { exact: true }).fill("200000");
  await expect(dialog.getByRole("radio", { name: "Terjadwal", exact: true })).toBeChecked();
  await dialog.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(state.updates).toHaveLength(1);
  expect(state.updates[0].status).toBe("Terjadwal");
  expect(state.updates[0].harga_final).toBe("200000");
  const detail = await openDetail(page);
  await expect(detail.getByText("Rp200.000", { exact: true })).toBeVisible();
  await expect(detail.getByText("Rp150.000", { exact: true })).toBeVisible();
});

test("kesalahan server tetap menampilkan form dan harga yang dimasukkan admin", async ({ page }) => {
  const state = await setup(page, "admin"); state.rejectSave = true;
  await page.goto("/page/admin/pesanan/pesanan_aktif");
  await page.getByRole("button", { name: "Kelola pesanan ORD-STEP7", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Harga Final dan Status Pesanan" });
  await dialog.getByLabel("Harga Final", { exact: true }).fill("200000");
  await dialog.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Harga final belum dapat disimpan");
  await expect(dialog.getByLabel("Harga Final", { exact: true })).toHaveValue("200000");
});

test("admin dapat membaca pesanan pending namun belum dapat mengubah harga", async ({ page }) => {
  const state = await setup(page, "admin");
  state.orderStatus = "menunggu_pembayaran";
  state.summary = { ...state.summary, is_paid: false, dp_diterima: 0, transaction_status: "pending", harga_final: null, sisa_pembayaran: null };
  await page.goto("/page/admin/pesanan/pesanan_aktif");
  await expect(page.getByRole("button", { name: "Kelola pesanan ORD-STEP7", exact: true })).toBeDisabled();
  const detail = await openDetail(page);
  await expect(detail.getByText("Menunggu Pembayaran DP", { exact: true })).toBeVisible();
  await expect(detail.getByText("Rp0", { exact: true })).toBeVisible();
});

test("riwayat admin menampilkan ringkasan pembayaran Midtrans", async ({ page }) => {
  const state = await setup(page, "admin"); state.orderStatus = "selesai";
  await page.goto("/page/admin/pesanan/riwayat_pesanan");
  const dialog = await openDetail(page);
  await expect(dialog.getByText("Bagian Pelunasan di Studio", { exact: true })).toBeVisible();
  await expect(dialog.getByText("TRANSACTION-STEP7", { exact: true })).toBeVisible();
  await expect(dialog.getByAltText("Bukti Transfer", { exact: true })).toHaveCount(0);
});

test("ringkasan pelanggan di layar mobile tidak melebar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page, "pelanggan");
  await page.goto("/page/pelanggan/pesanan");
  const dialog = await openDetail(page);
  await dialog.getByText("Rp125.000", { exact: true }).scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("ringkasan-dp-mobile.png") });
});

test("selisih saat DP melebihi harga final dijelaskan kepada pelanggan", async ({ page }) => {
  const state = await setup(page, "pelanggan");
  state.summary = { ...state.summary, harga_final: 30000, sisa_pembayaran: 0, selisih_dp: 20000 };
  await page.goto("/page/pelanggan/pesanan");
  const dialog = await openDetail(page);
  await expect(dialog.getByText(/DP melebihi harga final sebesar Rp20.000/)).toBeVisible();
});

test("laporan membedakan DP terverifikasi dan estimasi pelunasan studio serta dapat diekspor", async ({ page }) => {
  await setup(page, "admin");
  await page.goto("/page/admin/laporan");
  await expect(page.getByText("DP Masuk", { exact: true })).toBeVisible();
  await expect(page.getByText("Pelunasan di Studio (Estimasi)", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 3 })).toHaveCount(6);
  await expect(page.getByText("Menunggu Harga Final", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/1 pesanan sudah membayar DP, masih menunggu harga final/)).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Bagian Pelunasan Studio", exact: true })).toBeVisible();
  await expect(page.getByText("Total Uang Masuk", { exact: true })).toHaveCount(0);
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: /export|ekspor/i }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe("laporan-pendapatan.pdf");
  expect(await download.failure()).toBeNull();
});
