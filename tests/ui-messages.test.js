import assert from "node:assert/strict";
import test from "node:test";
import { withoutFirebaseStorageFetchNotice } from "../src/lib/uiMessages.js";

test("suppresses Firebase Storage fetch notices only", () => {
  assert.equal(withoutFirebaseStorageFetchNotice("Firebase Storage: Failed to fetch document."), "");
  assert.equal(
    withoutFirebaseStorageFetchNotice("Firebase Storage failed to download. Local learning remains available."),
    "Local learning remains available.",
  );
  assert.equal(
    withoutFirebaseStorageFetchNotice("Your account could not sync. Firebase Authentication failed."),
    "Your account could not sync. Firebase Authentication failed.",
  );
});
