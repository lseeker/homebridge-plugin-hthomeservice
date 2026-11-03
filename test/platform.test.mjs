import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { hap } from "./hap.mjs";
import { HTHomeServicePlugin } from "../dist/platform.js";
import { HTDeviceStore } from "@yylee/hthomeservice";

class TestAccessory extends hap.Accessory {
  constructor(name, id, category) {
    super(name, id);
    this.context = {};
    this.category = category;
  }
}

const statuses = {
  light: { power: "on" },
  fan: { power: "on", wind: "light" },
  heating: {
    power: "off",
    currTemperature: "22",
    setTemperature: "23",
    flowValveOpenClose: "close",
  },
  aircon: { power: "off", currTemperature: "27", setTemperature: "26", mode: "airwash" },
  wallsocket: { power: "on", currentWatt: "0" },
  multi_switch: { light: "off", gas: "on" },
  gas: { power: "on", gas: "undetected", fire: "undetected" },
  elevator: {},
  eventsender: {},
};
const devices = Object.entries(statuses).map(([type, status]) => ({
  id: `${type}-test`,
  deviceType: type,
  deviceName: "Test",
  deviceLocation: "Test",
  deviceDetailName: "Test",
  state: ["elevator", "eventsender"].includes(type) ? "INIT" : "NORMAL",
  statusList: Object.entries(status).map(([command, value]) => ({ command, value })),
}));

function fixture(t) {
  const registered = [];
  const removed = [];
  const api = Object.assign(new EventEmitter(), {
    hap,
    platformAccessory: TestAccessory,
    registerPlatformAccessories: (plugin, platform, accessories) => registered.push(...accessories),
    updatePlatformAccessories() {},
    unregisterPlatformAccessories: (plugin, platform, accessories) => removed.push(...accessories),
  });
  const log = { debug() {}, info() {}, warn() {} };
  const platform = new HTHomeServicePlugin(log, { username: "test", password: "test" }, api);
  // Replace the transport before any startup event. No real HTTP calls occur in these tests.
  platform.webservice.close();
  const reads = [];
  const transport = {
    getDevices: async (query = {}) => {
      reads.push(query);
      const list = query.deviceType
        ? devices.filter((d) => d.deviceType === query.deviceType)
        : devices;
      return { resultStatus: "success", data: { deviceList: list, totalCount: list.length } };
    },
    close() {},
  };
  platform.webservice = transport;
  platform.store = new HTDeviceStore(transport);
  t.after(() => api.emit("shutdown"));
  return { platform, api, registered, removed, transport, reads };
}

test("discovery excludes aircon/heating even when NORMAL and queries only five supported types", async (t) => {
  const f = fixture(t);
  await f.platform.discoverDevices();
  assert.deepEqual(f.registered.map((a) => a.context.device.deviceType).sort(), [
    "fan",
    "gas",
    "light",
    "multi_switch",
    "wallsocket",
  ]);
  assert.equal(
    f.registered.find((a) => a.context.device.deviceType === "gas").getService(hap.Service.Switch),
    undefined,
  );
  assert.equal(f.reads.filter((query) => query.includeStatus === true).length, 5);
  assert.equal(
    f.reads.some((query) => ["aircon", "heating"].includes(query.deviceType)),
    false,
  );
  assert.equal(f.removed.length, 0);
});

test("restored accessories keep their UUID and handlers even if discovery temporarily fails", async (t) => {
  const f = fixture(t);
  const light = devices.find((d) => d.deviceType === "light");
  const cached = new TestAccessory(
    "Cached Light",
    hap.uuid.generate(`${light.deviceType}-${light.id}`),
  );
  cached.context.device = light;
  f.platform.configureAccessory(cached);
  const original = f.transport.getDevices;
  f.transport.getDevices = async () => {
    throw new Error("offline");
  };
  await f.platform.discoverDevices();
  await assert.rejects(
    cached
      .getService(hap.Service.Lightbulb)
      .getCharacteristic(hap.Characteristic.On)
      .handleGetRequest(),
  );
  f.transport.getDevices = original;
  await f.platform.discoverDevices();
  assert.equal(f.platform.cachedAccessories.get(cached.UUID), cached);
  assert.equal(
    f.registered.some((a) => a.UUID === cached.UUID),
    false,
  );
  assert.equal(
    await cached
      .getService(hap.Service.Lightbulb)
      .getCharacteristic(hap.Characteristic.On)
      .handleGetRequest(),
    true,
  );
});

test("a later incomplete discovery retains accessories and a shutdown prevents further requests", async (t) => {
  const f = fixture(t);
  await f.platform.discoverDevices();
  f.transport.getDevices = async () => ({
    resultStatus: "success",
    data: { deviceList: [], totalCount: 0 },
  });
  await f.platform.discoverDevices();
  assert.equal(f.platform.cachedAccessories.size, 5);
  assert.equal(f.removed.length, 0);
  f.api.emit("shutdown");
  f.transport.getDevices = async () => {
    assert.fail("request after shutdown");
  };
  await f.platform.discoverDevices();
});

test("cached aircon/heating accessories are removed even when device discovery is offline", async (t) => {
  const f = fixture(t);
  const excluded = [];
  for (const type of ["aircon", "heating"]) {
    const device = devices.find((entry) => entry.deviceType === type);
    const accessory = new TestAccessory(
      "Unsupported Thermostat",
      hap.uuid.generate(`${type}-${device.id}`),
    );
    accessory.context.device = device;
    accessory.addService(new hap.Service.Thermostat("Unsupported Thermostat"));
    excluded.push(accessory);
    f.platform.configureAccessory(accessory);
    assert.equal(f.platform.cachedAccessories.has(accessory.UUID), false);
  }
  f.transport.getDevices = async () => {
    throw new Error("offline");
  };
  await f.platform.discoverDevices();
  assert.deepEqual(f.removed, excluded);
  await f.platform.discoverDevices();
  assert.equal(f.removed.length, 2);
});
