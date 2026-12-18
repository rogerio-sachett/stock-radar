/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-43e44e5a'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "5d5353ce2468c11dc511089ba7d93d70"
  }, {
    "url": "pwa-512x512.png",
    "revision": "542240c534f6e504ac64068dc1c02b30"
  }, {
    "url": "pwa-192x192.png",
    "revision": "9a00a7eee6ff8acecf88c23148dac1e0"
  }, {
    "url": "index.html",
    "revision": "67957c2a186775990fecc949be698ebe"
  }, {
    "url": "icon.svg",
    "revision": "72c405b1fb2112f08422f395ac2449d7"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "3e6ac0f64d8667c7f43df1921cf42fb8"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/web-CfyDx9at.js",
    "revision": null
  }, {
    "url": "assets/index-CebPh3M-.js",
    "revision": null
  }, {
    "url": "assets/index-B3XGRKvY.css",
    "revision": null
  }, {
    "url": "assets/aistudio/image_8e9ad5db.png",
    "revision": null
  }, {
    "url": "assets/aistudio/image_8e759426.png",
    "revision": null
  }, {
    "url": "assets/aistudio/image_81ca8fbd.png",
    "revision": null
  }, {
    "url": "assets/aistudio/image_1480074d.png",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "3e6ac0f64d8667c7f43df1921cf42fb8"
  }, {
    "url": "icon.svg",
    "revision": "72c405b1fb2112f08422f395ac2449d7"
  }, {
    "url": "pwa-192x192.png",
    "revision": "9a00a7eee6ff8acecf88c23148dac1e0"
  }, {
    "url": "pwa-512x512.png",
    "revision": "542240c534f6e504ac64068dc1c02b30"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "5d5353ce2468c11dc511089ba7d93d70"
  }, {
    "url": "manifest.webmanifest",
    "revision": "444f9bd49ae7129c71749722e3aba6d4"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api\//]
  }));
  workbox.registerRoute(/^\/api\/.*/i, new workbox.NetworkOnly(), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
