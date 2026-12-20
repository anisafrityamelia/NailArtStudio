import { expect, test, type BrowserContext, type Locator, type Page, type TestInfo } from "@playwright/test";

export const API = "http://127.0.0.1:8010/api";
export const PASSWORD = "E2e-Test-2026!";

export async function closeRecordedAdmin(context: BrowserContext, info: TestInfo) {
  const videos = context.pages().map((page) => page.video());
  await context.close();
  for (const [index, video] of videos.entries()) {
    if (video) await info.attach(`video-admin-${index + 1}`, { path: await video.path(), contentType: "video/webm" });
  }
}

export function field(container: Page | Locator, label: string) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return container.locator("label").filter({ hasText: new RegExp(`^\\s*${escaped}\\s*$`) }).first().locator("..").locator("input, textarea, select").first();
}

export async function saveForm(page: Page, endpoint: string, button = "Simpan") {
  const [result] = await Promise.all([
    page.waitForResponse((response) => response.url().includes(endpoint) && ["POST", "PUT", "DELETE"].includes(response.request().method())),
    page.getByRole("button", { name: button, exact: true }).last().click(),
  ]);
  expect(result.ok(), await result.text()).toBeTruthy();
}
export const image = { name: "contoh-e2e.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64") };

export function bookingDate(offset = 30) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return date.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
}

export async function login(page: Page, role: "admin" | "pelanggan" = "pelanggan") {
  await page.route(/^http:\/\/(localhost|127\.0\.0\.1):8000\//, (route) => route.abort("blockedbyclient"));
  await page.goto("/auth/login");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(`${role}@e2e.test`);
  await page.getByRole("textbox", { name: "Kata Sandi", exact: true }).fill(PASSWORD);
  const [response] = await Promise.all([
    page.waitForResponse((response) => response.url() === `${API}/login` && response.request().method() === "POST"),
    page.getByRole("button", { name: "Masuk", exact: true }).click(),
  ]);
  expect(response.ok()).toBeTruthy();
  await expect(page).toHaveURL(new RegExp(`/page/${role}/dasbor_`), { timeout: 60000 });
  await expect(page.getByRole("heading", { name: role === "admin" ? "Dasbor Admin" : "Dasbor Pelanggan", exact: true })).toBeVisible({ timeout: 60000 });
}

export async function logout(page: Page) {
  await page.getByRole("button", { name: "Opsi lainnya", exact: true }).click();
  await page.getByRole("button", { name: "Keluar", exact: true }).click();
  await expect(page).toHaveURL(/\/auth\/login/);
  expect(await page.evaluate(() => localStorage.getItem("token"))).toBeNull();
}

export async function authenticatedGet(page: Page, path: string) {
  const token = await page.evaluate(() => localStorage.getItem("token"));
  const response = await page.request.get(`${API}${path}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
  expect(response.ok(), `${path}: ${response.status()}`).toBeTruthy();
  return response.json();
}

export async function book(page: Page, category = "nail_art", offset = 30) {
  await page.goto(`/page/pemesanan/detail_layanan/${category}`);
  await page.getByRole("button", { name: /^Pesan / }).click();
  const form = page.locator("form");
  if (category !== "presson") {
    await form.locator('input[type="date"]').fill(bookingDate(offset));
    await form.getByRole("button", { name: "10:00", exact: true }).click();
  }
  if (category === "nail_art" || category === "remove") await form.getByRole("checkbox", { name: "Jari tangan", exact: true }).check();
  if (category === "waxing") await form.getByRole("checkbox", { name: "Ketiak", exact: true }).check();
  if (category === "presson") {
    await form.getByRole("radio", { name: "Ambil ke studio", exact: true }).check();
    for (const input of await form.locator('input[type="file"]').all()) await input.setInputFiles(image);
  }
  if (await form.locator("textarea").count()) await form.locator("textarea").last().fill(`Pengujian otomatis ${category}`);
  const [created] = await Promise.all([
    page.waitForResponse((response) => response.url().includes("/api/pelanggan/pesanan/") && response.request().method() === "POST"),
    form.getByRole("button", { name: category === "presson" ? "Pesan" : "Lanjut ke Pembayaran", exact: true }).click(),
  ]);
  expect(created.status(), await created.text()).toBe(201);
  const { data: order } = await created.json();
  await expect(page).toHaveURL(new RegExp(`/pembayaran\\?id=${order.id_pesanan}$`));
  return order as { id_pesanan: number; kode_pesanan: string };
}

export async function paySandbox(page: Page) {
  await expect(page.getByRole("button", { name: "Bayar Sekarang", exact: true })).toBeEnabled({ timeout: 60000 });
  await page.getByRole("button", { name: "Bayar Sekarang", exact: true }).click();
  const snap = page.frameLocator('iframe[src*="app.sandbox.midtrans.com"]');
  await test.step("Memilih Virtual Account BCA di popup Snap", async () => {
    await snap.getByText(/^Virtual account$/i).click({ timeout: 60000 });
    await test.info().attach("pilihan-bank-snap", { body: await snap.locator("body").innerText(), contentType: "text/plain" });
    await snap.locator('a[href$="/bank-transfer/bca-va"]').click({ timeout: 15000 });
  });
  // UI Snap dan simulator asli, tidak ada respons API pembayaran yang diganti.
  const pay = snap.getByText(/^(Bayar sekarang|Pay now|Bayar|Pay)$/i).first();
  if (await pay.isVisible({ timeout: 5000 }).catch(() => false)) await pay.click();
  await expect(snap.locator("body")).toContainText(/virtual account|nomor rekening/i, { timeout: 30000 });
  const vaPattern = /Nomor virtual account\s+(\d{8,30})/i;
  await expect.poll(async () => await snap.locator("body").innerText(), { timeout: 30000 }).toMatch(vaPattern);
  const va = await snap.locator("body").innerText();
  const number = va.match(vaPattern)?.[1];
  expect(number, `Nomor VA tidak ditemukan pada Snap: ${va}`).toBeTruthy();
  const simulator = await page.context().newPage();
  await simulator.goto("https://simulator.sandbox.midtrans.com/bca/va/index");
  await simulator.getByRole("textbox").first().fill(number!);
  await simulator.getByRole("button", { name: /inquire/i }).click();
  await simulator.getByRole("button", { name: /pay/i, exact: true }).click();
  await expect(simulator.locator("body")).toContainText(/success/i, { timeout: 30000 });
  await simulator.close();
  await expect(page).toHaveURL(/\/notif_berhasil\?/, { timeout: 60000 });
}

export async function manageOrder(page: Page, code: string, status: string, price?: string) {
  await page.goto("/page/admin/pesanan/pesanan_aktif");
  await page.getByRole("button", { name: `Kelola pesanan ${code}`, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Harga Final dan Status Pesanan" });
  if (price !== undefined) await dialog.getByLabel("Harga Final", { exact: true }).fill(price);
  await dialog.getByRole("radio", { name: status, exact: true }).check();
  const [response] = await Promise.all([
    page.waitForResponse((response) => response.url().includes("/status-aktif") && response.request().method() === "PUT"),
    dialog.getByRole("button", { name: "Simpan", exact: true }).click(),
  ]);
  expect(response.ok()).toBeTruthy();
  await expect(dialog).toHaveCount(0);
}
