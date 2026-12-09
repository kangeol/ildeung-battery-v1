import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import crypto from "node:crypto";
import {
  APPROVED_SMARTSTORE_URLS,
  approvedSmartStoreUrl,
  bindSmartStoreLinks,
  isNaverHandoffContext,
  naverAndroidInAppBrowserIntent,
  naverInAppBrowserUrl,
  openSmartStoreFromClick
} from "../js/smart-consult-store-open.js";

const root = process.cwd();
const urlPattern = /https:\/\/(?:smartstore\.naver\.com\/battery1(?:\/products\/\d+)?|mkt\.shopping\.naver\.com\/link\/[a-zA-Z0-9]+)/g;
const urlCounts = new Map();
const pinnedLines = execFileSync("git", ["grep", "-n", "-o", "-I", "-E", "https://(smartstore\\.naver\\.com/battery1(/products/[0-9]+)?|mkt\\.shopping\\.naver\\.com/link/[a-zA-Z0-9]+)", "HEAD", "--", "*.html"], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }).trim().split(/\r?\n/);
const pinnedByPath = new Map();
const launcherPaths = new Set(execFileSync("git", ["grep", "-l", "smart-consult-launcher\\.js", "HEAD", "--", "*.html"], { encoding: "utf8" }).trim().split(/\r?\n/).map(row => row.replace(/^HEAD:/, "")));
for (const line of pinnedLines) {
  const match = line.match(/^HEAD:(.*?):\d+:(https:\/\/(?:smartstore\.naver\.com\/battery1(?:\/products\/\d+)?|mkt\.shopping\.naver\.com\/link\/[a-zA-Z0-9]+))$/);
  assert.ok(match, `Unexpected git grep ledger row: ${line}`);
  const [, path, url] = match;
  const urls = pinnedByPath.get(path) || [];
  urls.push(url);
  pinnedByPath.set(path, urls);
}
let htmlLinkCount = 0;
for (const [path, urls] of pinnedByPath) {
  htmlLinkCount += urls.length;
  assert.ok(launcherPaths.has(path), `${path} must load the shared purchase-link handler`);
  const after = fs.readFileSync(path, "utf8");
  assert.deepEqual(after.match(urlPattern) || [], urls, `SmartStore destinations/order changed in ${path}`);
  for (const url of urls) urlCounts.set(url, (urlCounts.get(url) || 0) + 1);
}
const expectedUrls = [
  "https://smartstore.naver.com/battery1",
  "https://smartstore.naver.com/battery1/products/414050800",
  "https://smartstore.naver.com/battery1/products/575288571",
  "https://mkt.shopping.naver.com/link/6b189bc879262a3b6db7f9c5",
  "https://mkt.shopping.naver.com/link/6b189bc879262a3b6db7f9c4"
];
assert.deepEqual([...urlCounts.keys()].sort(), [...expectedUrls].sort());
assert.deepEqual([...APPROVED_SMARTSTORE_URLS].sort(), [...expectedUrls].sort());
const ledger = [...urlCounts].sort(([a], [b]) => a.localeCompare(b)).map(([url, count]) => `${url}\t${count}`).join("\n") + "\n";
const ledgerSha256 = crypto.createHash("sha256").update(ledger).digest("hex");

