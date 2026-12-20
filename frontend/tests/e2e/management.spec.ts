import { expect } from "@playwright/test";
import { test } from "./fixtures";
import { API, authenticatedGet, bookingDate, field, image, login, saveForm } from "./helpers";

test.beforeEach(async ({ page }) => { await login(page, "admin"); });

test("admin menambah, mengedit, mereset sandi, dan menghapus pengguna", async ({ page }) => {
  await page.goto("/page/admin/manajemen_pengguna");
  await page.getByRole("button", { name: "Tambah", exact: true }).click();
  await page.getByPlaceholder("Masukkan nama pengguna", { exact: true }).fill("Pengguna CRUD E2E");
  await page.getByPlaceholder("Masukkan email", { exact: true }).fill("crud@e2e.test");
  await page.getByPlaceholder("Masukkan nomor HP", { exact: true }).fill("080000000000");
  await page.locator("form").getByRole("combobox").selectOption("admin");
  await saveForm(page, "/admin/pengguna");
  const row = page.getByRole("row").filter({ hasText: "crud@e2e.test" });
  await expect(row).toContainText("Pengguna CRUD E2E");
  await row.getByRole("button", { name: "Edit", exact: true }).click();
  await field(page.locator("form"), "Nama").fill("Pengguna CRUD Diedit");
  await saveForm(page, "/admin/pengguna", "Reset Kata Sandi");
  await expect(page.getByText("Password berhasil direset ke 123456", { exact: true })).toBeVisible();
  const resetLogin = await page.request.post(`${API}/login`, { data: { email: "crud@e2e.test", password: "123456" } });
  expect(resetLogin.ok()).toBeTruthy();
  await saveForm(page, "/admin/pengguna");
  await expect(row).toContainText("Pengguna CRUD Diedit");
  await row.getByRole("button", { name: "Hapus", exact: true }).click();
  await saveForm(page, "/admin/pengguna", "Hapus");
  await expect(row).toHaveCount(0);
});

test("admin mengedit jadwal default dan menolak jam tutup sebelum jam buka", async ({ page }) => {
  await page.goto("/page/admin/penjadwalan/kelola_jadwal_default");
  await page.getByRole("button", { name: /edit/i }).click();
  await expect(field(page, "Jam Tutup")).toBeEditable();
  await field(page, "Jam Tutup").fill("08:00");
  await expect(field(page, "Jam Tutup")).toHaveValue("08:00");
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(page.getByText("Jam tutup harus lebih besar dari jam buka", { exact: true })).toBeVisible();
  await field(page, "Jam Tutup").fill("18:00");
  await saveForm(page, "/admin/pengaturan-booking");
  const settings = await authenticatedGet(page, "/admin/pengaturan-booking");
  expect(settings.data.jam_tutup).toMatch(/^18:00/);
});

test("admin menambah, mengedit, dan menghapus jadwal khusus", async ({ page }) => {
  await page.goto("/page/admin/penjadwalan/kelola_jadwal_khusus");
  await page.getByRole("button", { name: "Tambah", exact: true }).click();
  await page.locator('form input[type="date"]').fill(bookingDate(90));
  await page.getByRole("radio", { name: "Tutup", exact: true }).check();
  await page.locator("form textarea").fill("Libur khusus E2E");
  await saveForm(page, "/admin/jadwal-khusus");
  const row = page.getByRole("row").filter({ hasText: "Libur khusus E2E" });
  await expect(row).toContainText("Tutup");
  await row.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("radio", { name: "Buka", exact: true }).check();
  await field(page.locator("form"), "Jam Buka").fill("12:00");
  await field(page.locator("form"), "Jam Tutup").fill("16:00");
  await saveForm(page, "/admin/jadwal-khusus");
  await expect(row).toContainText("12:00");
  await row.getByRole("button", { name: "Hapus", exact: true }).click();
  await saveForm(page, "/admin/jadwal-khusus", "Hapus");
  await expect(row).toHaveCount(0);
});

