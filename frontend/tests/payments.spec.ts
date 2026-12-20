import { test, expect, type Page } from "@playwright/test";
import type { StatusPembayaran } from "../app/lib/pembayaran";

const initialPayment: StatusPembayaran = {
  id_pesanan: 123, id_pembayaran: 1, midtrans_order_id: "DP-TEST-1", nominal_dp: 50000,
  currency: "IDR", is_production: false, transaction_status: null, payment_type: null,
  is_paid: false, status_pesanan: "menunggu_pembayaran", paid_at: null, expires_at: null,
  snap_expires_at: "2099-01-01T00:00:00Z", can_retry: false, snap_token: "snap-test-1",
  redirect_url: "https://example.test/checkout",
};

async function setup(page: Page) {
  const state = {
    payment: null as StatusPembayaran | null, checkoutCalls: 0, retryCalls: 0,
    forbidden: false, manual: false, scriptFails: false, sessionExpired: false,
  };
  await page.addInitScript(() => localStorage.setItem("token", "test-session"));
  await page.route("https://app.sandbox.midtrans.com/snap/snap.js", async (route) => {
    if (state.scriptFails) return route.abort();
    await route.fulfill({ contentType: "application/javascript", body: `
      window.snap = {
        hide: function() { document.getElementById('snap-test-dialog')?.remove(); },
        pay: function(token, callbacks) {
          const dialog = document.createElement('div');
          dialog.id = 'snap-test-dialog'; dialog.setAttribute('role','dialog');
          dialog.setAttribute('aria-label','Simulasi Snap');
          Object.assign(dialog.style, {position:'fixed',inset:'10%',zIndex:'9999',background:'white',padding:'30px'});
          for (const [label, callback] of [['Tutup simulasi','onClose'],['Simulasi pending','onPending'],['Simulasi berhasil','onSuccess'],['Simulasi gagal','onError']]) {
            const button = document.createElement('button'); button.textContent = label;
            button.onclick = () => { dialog.remove(); callbacks[callback](); };
            dialog.appendChild(button);
          }
          document.body.appendChild(dialog);
        }
      };
    ` });
  });
  await page.route("http://localhost:8000/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization,Content-Type", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const json = (data: object, status = 200) => route.fulfill({ status, headers, json: data });
    if (state.sessionExpired) return json({ message: "Unauthenticated." }, 401);
    if (path === "/api/pelanggan/pesanan/123") {
      if (state.forbidden) return json({ message: "Pesanan tidak ditemukan" }, 404);
      return json({ data: {
        id_pesanan: 123, kode_pesanan: "ORD-TEST-123", status: "menunggu_pembayaran",
        tanggal_pesanan: "2026-12-25", jam_pesanan: "10:00", user: { nama_pengguna: "Pelanggan Tes" },
        layanan: { nama_layanan: "Nail Art", kategori_layanan: "nail_art" },
        detail_nail_art: { bagian_kuku: "Tangan", catatan: "Desain sederhana" },
        pembayaran: state.manual ? { payment_provider: "manual", status_verifikasi: "menunggu_verifikasi" } : null,
      } });
    }
    if (path.endsWith("/123/status")) {
      return state.payment ? json({ data: state.payment }) : json({ message: "Pembayaran Midtrans belum dibuat." }, 404);
    }
    if (path.endsWith("/pembayaran/snap")) {
      expect(route.request().postDataJSON()).toEqual({ id_pesanan: 123 });
      expect(route.request().headers().authorization).toBe("Bearer test-session");
      state.checkoutCalls++;
      state.payment ??= { ...initialPayment };
      return json({ data: state.payment });
    }
    if (path.endsWith("/123/retry")) {
      state.retryCalls++;
      state.payment = { ...initialPayment, midtrans_order_id: "DP-TEST-2", snap_token: "snap-test-2" };
      return json({ data: state.payment });
    }
    return json({ message: "API tidak ditemukan" }, 404);
  });
  return state;
}

