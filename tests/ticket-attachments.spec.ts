import { expect, test, type Page, type Request, type Route } from "@playwright/test";

/*
 * Booking ticket attachments in the API build (port 4176) against MOCKED replies. No ticket is
 * created and no file leaves the machine.
 */
const APP = "http://127.0.0.1:4176";
const COMPANY = "8f14e45f-ceea-467a-9575-3c4b1f0b5c1a";
const BOOKING = "b0000000-0000-4000-8000-000000000002";
const TICKET = "047ba300-68f6-4b71-9e97-fc346525cdb0";
const ATTACHMENT_PATH = `/api/v1/b2b/tickets/${TICKET}/attachment`;
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, X-Locale, Idempotency-Key", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const profile = { message: "ok", data: { user: { id: 7, name: "Laila Hassan", email: "laila@example.com" }, company: { id: COMPANY, name: "Nile Gate Tours", status: "approved" }, membership: { role_code: "company_admin", status: "active" } } };
const booking = { booking_id: BOOKING, booking_no: "HTL-TEST0000000002", order_no: "ORD-TEST0000000002", service_type: "hotel", status: "confirmed", currency: "USD", customer_total: "118.55", check_in: "2030-12-06", check_out: "2030-12-09", rooms_count: 1, confirmed_at: "2030-11-20T10:00:00+00:00", created_at: "2030-11-20T10:00:00+00:00", updated_at: "2030-11-20T10:00:00+00:00", guests: [] };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpBhQAAAABJRU5ErkJggg==", "base64");
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
const MAX = 5 * 1024 * 1024;
const fileOf = (name: string, mimeType: string, buffer: Buffer = PNG) => ({ name, mimeType, buffer });
const attachment = (mime_type = "image/png", url = ATTACHMENT_PATH) => ({ filename: mime_type === "application/pdf" ? "ticket-attachment.pdf" : "ticket-attachment.png", mime_type, size_bytes: 2048, url });
const ticket = (file: unknown = null) => ({ id: TICKET, ticket_no: "TKT-TEST000000000001", booking_id: BOOKING, category: "room_issue", subject: "AC not working", status: "open", created_at: "2030-12-02T10:00:00Z", updated_at: "2030-12-02T11:00:00Z", attachment: file });
const messages = { current_page: 1, last_page: 1, total: 0, data: [] };

type Reply = { status?: number; json?: unknown } | "offline";
interface Mock { posts: Request[]; files: Request[]; replies: Request[] }

async function signedIn(page: Page, options: { post?: (attempt: number) => Reply; detail?: unknown; file?: (route: Route, url: URL) => Promise<void>; locale?: "en" | "ar" } = {}): Promise<Mock> {
  const mock: Mock = { posts: [], files: [], replies: [] };
  await page.addInitScript(({ companyId, locale }) => {
    if (!sessionStorage.getItem("royal-travel.b2b-session.v1")) sessionStorage.setItem("royal-travel.b2b-session.v1", JSON.stringify({ token: "12|mocked", expiresAt: Date.now() + 3_600_000, companyId }));
    localStorage.setItem("royal-vacation.locale", locale);
    // Every object URL the page makes and releases.
    const urls = { made: [] as string[], released: [] as string[] };
    (window as unknown as { __urls: typeof urls }).__urls = urls;
    const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (value) => { const url = create(value); urls.made.push(url); return url; };
    URL.revokeObjectURL = (url) => { urls.released.push(url); revoke(url); };
  }, { companyId: COMPANY, locale: options.locale ?? "en" });
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname === "127.0.0.1") return route.fallback();
    if (url.hostname !== "api.royal.test") return route.abort();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers: cors, json: body as object });
    if (url.pathname === "/api/v1/b2b/me") return json(profile);
    if (url.pathname === "/api/v1/b2b/tickets/categories") return json(["room_issue"]);
    if (url.pathname === `/api/v1/b2b/bookings/${BOOKING}`) return json({ data: booking });
    if (url.pathname === `/api/v1/b2b/bookings/${BOOKING}/tickets` && request.method() === "POST") {
      mock.posts.push(request);
      const reply = options.post?.(mock.posts.length) ?? { status: 201, json: ticket() };
      return reply === "offline" ? route.abort("connectionrefused") : json(reply.json ?? {}, reply.status ?? 200);
    }
    if (url.pathname === `/api/v1/b2b/tickets/${TICKET}/messages`) { mock.replies.push(request); return json({ status: "sent", message_id: "m1" }, 201); }
    if (url.pathname === ATTACHMENT_PATH) { mock.files.push(request); return options.file ? options.file(route, url) : json({}, 404); }
    if (url.pathname === `/api/v1/b2b/tickets/${TICKET}`) return json({ ticket: options.detail ?? ticket(), messages });
    return json({ locale: "en", direction: "ltr" });
  });
  return mock;
}

