const embedUrls = [
  "https://www.youtube-nocookie.com/embed/*",
  "https://www.youtube.com/embed/*",
];

// Windows registers Aurora under this ID when it is installed.
const appReferrer = "https://com.natasharemoto.aurora/";

function identifyYouTubeEmbeds(contents, desktopUrl) {
  const webRequest = contents.session.webRequest;
  webRequest.onBeforeSendHeaders({ urls: embedUrls }, (details, callback) => {
    if (contents.isDestroyed() || details.webContentsId !== contents.id ||
        details.resourceType !== "subFrame" || contents.getURL() !== desktopUrl) {
      callback({});
      return;
    }

    const headers = details.requestHeaders;
    const referer = Object.keys(headers).find((name) => name.toLowerCase() === "referer");
    if (referer && headers[referer].trim()) {
      callback({});
      return;
    }

    // A local file:// page cannot supply the HTTP referrer YouTube expects.
    callback({ requestHeaders: { ...headers, [referer || "Referer"]: appReferrer } });
  });
}

module.exports = { identifyYouTubeEmbeds };
