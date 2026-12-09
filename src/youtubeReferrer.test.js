import assert from "node:assert/strict";
import test from "node:test";
import { identifyYouTubeEmbeds } from "../electron/youtube.cjs";

const desktopUrl = "file:///C:/Aurora/resources/app.asar/dist/index.html";

function createRequestListener(pageUrl = desktopUrl) {
  let listener;
  identifyYouTubeEmbeds({
    id: 5,
    isDestroyed: () => false,
    getURL: () => pageUrl,
    session: { webRequest: { onBeforeSendHeaders(filter, handler) {
      assert.deepEqual(filter.urls, [
        "https://www.youtube-nocookie.com/embed/*",
        "https://www.youtube.com/embed/*",
      ]);
      listener = handler;
    } } },
  }, desktopUrl);

  return (overrides = {}) => {
    let response;
    listener({ webContentsId: 5, resourceType: "subFrame", requestHeaders: {}, ...overrides },
      (result) => { response = result; });
    return response;
  };
}

test("identifies packaged YouTube embeds and preserves existing headers", () => {
  const send = createRequestListener();
  const identity = "https://com.natasharemoto.aurora/";
  assert.deepEqual(send({ requestHeaders: { Accept: "text/html" } }),
    { requestHeaders: { Accept: "text/html", Referer: identity } });
  assert.deepEqual(send({ requestHeaders: { referer: "" } }),
    { requestHeaders: { referer: identity } });
  assert.deepEqual(send({ requestHeaders: { referer: "https://example.com/" } }), {});
});

test("only applies the identity to subframes in Aurora's packaged dashboard", () => {
  const send = createRequestListener();
  assert.deepEqual(send({ webContentsId: 10 }), {});
  assert.deepEqual(send({ resourceType: "mainFrame" }), {});
  assert.deepEqual(send({ resourceType: "xhr" }), {});
  assert.deepEqual(createRequestListener("https://www.youtube.com/")(), {});
});
