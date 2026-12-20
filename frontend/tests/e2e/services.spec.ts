import { expect } from "@playwright/test";
import { test } from "./fixtures";
import { authenticatedGet, book, bookingDate, login } from "./helpers";

for (const [index, category] of ["eyelash", "remove", "behel", "waxing", "diamond_gigi", "catok", "presson"].entries()) {
  test(`pelanggan membuat booking ${category} dan admin melihat pesanan belum dibayar`, async ({ page, browser }) => {
    await login(page);
    const order = await book(page, category, 40 + index);
    const orders = await authenticatedGet(page, "/pelanggan/pesanan");
    const saved = orders.data.find((item: { id_pesanan: number }) => item.id_pesanan === order.id_pesanan);
    expect(saved.status).toBe("menunggu_pembayaran");
    expect(saved.ringkasan_pembayaran.is_paid).toBe(false);
    const context = await browser.newContext({ baseURL: "http://127.0.0.1:3100" });
    try {
      const admin = await context.newPage();
      await login(admin, "admin");
      await admin.goto("/page/admin/pesanan/pesanan_aktif");
      await expect(admin.getByRole("button", { name: `Kelola pesanan ${order.kode_pesanan}`, exact: true })).toBeDisabled();
    } finally { await context.close(); }
  });
}

test("slot yang ditahan booking pelanggan tidak dapat dipesan lagi", async ({ page }) => {
  await login(page);
  await book(page, "nail_art", 60);
  await page.goto("/page/pemesanan/detail_layanan/nail_art");
  await page.getByRole("button", { name: "Pesan Nail Art", exact: true }).click();
  await page.locator('form input[type="date"]').fill(bookingDate(60));
  await expect(page.getByRole("button", { name: "10:00", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "11:00", exact: true })).toBeEnabled();
});

test("pelanggan ditolak dari API admin dan halaman admin", async ({ page }) => {
  await login(page);
  const token = await page.evaluate(() => localStorage.getItem("token"));
  const response = await page.request.get("http://127.0.0.1:8010/api/admin/pengguna", { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
  expect(response.status()).toBe(403);
  await page.goto("/page/admin/manajemen_pengguna");
  await expect(page).toHaveURL(/\/auth\/login/);
});