test("admin menambah, mengedit, dan menghapus kapasitas khusus", async ({ page }) => {
  await page.goto("/page/admin/penjadwalan/kelola_kapasitas_khusus");
  await page.getByRole("button", { name: "Tambah", exact: true }).click();
  await page.locator('form input[type="date"]').fill(bookingDate(91));
  await page.getByPlaceholder("Masukkan jumlah karyawan", { exact: true }).fill("2");
  await page.getByPlaceholder("Masukkan catatan", { exact: true }).fill("Kapasitas E2E");
  await saveForm(page, "/admin/kapasitas-khusus");
  const row = page.getByRole("row").filter({ hasText: "Kapasitas E2E" });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Edit", exact: true }).click();
  await field(page.locator("form"), "Jumlah Karyawan").fill("3");
  await saveForm(page, "/admin/kapasitas-khusus");
  const result = await authenticatedGet(page, "/admin/kapasitas-khusus");
  expect(result.data.find((item: { catatan: string }) => item.catatan === "Kapasitas E2E").jumlah_karyawan).toBe(3);
  await row.getByRole("button", { name: "Hapus", exact: true }).click();
  await saveForm(page, "/admin/kapasitas-khusus", "Hapus");
  await expect(row).toHaveCount(0);
});

test("admin mengedit layanan dan deskripsi beranda", async ({ page }) => {
  await page.goto("/page/admin/kelola_layanan");
  await page.getByRole("row").filter({ hasText: "Catok" }).getByRole("button", { name: "Edit", exact: true }).click();
  await field(page.locator("form").filter({ has: page.getByRole("button", { name: "Simpan Perubahan Layanan", exact: true }) }), "Deskripsi Layanan").fill("Deskripsi Catok setelah pengujian E2E");
  await saveForm(page, "/admin/layanan", "Simpan Perubahan Layanan");
  await expect(page.getByRole("row").filter({ hasText: "Catok" })).toContainText("Deskripsi Catok setelah pengujian E2E");
  const section = page.locator("section").filter({ has: page.locator("#form-keunggulan-beranda") }).last();
  await section.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByPlaceholder("Masukkan deskripsi keunggulan", { exact: true }).fill("Studio untuk pengujian fungsional otomatis.");
  await saveForm(page, "/admin/beranda");
  await page.reload();
  await expect(page.locator("#form-keunggulan-beranda textarea")).toHaveValue("Studio untuk pengujian fungsional otomatis.");
});

test("admin menambah, mengedit, dan menghapus kategori harga layanan dengan gambar", async ({ page }) => {
  await page.goto("/page/admin/kelola_layanan");
  await page.getByRole("row").filter({ hasText: "Nail Art" }).getByRole("button", { name: "Edit", exact: true }).click();
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Simpan Perubahan Layanan", exact: true }) });
  await form.getByRole("button", { name: "Tambah", exact: true }).click();
  const panel = form.getByRole("heading", { name: "Tambah Kategori Harga", exact: true }).locator("..");
  await field(panel, "Nama Kategori").fill("Kategori E2E");
  await field(panel, "Estimasi Harga").fill("120000");
  await field(panel, "Deskripsi").fill("Kategori untuk pengujian otomatis");
  await panel.locator('input[type="file"]').setInputFiles(image);
  await saveForm(page, "/kategori-harga", "Simpan Kategori");
  const category = form.getByText("Kategori E2E", { exact: true }).locator("..").locator("..").locator("..");
  await category.getByRole("button", { name: "Edit", exact: true }).click();
  const editPanel = form.getByRole("heading", { name: "Edit Kategori Harga", exact: true }).locator("..");
  await field(editPanel, "Estimasi Harga").fill("130000");
  await saveForm(page, "/kategori-harga-layanan", "Simpan Kategori");
  await expect(category).toContainText("130.000");
  page.once("dialog", (dialog) => dialog.accept());
  const deleted = page.waitForResponse((response) => response.url().includes("/kategori-harga-layanan/") && response.request().method() === "DELETE");
  await category.getByRole("button", { name: "Hapus", exact: true }).click();
  expect((await deleted).ok()).toBeTruthy();
  await expect(page.getByText("Kategori E2E", { exact: true })).toHaveCount(0);
});
