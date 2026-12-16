import { getStore } from "@netlify/blobs";

import { createApp } from "../lib/app.mjs";

let app;

export default async (req) => {
  // المخازن تُنشأ داخل الطلب: Netlify يوفّر بيئة Blobs وقت التنفيذ
  app ??= createApp({
    db: getStore({ name: "fp-data", consistency: "strong" }),
    media: getStore({ name: "fp-media", consistency: "strong" }),
    secretEnv: process.env.SECRET_KEY,
  });
  return app(req);
};

export const config = { path: ["/api/*", "/media/*"] };