const homepage = fs.readFileSync("index.html", "utf8");
assert.deepEqual([...homepage.matchAll(/class="quick-link-card" href="([^"]+)"/g)].map(match => match[1]), expectedUrls.slice(3));
for (const url of expectedUrls.slice(3)) {
  assert.equal(urlCounts.get(url), 1, "marketing links are limited to their respective homepage buttons");
  assert.equal(approvedSmartStoreUrl(url), url);
  assert.equal(approvedSmartStoreUrl(url + "?test=1"), null);
  assert.ok(naverAndroidInAppBrowserIntent(url).endsWith(encodeURIComponent(url) + ";end"));
  assert.equal(new URL(naverInAppBrowserUrl(url)).searchParams.get("url"), url);
}
assert.equal(approvedSmartStoreUrl("https://mkt.shopping.naver.com/link/not-approved"), null);

const din = expectedUrls[1];
assert.equal(approvedSmartStoreUrl(din), din);
for (const invalid of [
  "javascript:alert(1)", "data:text/html,hello", "https://example.com/",
  "https://smartstore.naver.com.evil.test/battery1", "https://user@smartstore.naver.com/battery1",
  `${din}?redirect=https://example.com`, `${din}#fragment`, "https://smartstore.naver.com/battery1/products/999"
]) assert.equal(approvedSmartStoreUrl(invalid), null, invalid);
for (const invalid of ["javascript:alert(1)", "data:text/html,hello", "https://example.com/"]) {
  assert.equal(naverAndroidInAppBrowserIntent(invalid), null, `unsafe Android intent target: ${invalid}`);
}

const invocation = naverInAppBrowserUrl(din);
assert.equal(invocation, `naversearchapp://inappbrowser?url=${encodeURIComponent(din)}&target=new&version=6`);
assert.equal(decodeURIComponent(new URL(invocation).searchParams.get("url")), din);
const androidInvocation = naverAndroidInAppBrowserIntent(din);
assert.equal(androidInvocation, `intent://inappbrowser?url=${encodeURIComponent(din)}&target=new&version=6#Intent;scheme=naversearchapp;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.nhn.android.search;S.browser_fallback_url=${encodeURIComponent(din)};end`);
assert.ok(androidInvocation.includes("package=com.nhn.android.search;"));
assert.ok(androidInvocation.endsWith(`S.browser_fallback_url=${encodeURIComponent(din)};end`));
const agm70 = expectedUrls[2];
const agm70Intent = naverAndroidInAppBrowserIntent(agm70);
assert.ok(agm70Intent.includes(`url=${encodeURIComponent(agm70)}&target=new`));
assert.ok(agm70Intent.endsWith(`S.browser_fallback_url=${encodeURIComponent(agm70)};end`));
assert.equal(isNaverHandoffContext("Mozilla/5.0 (Linux; Android 14)"), true);
assert.equal(isNaverHandoffContext("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"), true);
assert.equal(isNaverHandoffContext("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), false);
assert.equal(isNaverHandoffContext("Mozilla/5.0 (Linux; Android 14) NAVER(inapp; search; 2300)"), false);

function harness({ hidden = false } = {}) {
  const calls = [], docListeners = new Map(), winListeners = new Map();
  let timerCallback = null, cleared = false;
  const document = {
    hidden,
    addEventListener: (name, fn) => docListeners.set(name, fn),
    removeEventListener: name => docListeners.delete(name)
  };
  const window = {
    addEventListener: (name, fn) => winListeners.set(name, fn),
    removeEventListener: name => winListeners.delete(name)
  };
  const location = { assign: value => calls.push(value) };
  const env = {
    userAgent: "Android",
    document, window, location,
    setTimeout: fn => { timerCallback = fn; return 1; },
    clearTimeout: () => { cleared = true; }
  };
  return { calls, docListeners, winListeners, env, timer: () => timerCallback?.(), cleared: () => cleared };
}
const desktop = harness();
desktop.env.userAgent = "Windows NT 10.0";
assert.equal(openSmartStoreFromClick(din, desktop.env), false, "desktop keeps native HTTPS anchor behavior");
assert.deepEqual(desktop.calls, []);

const mobile = harness();
assert.equal(openSmartStoreFromClick(din, mobile.env), true);
assert.deepEqual(mobile.calls, [androidInvocation], "Android invokes only the package-targeted Naver app");
mobile.timer();
assert.deepEqual(mobile.calls, [androidInvocation, din], "unavailable app falls back to exact HTTPS in same tab");
assert.equal(mobile.cleared(), true);

const handedOff = harness();
openSmartStoreFromClick(din, handedOff.env);
handedOff.env.document.hidden = true;
handedOff.docListeners.get("visibilitychange")();
handedOff.timer();
assert.deepEqual(handedOff.calls, [androidInvocation], "successful Android app handoff does not perform a second navigation");

const ios = harness();
ios.env.userAgent = "iPhone";
assert.equal(openSmartStoreFromClick(din, ios.env), true);
assert.deepEqual(ios.calls, [invocation], "unsupported iOS context retains the existing Naver URL scheme");

const failedLaunch = harness();
failedLaunch.env.location.assign = value => {
  failedLaunch.calls.push(value);
  if (value.startsWith("intent:")) throw new Error("unsupported Android intent");
};
assert.equal(openSmartStoreFromClick(din, failedLaunch.env), true);
assert.deepEqual(failedLaunch.calls, [androidInvocation, din], "synchronous intent failure falls back to the exact HTTPS destination");

const unsupported = harness({ hidden: true });
unsupported.env.document.hidden = false;
unsupported.env.userAgent = "iPhone NAVER(inapp)";
assert.equal(openSmartStoreFromClick(din, unsupported.env), false, "Naver's own webview is left on exact HTTPS behavior");

let clickListener, prevented = false;
const anchor = { getAttribute: name => name === "href" ? din : null };
const documentObject = { addEventListener: (_name, callback, capture) => { clickListener = callback; assert.equal(capture, true); } };
bindSmartStoreLinks(documentObject, { userAgent: "Windows NT 10.0" });
clickListener({ defaultPrevented: false, button: 0, target: { closest: () => anchor }, preventDefault: () => { prevented = true; } });
assert.equal(prevented, false, "desktop native link remains unchanged");
clickListener({ defaultPrevented: false, button: 0, target: { closest: () => ({ getAttribute: () => "javascript:alert(1)" }) }, preventDefault: () => { prevented = true; } });
assert.equal(prevented, true, "unsafe purchase-button destination is blocked");
let mobileClick, mobilePrevented = false;
const mobileDocument = { ...mobile.env.document, addEventListener: (name, callback) => { if (name === "click") mobileClick = callback; } };
bindSmartStoreLinks(mobileDocument, { ...mobile.env, document: mobileDocument });
mobileClick({ defaultPrevented: false, button: 0, target: { closest: () => anchor }, preventDefault: () => { mobilePrevented = true; } });
assert.equal(mobilePrevented, true, "mobile browser click is intercepted once for app handoff");

console.log(JSON.stringify({ status: "PASS", mappedUrls: [...urlCounts], mappedUrlReferences: htmlLinkCount, ledgerSha256, androidIntent: androidInvocation, iosScheme: invocation, fallback: din, securityCases: 9, scenarios: 10 }, null, 2));