const serve = (type: string, body: Buffer) => (route: Route) => route.fulfill({ headers: { ...cors, "Content-Type": type }, body });
const form = (page: Page) => page.locator("[data-ticket-form]");
const input = (page: Page) => page.locator("[data-ticket-attachment] input[type=file]");
const submit = (page: Page) => form(page).locator("button[type=submit]");
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const urls = (page: Page) => page.evaluate(() => (window as unknown as { __urls: { made: string[]; released: string[] } }).__urls);

async function openForm(page: Page) {
  await page.goto(`${APP}/bookings/${BOOKING}/tickets/new`);
  await form(page).getByLabel("Issue category").selectOption("room_issue");
  await form(page).getByLabel("Subject", { exact: false }).fill("Room issue");
  await form(page).getByLabel("Description", { exact: false }).fill("Please review the attached photo.");
}
/** The multipart body with its random boundary removed, so two sends can be compared. */
const sentBody = (request: Request) => {
  const boundary = request.headers()["content-type"].split("boundary=")[1];
  return request.postDataBuffer()!.toString("latin1").replaceAll(boundary, "");
};

test.describe("ticket attachment: form (mocked API)", () => {
  test("without a file the request stays JSON", async ({ page }) => {
    const mock = await signedIn(page);
    await openForm(page);
    await submit(page).click();
    await expect(page).toHaveURL(`${APP}/tickets/${TICKET}`);
    expect(mock.posts).toHaveLength(1);
    expect(mock.posts[0].headers()["content-type"]).toBe("application/json");
    expect(mock.posts[0].postDataJSON()).toEqual({ category: "room_issue", subject: "Room issue", description: "Please review the attached photo." });
    expect(mock.posts[0].headers()["idempotency-key"]).toMatch(/^[A-Za-z0-9_-]{16,128}$/);
    await expect(page.locator("[data-ticket-file]")).toHaveCount(0);
  });

  for (const [name, type] of [["a.jpg", "image/jpeg"], ["a.png", "image/png"], ["a.webp", "image/webp"], ["a.pdf", "application/pdf"]]) {
    test(`${type} is sent as multipart with a browser boundary`, async ({ page }) => {
      const mock = await signedIn(page);
      await openForm(page);
      await input(page).setInputFiles(fileOf(name, type, type === "application/pdf" ? PDF : PNG));
      const selected = page.locator("[data-selected-file]");
      await expect(selected).toContainText(name);
      await expect(selected.locator("[data-pdf-indicator]")).toHaveCount(type === "application/pdf" ? 1 : 0);
      await expect(selected.locator("[data-attachment-preview]")).toHaveCount(type === "application/pdf" ? 0 : 1);
      await submit(page).click();
      await expect(page).toHaveURL(`${APP}/tickets/${TICKET}`);
      expect(mock.posts[0].headers()["content-type"]).toMatch(/^multipart\/form-data; boundary=/);
      const body = sentBody(mock.posts[0]);
      for (const part of ['name="category"', 'name="subject"', 'name="description"', `name="attachment"; filename="${name}"`, `Content-Type: ${type}`]) expect(body).toContain(part);
    });
  }

  test("type and size limits, replace and remove", async ({ page }) => {
    const mock = await signedIn(page);
    await openForm(page);
    const selected = page.locator("[data-selected-file]");
    const error = page.locator("[data-ticket-attachment] [role=alert]");
    await input(page).setInputFiles(fileOf("notes.txt", "text/plain"));
    await expect(error).toHaveText("Attach a JPG, PNG, WebP or PDF file.");
    await expect(selected).toHaveCount(0);
    await input(page).setInputFiles(fileOf("big.pdf", "application/pdf", Buffer.alloc(MAX + 1)));
    await expect(error).toHaveText("The file must be 5 MB or smaller.");
    await expect(selected).toHaveCount(0);
    await input(page).setInputFiles(fileOf("exact.pdf", "application/pdf", Buffer.alloc(MAX)));
    await expect(error).toHaveCount(0);
    await expect(selected).toContainText("exact.pdf");
    await expect(selected).toContainText("5 MB");
    // Replacing an image releases its preview.
    await input(page).setInputFiles(fileOf("first.png", "image/png"));
    await expect(selected.locator("[data-attachment-preview]")).toHaveAttribute("src", /^blob:/);
    const first = await selected.locator("[data-attachment-preview]").getAttribute("src");
    await input(page).setInputFiles(fileOf("second.png", "image/png"));
    await expect(selected).toContainText("second.png");
    expect((await urls(page)).released).toContain(first);
    await selected.getByRole("button", { name: "Remove selected file" }).click();
    await expect(selected).toHaveCount(0);
    await expect(input(page)).toBeFocused();
    const all = await urls(page);
    expect(all.made.filter((url) => !all.released.includes(url))).toEqual([]);
    expect(await page.evaluate(() => JSON.stringify(sessionStorage) + JSON.stringify(localStorage))).not.toContain("second.png");
    await submit(page).click();
    await expect(page).toHaveURL(`${APP}/tickets/${TICKET}`);
    expect(mock.posts[0].headers()["content-type"]).toBe("application/json");
  });

  test("one upload at a time, with an uploading state and no progress bar", async ({ page }) => {
    const mock = await signedIn(page);
    await openForm(page);
    await input(page).setInputFiles(fileOf("room.png", "image/png"));
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route(`**/bookings/${BOOKING}/tickets`, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      await held;
      return route.fallback();
    });
    await submit(page).dblclick();
    await expect(page.locator("[data-uploading]")).toBeVisible();
    await expect(submit(page)).toBeDisabled();
    await expect(input(page)).toBeDisabled();
    await expect(page.locator("progress, [role=progressbar]")).toHaveCount(0);
    release();
    await expect(page).toHaveURL(`${APP}/tickets/${TICKET}`);
    expect(mock.posts).toHaveLength(1);
  });

  test("an unanswered request is repeated exactly, and a replay (200) succeeds", async ({ page }) => {
    const mock = await signedIn(page, { post: (attempt) => attempt === 1 ? "offline" : attempt === 2 ? { status: 503 } : attempt === 3 ? { status: 429 } : { status: 200, json: ticket() } });
    await openForm(page);
    await input(page).setInputFiles(fileOf("room.png", "image/png"));
    await submit(page).click();
    const unresolved = page.locator("[data-ticket-unresolved]");
    await expect(unresolved).toBeVisible();
    await expect(form(page).locator("[data-ticket-failure=network]")).toBeVisible();
    // Nothing can be edited, so the retry can't differ.
    for (const control of [form(page).getByLabel("Subject", { exact: false }), form(page).getByLabel("Description", { exact: false }), form(page).getByLabel("Issue category"), input(page)]) await expect(control).toBeDisabled();
    await expect(form(page).getByLabel("Subject", { exact: false })).toHaveValue("Room issue");
    await expect(page.locator("[data-selected-file]")).toContainText("room.png");
    for (const failure of ["unavailable", "rate_limited"]) {
      await submit(page).click();
      await expect(form(page).locator(`[data-ticket-failure=${failure}]`)).toBeVisible();
      await expect(unresolved).toBeVisible();
    }
    await expect(submit(page)).toHaveText("Try again");
    await submit(page).click();
    await expect(page).toHaveURL(`${APP}/tickets/${TICKET}`);
    expect(mock.posts).toHaveLength(4);
    expect(new Set(mock.posts.map((post) => post.headers()["idempotency-key"])).size).toBe(1);
    expect(new Set(mock.posts.map(sentBody)).size).toBe(1);
    expect(await page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.includes("ticket")))).toEqual([]);
  });

  test("changing an unanswered request is an explicit choice and uses a new key", async ({ page }) => {
    const mock = await signedIn(page, { post: (attempt) => attempt === 1 ? "offline" : { status: 201, json: ticket() } });
    await openForm(page);
    await submit(page).click();
    await page.locator("[data-ticket-unresolved]").getByRole("button", { name: "Change the request" }).click();
    await form(page).getByLabel("Subject", { exact: false }).fill("Another subject");
    expect(mock.posts).toHaveLength(1);
    await submit(page).click();
    await expect(page).toHaveURL(`${APP}/tickets/${TICKET}`);
    expect(mock.posts[1].headers()["idempotency-key"]).not.toBe(mock.posts[0].headers()["idempotency-key"]);
  });

  test("leaving and returning keeps the same request; a reload says it was interrupted", async ({ page }) => {
    const mock = await signedIn(page, { post: (attempt) => attempt < 3 ? "offline" : { status: 201, json: ticket() } });
    await openForm(page);
    await input(page).setInputFiles(fileOf("room.png", "image/png"));
    await submit(page).click();
    await expect(page.locator("[data-ticket-unresolved]")).toBeVisible();
    await page.locator("[data-ticket-unresolved]").getByRole("link", { name: "View my tickets" }).click();
    await expect(page).toHaveURL(`${APP}/tickets`);
    await page.goBack();
    await expect(page.locator("[data-selected-file]")).toContainText("room.png");
    await submit(page).click();
    await expect(page.locator("[data-ticket-unresolved]")).toBeVisible();
    expect(mock.posts[1].headers()["idempotency-key"]).toBe(mock.posts[0].headers()["idempotency-key"]);
    expect(sentBody(mock.posts[1])).toBe(sentBody(mock.posts[0]));

    await page.reload();
    await expect(page.locator("[data-ticket-interrupted]")).toBeVisible();
    await expect(submit(page)).toBeDisabled();
    expect(mock.posts).toHaveLength(2);
    await page.getByRole("button", { name: "I checked, write a new ticket" }).click();
    await expect(submit(page)).toBeEnabled();
  });

  test("422, 413, 409 and 403 keep the form and the file and send nothing by themselves", async ({ page }) => {
    const replies: Reply[] = [{ status: 422, json: { errors: { attachment: ["bad"] } } }, { status: 413 }, { status: 409 }, { status: 403 }];
    const mock = await signedIn(page, { post: (attempt) => replies[attempt - 1] });
    await openForm(page);
    await input(page).setInputFiles(fileOf("room.png", "image/png"));
    const expected = [
      page.locator("[data-ticket-attachment] [role=alert]", { hasText: "This file wasn't accepted." }),
      page.locator("[data-ticket-attachment] [role=alert]", { hasText: "The attachment is too large." }),
      form(page).locator("[data-ticket-failure=conflict]"),
      form(page).locator("[data-ticket-failure=forbidden]"),
    ];
    for (const [index, message] of expected.entries()) {
      await submit(page).click();
      await expect(message).toBeVisible();
      await expect(page.locator("[data-ticket-unresolved]")).toHaveCount(0);
      await expect(form(page).getByLabel("Subject", { exact: false })).toHaveValue("Room issue");
      await expect(page.locator("[data-selected-file]")).toContainText("room.png");
      expect(mock.posts).toHaveLength(index + 1);
    }
  });

  test("an expired session (401) signs out as before", async ({ page }) => {
    await signedIn(page, { post: () => ({ status: 401 }) });
    await openForm(page);
    await submit(page).click();
    await expect(page).toHaveURL(/\/login/);
  });

  for (const [locale, width] of [["en", 390], ["ar", 390], ["ar", 768], ["en", 1440]] as const) {
    test(`${locale} ${width}px: the form with a long file name fits`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await signedIn(page, { locale });
      await page.goto(`${APP}/bookings/${BOOKING}/tickets/new`);
      await input(page).setInputFiles(fileOf(`${"very-long-file-name-".repeat(6)}.png`, "image/png"));
      await expect(page.locator("[data-selected-file]")).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
      if (locale === "ar") await expect(page.locator("[data-ticket-attachment]")).toContainText("استبدال الملف");
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }
});

