import assert from "node:assert/strict";
import { test } from "node:test";
import { Alert } from "./actionAlert.web.ts";

test("web actions require positive confirmation and cancellation releases the lock", () => {
  const events: string[] = [];
  let yes = false;
  const buttons = [
    { style: "cancel" as const, onPress: () => events.push("cancel") },
    { text: "Refund", onPress: () => events.push("refund") },
  ];
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    confirm: (text: string) => { assert.match(text, /Refund/); return yes; },
    alert: (text: string) => events.push(text),
  } });
  try {
    Alert.alert("Order", "Confirm", buttons);
    yes = true;
    Alert.alert("Order", "Confirm", buttons);
    Alert.alert("Order", "Ambiguous", [...buttons, buttons[1]]);
    Alert.alert("Saved");
    assert.deepEqual(events, ["cancel", "refund", "cancel", "Saved"]);
  } finally {
    Reflect.deleteProperty(globalThis, "window");
  }
});
