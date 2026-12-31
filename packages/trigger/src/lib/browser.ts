import { chromium, type Browser, type Page, type BrowserContext } from "playwright";
import type { PlaywrightAction } from "./ai";

const STEP_TIMEOUT = 30_000;

export async function launchBrowser(): Promise<{
  browser: Browser;
  context: BrowserContext;
  page: Page;
}> {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: "/tmp/recordings", size: { width: 1280, height: 720 } },
  });
  const page = await context.newPage();
  return { browser, context, page };
}

export async function executeAction(
  page: Page,
  action: PlaywrightAction,
): Promise<string> {
  const timeout = action.timeout || STEP_TIMEOUT;

  switch (action.type) {
    case "goto":
      await page.goto(action.url!, { timeout, waitUntil: "domcontentloaded" });
      return `Navigated to ${action.url}`;

    case "click":
      await page.locator(action.selector!).click({ timeout });
      return `Clicked ${action.selector}`;

    case "fill":
      await page.locator(action.selector!).fill(action.value!, { timeout });
      return `Filled ${action.selector} with "${action.value}"`;

    case "wait":
      await page.locator(action.selector!).waitFor({ timeout, state: "visible" });
      return `Waited for ${action.selector}`;

    case "press":
      await page.keyboard.press(action.key!);
      return `Pressed ${action.key}`;

    case "scroll":
      if (action.selector === "window") {
        await page.evaluate(() => window.scrollBy(0, 500));
      } else {
        await page.locator(action.selector!).scrollIntoViewIfNeeded();
      }
      return `Scrolled ${action.selector || "window"}`;

    case "hover":
      await page.locator(action.selector!).hover({ timeout });
      return `Hovered ${action.selector}`;

    case "select":
      await page.locator(action.selector!).selectOption(action.value!, { timeout });
      return `Selected "${action.value}" in ${action.selector}`;

    case "assert":
      return "Assert (handled separately)";

    case "screenshot":
      return "Screenshot (handled by runner)";

    default:
      return `Unknown action: ${action.type}`;
  }
}

export async function runAssertion(
  page: Page,
  assertion: { type: string; value: string; selector?: string },
): Promise<{ passed: boolean; error?: string }> {
  const timeout = 10_000;

  // Wait briefly for the page to settle after actions
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await page.waitForTimeout(1000);

  try {
    switch (assertion.type) {
      case "visible":
        await page.locator(assertion.selector || assertion.value).waitFor({
          state: "visible",
          timeout,
        });
        return { passed: true };

      case "text_contains":
        if (assertion.selector) {
          // Try selector-based check first, fall back to full page body
          try {
            const el = page.locator(assertion.selector);
            const count = await el.count();
            if (count > 0) {
              const text = await el.textContent({ timeout: 5000 });
              if (text?.includes(assertion.value)) {
                return { passed: true };
              }
            }
          } catch {
            // Selector failed — fall through to full-page check
          }
          // Fallback: check full page body text
          try {
            await page.waitForFunction(
              (text: string) => document.body.innerText.includes(text),
              assertion.value,
              { timeout },
            );
            return { passed: true };
          } catch {
            return { passed: false, error: `Text "${assertion.value}" not found on page` };
          }
        } else {
          await page.waitForFunction(
            (text: string) => document.body.innerText.includes(text),
            assertion.value,
            { timeout },
          );
        }
        return { passed: true };

      case "url_contains":
        if (!page.url().includes(assertion.value)) {
          try {
            await page.waitForURL(`**/*${assertion.value}*`, { timeout: 5000 });
          } catch {
            return { passed: false, error: `URL "${page.url()}" does not contain "${assertion.value}"` };
          }
        }
        return { passed: true };

      case "element_exists": {
        const count = await page.locator(assertion.value).count();
        if (count === 0) {
          return { passed: false, error: `Element "${assertion.value}" not found` };
        }
        return { passed: true };
      }

      default:
        return { passed: true };
    }
  } catch (error) {
    return {
      passed: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function getPageSnapshot(page: Page): Promise<string> {
  const snapshot = await page.locator("body").ariaSnapshot();
  return snapshot;
}

export async function takeScreenshot(page: Page): Promise<Buffer> {
  return await page.screenshot({ fullPage: false }) as Buffer;
}