test.describe("ticket attachment: details (mocked API)", () => {
  const open = async (page: Page) => page.goto(`${APP}/tickets/${TICKET}`);

  test("an image previews and downloads with the token, from the API origin, and is released", async ({ page }) => {
    const mock = await signedIn(page, { detail: ticket(attachment()), file: serve("image/png", PNG) });
    await open(page);
    const section = page.locator("[data-ticket-file]");
    await expect(section).toContainText("ticket-attachment.png");
    const preview = section.locator("[data-attachment-preview]");
    await expect(preview).toHaveAttribute("src", /^blob:/);
    expect(mock.files[0].url()).toBe(`https://api.royal.test${ATTACHMENT_PATH}`);
    expect(mock.files[0].headers()["authorization"]).toBe("Bearer 12|mocked");
    const [download] = await Promise.all([page.waitForEvent("download"), section.getByRole("button", { name: "Download" }).click()]);
    expect(download.suggestedFilename()).toBe("ticket-attachment.png");
    expect(mock.files.at(-1)!.url()).toBe(`https://api.royal.test${ATTACHMENT_PATH}?download=1`);
    const shown = await preview.getAttribute("src");
    await page.getByRole("link", { name: "Back to my tickets" }).click();
    await expect.poll(async () => { const all = await urls(page); return all.released.includes(shown!) && all.made.every((url) => all.released.includes(url)); }).toBe(true);
  });

  test("a PDF is only downloaded", async ({ page }) => {
    const mock = await signedIn(page, { detail: ticket(attachment("application/pdf")), file: serve("application/pdf", PDF) });
    await open(page);
    const section = page.locator("[data-ticket-file]");
    await expect(section.locator("[data-pdf-indicator]")).toBeVisible();
    await expect(section.locator("img, iframe, object")).toHaveCount(0);
    expect(mock.files).toHaveLength(0);
    const [download] = await Promise.all([page.waitForEvent("download"), section.getByRole("button", { name: "Download" }).click()]);
    expect(download.suggestedFilename()).toBe("ticket-attachment.pdf");
    expect(mock.files[0].headers()["authorization"]).toBe("Bearer 12|mocked");
  });

  for (const url of ["https://evil.example/file.png", "//evil.example/file.png", "http://api.royal.test/file.png"]) {
    test(`${url} is never requested`, async ({ page }) => {
      const others: string[] = [];
      page.on("request", (request) => { if (/evil\.example|^http:\/\/api\.royal\.test/.test(request.url())) others.push(request.url()); });
      await signedIn(page, { detail: ticket(attachment("image/png", url)) });
      await open(page);
      await expect(page.locator("[data-untrusted-attachment]")).toBeVisible();
      await expect(page.locator("[data-ticket-file] button")).toHaveCount(0);
      expect(others).toEqual([]);
    });
  }

  test("preview and download failures are explained and can be retried", async ({ page }) => {
    let fail = true;
    await signedIn(page, { detail: ticket(attachment()), file: (route) => fail ? route.fulfill({ status: 503, headers: cors, json: {} }) : serve("image/png", PNG)(route) });
    await open(page);
    await expect(page.locator("[data-preview-failed]")).toBeVisible();
    await page.locator("[data-ticket-file]").getByRole("button", { name: "Download" }).click();
    await expect(page.locator("[data-download-failed]")).toBeVisible();
    fail = false;
    await page.locator("[data-preview-failed]").getByRole("button", { name: "Retry" }).click();
    await expect(page.locator("[data-ticket-file] [data-attachment-preview]")).toHaveAttribute("src", /^blob:/);
  });

  test("no attachment shows no section, and replies stay JSON with a message only", async ({ page }) => {
    const mock = await signedIn(page);
    await open(page);
    await page.locator("[data-ticket-reply] textarea").fill("Any update?");
    await expect(page.locator("[data-ticket-file], [data-ticket-reply] input[type=file]")).toHaveCount(0);
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(page.getByText("Reply sent.")).toBeVisible();
    expect(mock.replies[0].postDataJSON()).toEqual({ message: "Any update?" });
  });

  test("Arabic on a phone: the attachment reads right to left and fits", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signedIn(page, { detail: ticket(attachment()), file: serve("image/png", PNG), locale: "ar" });
    await open(page);
    await expect(page.locator("[data-ticket-file]")).toContainText("المرفق");
    await expect(page.locator("[data-ticket-file]").getByRole("button", { name: "تنزيل" })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
});
