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
define(['./workbox-5d155c7a'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "648cfe619df4790dbc3567029651b6ac"
  }, {
    "url": "pwa-512x512.png",
    "revision": "3eb187e9847827bacdcc2656731990ac"
  }, {
    "url": "pwa-192x192.png",
    "revision": "8e8d3f6e55f7bc124480f4ea22ea9f86"
  }, {
    "url": "index.html",
    "revision": "7e3a61fa942527863b96b3786b91f112"
  }, {
    "url": "favicon.png",
    "revision": "12b64b49f7034033c06ea3657eec21b9"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "34b7cd675dbaa355f7c6ca3cea6b3bc2"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/web-C9b3YFb_.js",
    "revision": null
  }, {
    "url": "assets/web-6Roo9Pmo.js",
    "revision": null
  }, {
    "url": "assets/index-Dtx-gP1q.css",
    "revision": null
  }, {
    "url": "assets/index-C0HhJZvU.js",
    "revision": null
  }, {
    "url": "assets/aistudio/northman-analytics-icon-color-2048---2_dda8babc.png",
    "revision": null
  }, {
    "url": "assets/aistudio/image_a8b4a7d5.png",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "34b7cd675dbaa355f7c6ca3cea6b3bc2"
  }, {
    "url": "favicon.png",
    "revision": "12b64b49f7034033c06ea3657eec21b9"
  }, {
    "url": "pwa-192x192.png",
    "revision": "8e8d3f6e55f7bc124480f4ea22ea9f86"
  }, {
    "url": "pwa-512x512.png",
    "revision": "3eb187e9847827bacdcc2656731990ac"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "648cfe619df4790dbc3567029651b6ac"
  }, {
    "url": "manifest.webmanifest",
    "revision": "6e5579f76d1ab847446dc5eba6201a03"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api\//, /^\/sitemap\.xml$/, /^\/robots\.txt$/]
  }));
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
  workbox.registerRoute(/\/api\/(market|indices|news|multiasset|research)\/.*/i, new workbox.NetworkFirst({
    "cacheName": "northman-api-read-cache",
    "networkTimeoutSeconds": 5,
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 40,
      maxAgeSeconds: 900
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
