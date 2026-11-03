import assert from "node:assert/strict";
import test from "node:test";
import { hap } from "./hap.mjs";
import { HTDeviceStore } from "@yylee/hthomeservice";
import { HTLightAccessory } from "../dist/accessories/light.js";
import { HTFanAccessory } from "../dist/accessories/fan.js";
import { HTWallSocketAccessory } from "../dist/accessories/wallsocket.js";
import { HTMultiSwitchAccessory } from "../dist/accessories/multi-switch.js";
import { HTGasAccessory } from "../dist/accessories/gas.js";

const { Service, Characteristic: C } = hap;
const logger = { debug() {}, info() {}, warn() {} };

function fixture(Handler, type, statuses, state = "NORMAL") {
  const current = {
    id: "test",
    deviceType: type,
    deviceName: "Test",
    deviceLocation: "Test",
    state,
    deviceDetailName: "Test",
    statusList: Object.entries(statuses).map(([command, value]) => ({ command, value })),
  };
  const writes = [];
  const api = {
    getDevices: async () => ({
      resultStatus: "success",
      data: { totalCount: 1, deviceList: [JSON.parse(JSON.stringify(current))] },
    }),
    putDeviceCommands: async (kind, id, commands) => {
      writes.push({ type: kind, id, commands });
      for (const status of commands) {
        const name =
          kind === "multi_switch" && status.command === "power" ? "light" : status.command;
        const entry = current.statusList.find((s) => s.command === name);
        if (entry) {
          entry.value = status.value;
        } else {
          current.statusList.push({ command: name, value: status.value });
        }
      }
      return { resultStatus: "success", data: current };
    },
  };
  const accessory = new hap.Accessory("Test Device", hap.uuid.generate(`test-${type}`));
  accessory.context = { device: current };
  const store = new HTDeviceStore(api);
  const controller = new Handler(accessory, logger, { hap }, store);
  const characteristic = (service, type) => accessory.getService(service).getCharacteristic(type);
  return { current, writes, accessory, store, controller, characteristic };
}

test("light reads actual state instead of startup false and reports missing power as unavailable", async () => {
  const f = fixture(HTLightAccessory, "light", { power: "on" });
  const on = f.characteristic(Service.Lightbulb, C.On);
  assert.equal(await on.handleGetRequest(), true);
  await on.handleSetRequest(false);
  assert.deepEqual(f.writes[0].commands, [{ command: "power", value: "off" }]);
  f.current.statusList = [];
  f.store.invalidate("light");
  await assert.rejects(on.handleGetRequest());
});

test("fan speed zero turns power off, nonzero selects raw wind and turns power on, AUTO is hidden", async () => {
  const f = fixture(HTFanAccessory, "fan", { wind: "mid", power: "on", operationTime: "0" });
  const speed = f.characteristic(Service.AirPurifier, C.RotationSpeed);
  assert.equal(await speed.handleGetRequest(), 60);
  await speed.handleSetRequest(0);
  assert.deepEqual(f.writes[0].commands, [{ command: "power", value: "off" }]);
  await speed.handleSetRequest(50);
  assert.deepEqual(f.writes[1].commands, [
    { command: "wind", value: "mid" },
    { command: "power", value: "on" },
  ]);
  assert.deepEqual(
    f.characteristic(Service.AirPurifier, C.TargetAirPurifierState).props.validValues,
    [C.TargetAirPurifierState.MANUAL],
  );
});

test("socket reports load and batch switch preserves all-lights-out polarity", async () => {
  const socket = fixture(HTWallSocketAccessory, "wallsocket", {
    power: "on",
    currentWatt: "18",
    sleep: "on",
    blockWatt: "0",
  });
  assert.equal(await socket.characteristic(Service.Outlet, C.OutletInUse).handleGetRequest(), true);
  await socket.characteristic(Service.Outlet, C.On).handleSetRequest(false);
  assert.deepEqual(socket.writes[0].commands, [{ command: "power", value: "off" }]);
  const batch = fixture(HTMultiSwitchAccessory, "multi_switch", { light: "on", gas: "on" });
  assert.equal(await batch.characteristic(Service.Switch, C.On).handleGetRequest(), true);
  await batch.characteristic(Service.Switch, C.On).handleSetRequest(false);
  assert.deepEqual(batch.writes[0].commands, [{ command: "power", value: "off" }]);
});

