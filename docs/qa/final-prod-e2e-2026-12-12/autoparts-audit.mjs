// Check draft creation only. Never publish QA data or fall back to admin credentials.
export async function auditAutoparts({ api, record, token, imageUrl, tag }) {
  const mod = "Flexa Auto Parts";
  for (const p of ["ios", "android"]) {
    record(mod, p, "native_publish_flow", "NOT_TESTED", { note: "No device" });
  }
  const endpoint = "POST /api/autoparts/listings/me";
  const blocked = note => record(mod, "web", "POST_create_product", "BLOCKED", { endpoint, note });
  if (!token) return blocked("Missing QA seller credentials");
  const result = await api("GET", "/autoparts/stores/me", { token });
  const store = result.data?.store;
  const valid = result.status === 200 && (store === null || Number.isSafeInteger(store?.id));
  record(mod, "web", "GET_my_store", valid ? "PASS" : "FAIL", {
    endpoint: "GET /api/autoparts/stores/me", httpStatus: result.status,
  });
  if (!valid) return blocked("Store lookup failed");
  if (!store) return blocked("Register an Auto Parts store for the QA seller");
  if (!imageUrl) return blocked("Missing uploaded QA photo");

  const title = tag + " Auto part";
  const resultDraft = await api("POST", "/autoparts/listings/me", {
    token, json: { title, price: 15, condition: "new", categorySlug: "braking",
      quantity: 1, photos: [imageUrl], description: tag + " QA part" },
  });
  const listing = resultDraft.data?.listing;
  const owned = resultDraft.status === 201 && Number.isSafeInteger(listing?.id) &&
    listing.id > 0 && listing.storeId === store.id && listing.title === title && listing.status === "draft";
  const ok = owned && listing.quantity === 1 && listing.categorySlug === "braking" && listing.photos?.length > 0;
  record(mod, "web", "POST_create_product", ok ? "PASS" : "FAIL", {
    endpoint, httpStatus: resultDraft.status,
    evidence: owned ? "id=" + listing.id : resultDraft.data?.error || "Unexpected draft response",
    note: "Draft creation only. Publication was not attempted.",
  });
  if (!owned) return;
  const path = "/autoparts/listings/me/" + listing.id;
  const cleanup = await api("DELETE", path, { token });
  record(mod, "web", "DELETE_qa_draft", cleanup.ok && cleanup.data?.deletedId === listing.id ? "PASS" : "FAIL", {
    endpoint: "DELETE /api" + path, httpStatus: cleanup.status,
  });
}
