import { test as base, expect } from "@playwright/test";

export const test = base.extend<{ isolatedEnvironment: void }>({
  isolatedEnvironment: [async ({ request }, run) => {
    const health = await request.get("http://127.0.0.1:8010/__e2e/health");
    expect(await health.json()).toMatchObject({ environment: "testing", isolated_database: true, whatsapp: false });
    await run();
  }, { auto: true }],
  context: async ({ context }, run, testInfo) => {
    const failures: { url: string; error: string | undefined }[] = [];
    context.on("requestfailed", (request) => {
      const url = new URL(request.url());
      failures.push({ url: url.origin + url.pathname, error: request.failure()?.errorText });
    });
    // Blokir akses server data asli jika ada URL hardcoded yang muncul kembali.
    await context.route(/^http:\/\/(localhost|127\.0\.0\.1):8000\//, (route) => route.abort("blockedbyclient"));
    await run(context);
    if (failures.length) await testInfo.attach("kegagalan-jaringan", { body: JSON.stringify(failures, null, 2), contentType: "application/json" });
  },
});