test("gas detectors stay read-only and missing detector status never reports a safe value", async () => {
  const f = fixture(HTGasAccessory, "gas", { power: "on", gas: "undetected", fire: "detected" });
  const leak = f.characteristic(Service.LeakSensor, C.LeakDetected);
  assert.equal(await leak.handleGetRequest(), C.LeakDetected.LEAK_NOT_DETECTED);
  assert.equal(
    await f.characteristic(Service.SmokeSensor, C.SmokeDetected).handleGetRequest(),
    C.SmokeDetected.SMOKE_DETECTED,
  );
  assert.equal(leak.props.perms.includes("pw"), false);
  assert.ok(f.accessory.getService(Service.Switch));
  f.current.statusList = [{ command: "power", value: "on" }];
  f.store.invalidate("gas");
  await assert.rejects(leak.handleGetRequest());
  assert.equal(f.writes.length, 0);
});

test("gas valve reports state, closes remotely and reflects manual reopening without sending open commands", async () => {
  const f = fixture(HTGasAccessory, "gas", { power: "on", gas: "undetected", fire: "undetected" });
  const valve = f.characteristic(Service.Switch, C.On);
  assert.match(f.accessory.getService(Service.Switch).getCharacteristic(C.Name).value, /닫기 전용/);
  assert.equal(await valve.handleGetRequest(), true);
  await valve.handleSetRequest(true);
  await new Promise(setImmediate);
  assert.equal(valve.value, true);
  assert.equal(f.writes.length, 0);
  await valve.handleSetRequest(false);
  await new Promise(setImmediate);
  assert.equal(valve.value, false);
  assert.deepEqual(f.writes, [
    { type: "gas", id: "test", commands: [{ command: "power", value: "off" }] },
  ]);
  assert.equal(await valve.handleGetRequest(), false);
  await valve.handleSetRequest(true);
  await new Promise(setImmediate);
  assert.equal(f.writes.length, 1);
  assert.equal(valve.value, false);
  f.current.statusList.find((status) => status.command === "power").value = "on";
  await valve.handleSetRequest(true);
  await new Promise(setImmediate);
  assert.equal(valve.value, true);
  assert.equal(f.writes.length, 1);
  f.current.statusList = f.current.statusList.filter((status) => status.command !== "power");
  f.store.invalidate("gas");
  await assert.rejects(valve.handleGetRequest());
  assert.equal(
    await f.characteristic(Service.LeakSensor, C.LeakDetected).handleGetRequest(),
    C.LeakDetected.LEAK_NOT_DETECTED,
  );
});

test("gas valve rejects closing when the device is unavailable and reports a failed command", async () => {
  const f = fixture(
    HTGasAccessory,
    "gas",
    { power: "on", gas: "undetected", fire: "undetected" },
    "UNKNOWN",
  );
  const valve = f.characteristic(Service.Switch, C.On);
  await assert.rejects(valve.handleSetRequest(false));
  assert.equal(f.writes.length, 0);
  f.current.state = "NORMAL";
  f.store.invalidate("gas");
  f.store.write = async () => {
    throw new Error("control failed");
  };
  await assert.rejects(valve.handleSetRequest(false));
  assert.equal(await valve.handleGetRequest(), true);
});

test("restoring existing services and repeated refreshes never duplicate HomeKit services", async () => {
  for (const [Handler, type, status] of [
    [HTLightAccessory, "light", { power: "on" }],
    [HTFanAccessory, "fan", { power: "on", wind: "light" }],
    [HTGasAccessory, "gas", { gas: "undetected", fire: "undetected" }],
  ]) {
    const f = fixture(Handler, type, status);
    const count = f.accessory.services.length;
    const restored = new Handler(f.accessory, logger, { hap }, f.store);
    await restored.refresh();
    await restored.refresh();
    assert.equal(f.accessory.services.length, count);
  }
});

test("upgrading a sensor-only gas accessory preserves sensors and adds one valve switch", async () => {
  const f = fixture(HTGasAccessory, "gas", { power: "on", gas: "undetected", fire: "undetected" });
  f.accessory.removeService(f.accessory.getService(Service.Switch));
  const gas = f.accessory.getService(Service.LeakSensor);
  const fire = f.accessory.getService(Service.SmokeSensor);
  new HTGasAccessory(f.accessory, logger, { hap }, f.store);
  new HTGasAccessory(f.accessory, logger, { hap }, f.store);
  assert.equal(f.accessory.getService(Service.LeakSensor), gas);
  assert.equal(f.accessory.getService(Service.SmokeSensor), fire);
  assert.equal(
    f.accessory.services.filter((service) => service.UUID === Service.Switch.UUID).length,
    1,
  );
});
