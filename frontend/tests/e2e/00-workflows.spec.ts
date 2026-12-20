import { expect } from "@playwright/test";
import { test } from "./fixtures";
import { authenticatedGet, book, closeRecordedAdmin, login, logout, manageOrder, paySandbox } from "./helpers";

test("login salah ditolak, login pelanggan berhasil, lalu logout", async ({ page }) => {
  await page.goto("/auth/login");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill("pelanggan@e2e.test");
  await page.getByRole("textbox", { name: "Kata Sandi", exact: true }).fill("password-salah");
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await login(page);
  await logout(page);
});

test("pelanggan booking Nail Art, bayar Sandbox, admin selesaikan, pelanggan beri ulasan, dan laporan", async ({ page, browser }, testInfo) => {
  test.setTimeout(600000);
  await login(page);
  const order = await test.step("Pelanggan mengisi booking", () => book(page));
  await test.step("Pelanggan membayar DP melalui Snap dan simulator BCA Sandbox", () => paySandbox(page));
  const customerOrders = await authenticatedGet(page, "/pelanggan/pesanan");
  expect(customerOrders.data.find((item: { id_pesanan: number }) => item.id_pesanan === order.id_pesanan).status).toBe("terjadwal");
  const adminContext = await browser.newContext({ baseURL: "http://127.0.0.1:3100", viewport: { width: 1440, height: 1000 }, recordVideo: { dir: testInfo.outputPath("admin-video") } });
  try {
    const admin = await adminContext.newPage();
    await login(admin, "admin");
    await test.step("Admin menentukan harga final tanpa mengubah status", () => manageOrder(admin, order.kode_pesanan, "Terjadwal", "175000"));
    await page.goto("/page/pelanggan/pesanan");
    await page.getByRole("row").filter({ hasText: order.kode_pesanan }).getByRole("button", { name: "Detail", exact: true }).click();
    await expect(page.getByRole("dialog").getByText("Rp125.000", { exact: true })).toBeVisible();
    await test.step("Admin memproses dan menyelesaikan pesanan", async () => {
      await manageOrder(admin, order.kode_pesanan, "Diproses");
      await manageOrder(admin, order.kode_pesanan, "Selesai");
    });
    await test.step("Pelanggan memberi ulasan", async () => {
      await page.goto("/page/pelanggan/ulasan");
      await page.getByRole("row").filter({ hasText: order.kode_pesanan }).getByRole("button", { name: "Beri Ulasan", exact: true }).click();
      await page.getByPlaceholder("Masukkan ulasan Anda").fill("Pelayanan memuaskan, diuji otomatis melalui browser.");
      await page.getByRole("button", { name: "Beri 5 bintang", exact: true }).click();
      await page.getByRole("button", { name: "Simpan", exact: true }).click();
      await expect(page.getByRole("row").filter({ hasText: order.kode_pesanan })).toContainText("Pelayanan memuaskan");
      await page.getByRole("row").filter({ hasText: order.kode_pesanan }).getByRole("button", { name: "Edit", exact: true }).click();
      await page.getByPlaceholder("Masukkan ulasan Anda").fill("Ulasan E2E setelah diedit.");
      await page.getByRole("button", { name: "Simpan", exact: true }).click();
      await expect(page.getByRole("row").filter({ hasText: order.kode_pesanan })).toContainText("Ulasan E2E setelah diedit.");
    });
    await test.step("Admin menyembunyikan lalu menampilkan ulasan", async () => {
      await admin.goto("/page/admin/ulasan");
      const row = admin.getByRole("row").filter({ hasText: order.kode_pesanan });
      await row.getByRole("button", { name: "Hide", exact: true }).click();
      await admin.getByRole("button", { name: "Hide", exact: true }).last().click();
      await expect(row).toContainText("Disembunyikan");
      expect(JSON.stringify((await authenticatedGet(admin, "/ulasan-landing")).data)).not.toContain("Ulasan E2E setelah diedit.");
      await row.getByRole("button", { name: "Tampilkan", exact: true }).click();
      await expect(row).toContainText("Ditampilkan");
    });
    await test.step("Admin memeriksa laporan dan ekspor PDF", async () => {
      await admin.goto("/page/admin/laporan");
      await expect(admin.getByRole("row").filter({ hasText: order.kode_pesanan })).toContainText("Rp125.000");
      await expect(admin.getByRole("heading", { level: 3 })).toHaveCount(6);
      const download = admin.waitForEvent("download");
      await admin.getByRole("button", { name: "Ekspor", exact: true }).click();
      expect((await download).suggestedFilename()).toMatch(/\.pdf$/);
    });
    await logout(admin);
  } finally {
    await closeRecordedAdmin(adminContext, testInfo);
  }
  await page.goto("/page/pelanggan/ulasan");
  const reviewRow = page.getByRole("row").filter({ hasText: order.kode_pesanan });
  await reviewRow.getByRole("button", { name: "Hapus", exact: true }).click();
  await page.getByRole("button", { name: "Hapus", exact: true }).last().click();
  await expect(reviewRow.getByRole("button", { name: "Beri Ulasan", exact: true })).toBeVisible();
  await page.goto("/page/pelanggan/pesanan");
  await page.getByRole("button", { name: "Riwayat Pesanan", exact: true }).click();
  await expect(page.getByRole("row").filter({ hasText: order.kode_pesanan })).toContainText("Selesai");
  await logout(page);
});

test("Press On dibayar melalui Sandbox, diproses, siap diambil, lalu selesai", async ({ page, browser }, testInfo) => {
  test.setTimeout(420000);
  await login(page);
  const order = await book(page, "presson");
  await paySandbox(page);
  const orders = await authenticatedGet(page, "/pelanggan/pesanan");
  expect(orders.data.find((item: { id_pesanan: number }) => item.id_pesanan === order.id_pesanan).status).toBe("diproses");
  const context = await browser.newContext({ baseURL: "http://127.0.0.1:3100", viewport: { width: 1440, height: 1000 }, recordVideo: { dir: testInfo.outputPath("admin-video") } });
  try {
    const admin = await context.newPage();
    await login(admin, "admin");
    await manageOrder(admin, order.kode_pesanan, "Diproses", "150000");
    await manageOrder(admin, order.kode_pesanan, "Siap Diambil");
    await manageOrder(admin, order.kode_pesanan, "Selesai");
    await admin.goto("/page/admin/pesanan/riwayat_pesanan");
    await expect(admin.getByRole("row").filter({ hasText: order.kode_pesanan })).toContainText("Selesai");
  } finally { await closeRecordedAdmin(context, testInfo); }
  await page.goto("/page/pelanggan/pesanan");
  await page.getByRole("button", { name: "Riwayat Pesanan", exact: true }).click();
  await expect(page.getByRole("row").filter({ hasText: order.kode_pesanan })).toContainText("Selesai");
});
