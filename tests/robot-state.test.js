import assert from "node:assert/strict";
import test from "node:test";
import {
  completeEntranceRotation,
  getRobotMode,
  resetDashboardEntrance,
  setRobotMode,
  startDashboardEntrance,
  subscribeRobotMode,
} from "../src/lib/robotState.js";

if (typeof globalThis.window === "undefined") {
  globalThis.window = globalThis;
}

test("entrance sequence transitions idle -> entrance_rotation -> welcoming -> speaking -> idle", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const observed = [];
  const unsubscribe = subscribeRobotMode((mode) => observed.push(mode));

  try {
    startDashboardEntrance({ reducedMotion: false });
    assert.equal(getRobotMode(), "idle");

    t.mock.timers.tick(180);
    assert.equal(getRobotMode(), "entrance_rotation");

    // Greeting starts only after the 360° rotation completes.
    completeEntranceRotation();
    assert.equal(getRobotMode(), "welcoming");

    t.mock.timers.tick(1700);
    assert.equal(getRobotMode(), "speaking");

    t.mock.timers.tick(2100);
    assert.equal(getRobotMode(), "idle");

    assert.deepEqual(observed, ["entrance_rotation", "welcoming", "speaking", "idle"]);
  } finally {
    unsubscribe();
    resetDashboardEntrance();
    t.mock.timers.reset();
  }
});

test("reduced motion skips entrance_rotation and starts welcoming -> speaking -> idle", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const observed = [];
  const unsubscribe = subscribeRobotMode((mode) => observed.push(mode));

  try {
    startDashboardEntrance({ reducedMotion: true });
    assert.equal(getRobotMode(), "welcoming");

    t.mock.timers.tick(1700);
    assert.equal(getRobotMode(), "speaking");

    t.mock.timers.tick(2100);
    assert.equal(getRobotMode(), "idle");

    assert.deepEqual(observed, ["welcoming", "speaking", "idle"]);
  } finally {
    unsubscribe();
    resetDashboardEntrance();
    t.mock.timers.reset();
  }
});

test("resetDashboardEntrance cancels active timers without clobbering explaining/thinking", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  try {
    startDashboardEntrance({ reducedMotion: false });
    t.mock.timers.tick(180);
    assert.equal(getRobotMode(), "entrance_rotation");

    resetDashboardEntrance();
    assert.equal(getRobotMode(), "idle");

    setRobotMode("explaining", { durationMs: 4200 });
    resetDashboardEntrance();
    assert.equal(getRobotMode(), "explaining");
  } finally {
    setRobotMode("idle");
    t.mock.timers.reset();
  }
});
