import test from "node:test";
import assert from "node:assert/strict";
import { captureTelegramMiniAppLaunch, notifyTelegramMiniAppReady } from "./src/lib/telegramMiniAppLaunch.ts";

const raw = "auth_date=1797910000&user=%7B%22id%22%3A1001%7D&hash=synthetic";
const hash = (proof = raw) => `#tgWebAppData=${encodeURIComponent(proof)}&tgWebAppVersion=8.0&tgWebAppPlatform=android`;
function fixture(href, { embedded = false, sdk, ready, native = false } = {}) {
  const changes = [];
  const w = {
    location: { href },
    history: {
      state: { keep: true },
      replaceState(state, title, url) { changes.push({ state,title,url }); w.location.href = String(url); },
    },
    Telegram: sdk === undefined && ready === undefined ? undefined : { WebApp: { initData: sdk, ready } },
    TelegramWebviewProxy: native ? { postEvent() {} } : undefined,
    parent: null,
  };
  w.parent = embedded ? {} : w;
  return { w, changes };
}

test("signed-data SDK value is passed raw only in memory; normal route state is preserved", () => {
  const { w,changes } = fixture(`https://neriva.test/app/?view=tutor${hash()}&section=one%20two`, { sdk: raw });
  assert.equal(captureTelegramMiniAppLaunch(w), raw);
  assert.deepEqual(changes, [{ state: { keep:true }, title:"", url:"https://neriva.test/app/?view=tutor#section=one%20two" }]);
});

test("Telegram hash fallback requires both markers and embedded or native context", () => {
  for (const options of [{ embedded: true }, { native:true }]) {
    const { w }=fixture(`https://neriva.test/app/${hash()}`,options);
    assert.equal(captureTelegramMiniAppLaunch(w),raw);
    assert.equal(w.location.href,"https://neriva.test/app/");
    assert.equal(captureTelegramMiniAppLaunch(w),null);
  }
  for (const options of [{}, { embedded:true }]) {
    const href = options.embedded ? `https://neriva.test/app/#tgWebAppData=${encodeURIComponent(raw)}` : `https://neriva.test/app/${hash()}`;
    const {w}=fixture(href,options);
    assert.equal(captureTelegramMiniAppLaunch(w),null);
    assert.equal(w.location.href,"https://neriva.test/app/");
  }
});

test("duplicate or conflicting launch parameters fail closed and sensitive data is removed",()=>{
  const cases=[
    fixture(`https://neriva.test/app/${hash()}&tgWebAppData=${encodeURIComponent(raw)}`,{embedded:true}),
    fixture(`https://neriva.test/app/${hash("other")}`,{sdk:raw}),
    fixture(`https://neriva.test/app/?tgWebAppData=${encodeURIComponent(raw)}&view=dashboard#ordinary`,{sdk:raw}),
  ];
  for(const {w} of cases){
    assert.equal(captureTelegramMiniAppLaunch(w),null);
    assert.ok(!w.location.href.includes("tgWebAppData"));
  }
});

test("oversized launch is rejected and stripped",()=>{
  const {w} = fixture(`https://neriva.test/app/${hash("x".repeat(16385))}`,{embedded:true});
  assert.equal(captureTelegramMiniAppLaunch(w),null);
  assert.equal(w.location.href,"https://neriva.test/app/");
});

test("ordinary browser with unrelated anchor does not change history or call Telegram",()=>{
  const {w,changes}=fixture("https://neriva.test/app/?view=profile#intro");
  assert.equal(captureTelegramMiniAppLaunch(w),null);
  assert.equal(changes.length,0);
  assert.doesNotThrow(()=>notifyTelegramMiniAppReady(w));
});

test("optional ready uses Telegram receiver and handles a failing bridge without logging",()=>{
  let called=0;
  const {w}=fixture("https://neriva.test/app/",{ready(){ assert.equal(this,w.Telegram.WebApp);called++; }});
  notifyTelegramMiniAppReady(w);
  assert.equal(called,1);
  w.Telegram.WebApp.ready=()=>{throw new Error("synthetic bridge failure")};
  assert.doesNotThrow(()=>notifyTelegramMiniAppReady(w));
});