test("bayar tanpa upload bukti, tutup popup, lalu lanjutkan checkout yang sama", async ({ page }) => {
  const state = await setup(page);
  await page.goto("/page/pemesanan/pembayaran?id=123");
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await expect(page.getByText("Rp50.000", { exact: true })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("pembayaran-desktop.png") });
  await page.getByRole("button", { name: "Bayar Sekarang" }).click();
  await expect(page.getByRole("dialog", { name: "Simulasi Snap" })).toBeVisible();
  await page.getByRole("button", { name: "Tutup simulasi" }).click();
  await expect(page.getByRole("button", { name: "Lanjutkan Pembayaran" })).toBeEnabled();
  await page.getByRole("button", { name: "Lanjutkan Pembayaran" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(state.checkoutCalls).toBe(2);
  expect(state.payment?.midtrans_order_id).toBe("DP-TEST-1");
});

test("pending menampilkan status dan dapat dilanjutkan", async ({ page }) => {
  const state = await setup(page);
  await page.goto("/page/pemesanan/pembayaran?id=123");
  await page.getByRole("button", { name: "Bayar Sekarang" }).click();
  state.payment = { ...initialPayment, transaction_status: "pending", payment_type: "bank_transfer" };
  await page.getByRole("button", { name: "Simulasi pending" }).click();
  await expect(page.getByText("Menunggu pembayaran", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cek Status Pembayaran" })).toBeEnabled();
  await expect(page).toHaveURL(/pembayaran\?id=123/);
});

test("callback sukses tidak menganggap lunas sebelum backend memastikan", async ({ page }) => {
  await setup(page);
  await page.goto("/page/pemesanan/pembayaran?id=123");
  await page.getByRole("button", { name: "Bayar Sekarang" }).click();
  await page.getByRole("button", { name: "Simulasi berhasil" }).click();
  await expect(page.getByRole("button", { name: "Lanjutkan Pembayaran" })).toBeEnabled();
  await expect(page).toHaveURL(/pembayaran\?id=123/);
  await expect(page.getByRole("heading", { name: "Pembayaran DP Berhasil" })).toHaveCount(0);
});

test("konfirmasi backend mengarah ke halaman berhasil yang diperiksa ulang", async ({ page }) => {
  const state = await setup(page);
  await page.goto("/page/pemesanan/pembayaran?id=123");
  await page.getByRole("button", { name: "Bayar Sekarang" }).click();
  state.payment = { ...initialPayment, transaction_status: "settlement", is_paid: true, status_pesanan: "terjadwal", snap_token: null };
  await page.getByRole("button", { name: "Simulasi berhasil" }).click();
  await expect(page).toHaveURL(/notif_berhasil\?id=123/);
  await expect(page.getByRole("heading", { name: "Pembayaran DP Berhasil" })).toBeVisible();
  await expect(page.getByText("DP Rp50.000 sudah diterima dan dikonfirmasi otomatis.")).toBeVisible();
});

test("transaksi kedaluwarsa menggunakan endpoint retry", async ({ page }) => {
  const state = await setup(page);
  state.payment = { ...initialPayment, transaction_status: "expire", can_retry: true, snap_token: null };
  await page.goto("/page/pemesanan/pembayaran?id=123");
  await page.getByRole("button", { name: "Coba Bayar Lagi" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(state.retryCalls).toBe(1);
  expect(state.checkoutCalls).toBe(0);
});

test("callback gagal menampilkan opsi mencoba kembali", async ({ page }) => {
  const state = await setup(page);
  await page.goto("/page/pemesanan/pembayaran?id=123");
  await page.getByRole("button", { name: "Bayar Sekarang" }).click();
  state.payment = { ...initialPayment, transaction_status: "deny", can_retry: true, snap_token: null };
  await page.getByRole("button", { name: "Simulasi gagal" }).click();
  await expect(page.getByText("Pembayaran ditolak", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Coba Bayar Lagi" })).toBeEnabled();
});

test("URL konfirmasi tidak bisa menyatakan berhasil dengan parameter buatan", async ({ page }) => {
  await setup(page);
  await page.goto("/page/pemesanan/notif_berhasil?id=123&transaction_status=settlement");
  await expect(page.getByRole("heading", { name: "Pembayaran belum dikonfirmasi" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pembayaran DP Berhasil" })).toHaveCount(0);
});

test("pesanan tidak dimiliki tidak menawarkan pembayaran", async ({ page }) => {
  const state = await setup(page); state.forbidden = true;
  await page.goto("/page/pemesanan/pembayaran?id=123");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Pesanan tidak ditemukan");
  await expect(page.getByRole("button", { name: "Bayar Sekarang" })).toHaveCount(0);
});

test("gagal memuat Snap menampilkan pesan dan menonaktifkan tombol bayar", async ({ page }) => {
  const state = await setup(page); state.scriptFails = true;
  await page.goto("/page/pemesanan/pembayaran?id=123");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Layanan pembayaran belum dapat dimuat");
  await expect(page.getByRole("button", { name: "Bayar Sekarang" })).toBeDisabled();
});

test("riwayat manual tidak membuat transaksi Midtrans baru", async ({ page }) => {
  const state = await setup(page); state.manual = true;
  await page.goto("/page/pemesanan/pembayaran?id=123");
  await expect(page.getByText("Pembayaran sudah tercatat", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Bayar Sekarang" })).toHaveCount(0);
  expect(state.checkoutCalls).toBe(0);
});

test("tampilan mobile tidak melebar keluar layar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await page.goto("/page/pemesanan/pembayaran?id=123");
  await expect(page.getByRole("button", { name: "Bayar Sekarang" })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("pembayaran-mobile.png") });
});

test("ID kosong tidak menawarkan pembayaran", async ({ page }) => {
  await setup(page);
  await page.goto("/page/pemesanan/pembayaran");
  await expect(page.getByRole("heading", { name: "Pesanan tidak ditemukan" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Bayar Sekarang" })).toHaveCount(0);
});

test("klik berulang saat checkout dibuat hanya mengirim satu request", async ({ page }) => {
  const state = await setup(page);
  await page.goto("/page/pemesanan/pembayaran?id=123");
  const button = page.getByRole("button", { name: "Bayar Sekarang" });
  await expect(button).toBeEnabled();
  await button.evaluate((element: HTMLButtonElement) => { element.click(); element.click(); });
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(state.checkoutCalls).toBe(1);
});

test("sesi yang berakhir tidak membuka popup pembayaran", async ({ page }) => {
  const state = await setup(page);
  await page.goto("/page/pemesanan/pembayaran?id=123");
  const button = page.getByRole("button", { name: "Bayar Sekarang" });
  await expect(button).toBeEnabled();
  state.sessionExpired = true;
  await button.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Sesi login berakhir");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
