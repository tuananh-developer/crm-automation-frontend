import test from "node:test";
import assert from "node:assert/strict";
import {
  isFutureMeetingTime,
  toLocalDateTimeInputValue,
} from "./meeting-time.mjs";

test("formats a local datetime-local value without converting to UTC", () => {
  const date = new Date(2026, 11, 26, 7, 5, 9);
  assert.equal(toLocalDateTimeInputValue(date), "2026-12-26T07:05");
});

test("accepts meeting times in the past and at the current time", () => {
  const now = new Date(2026, 11, 26, 7, 5, 0);
  assert.equal(isFutureMeetingTime("2026-12-26T07:04", now), false);
  assert.equal(isFutureMeetingTime("2026-12-26T07:05", now), false);
});

test("rejects meeting times in the future", () => {
  const now = new Date(2026, 11, 26, 7, 5, 0);
  assert.equal(isFutureMeetingTime("2026-12-26T07:06", now), true);
});

test("rejects malformed non-empty meeting times", () => {
  assert.equal(isFutureMeetingTime("not-a-date"), true);
});
