import { getStore } from "@netlify/blobs";

export default async () => {
  const store = getStore({ name: "probe", consistency: "strong" });
  const first = await store.set("k", "v", { onlyIfNew: true });
  const second = await store.set("k", "other", { onlyIfNew: true });
  return Response.json({ ok: true, value: await store.get("k"), first: first?.modified, second: second?.modified });
};

export const config = { path: "/api/health" };
