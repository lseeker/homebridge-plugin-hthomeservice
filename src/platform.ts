import {
  Categories,
  type API,
  type Characteristic,
  type DynamicPlatformPlugin,
  type Logging,
  type PlatformAccessory,
  type PlatformConfig,
  type Service,
} from "homebridge";
import { HTAccessory, type HTDeviceContext } from "./accessories/base.js";
import { HTFanAccessory } from "./accessories/fan.js";
import { HTGasAccessory } from "./accessories/gas.js";
import { HTLightAccessory } from "./accessories/light.js";
import { HTMultiSwitchAccessory } from "./accessories/multi-switch.js";
import { HTWallSocketAccessory } from "./accessories/wallsocket.js";
import { HTDeviceStore, HTWebService, type HTDeviceType } from "@yylee/hthomeservice";
import { PLATFORM_NAME, PLUGIN_NAME } from "./settings.js";

type AccessoryConstructor = new (...args: ConstructorParameters<typeof HTAccessory>) => HTAccessory;
const handlers: Partial<Record<HTDeviceType, AccessoryConstructor>> = {
  light: HTLightAccessory,
  fan: HTFanAccessory,
  wallsocket: HTWallSocketAccessory,
  multi_switch: HTMultiSwitchAccessory,
  gas: HTGasAccessory,
};
const categories: Partial<Record<HTDeviceType, Categories>> = {
  light: Categories.LIGHTBULB,
  fan: Categories.AIR_PURIFIER,
  wallsocket: Categories.OUTLET,
  multi_switch: Categories.SWITCH,
  gas: Categories.SENSOR,
};
const excludedDeviceTypes = new Set<HTDeviceType>(["aircon", "heating"]);

export class HTHomeServicePlugin implements DynamicPlatformPlugin {
  public readonly Service: typeof Service;
  public readonly Characteristic: typeof Characteristic;
  public readonly cachedAccessories = new Map<string, PlatformAccessory<HTDeviceContext>>();
  private readonly controllers = new Map<string, HTAccessory>();
  private readonly excludedAccessories: PlatformAccessory[] = [];
  private webservice: HTWebService | null = null;
  private store: HTDeviceStore | null = null;
  private timer?: ReturnType<typeof setInterval>;
  private refreshing = false;
  private stopped = false;

  constructor(
    public readonly log: Logging,
    public readonly config: PlatformConfig,
    public readonly api: API,
  ) {
    this.Service = api.hap.Service;
    this.Characteristic = api.hap.Characteristic;
    const { username, password } = config;
    if (!username || !password) {
      log.warn("Cannot start plugin: username and password are required");
      return;
    }
    this.webservice = new HTWebService(username, password, log);
    this.store = new HTDeviceStore(this.webservice);
    api.on("shutdown", () => {
      this.stopped = true;
      clearInterval(this.timer);
      this.webservice?.close();
    });
    api.on("didFinishLaunching", () => {
      void this.start();
    });
  }

  configureAccessory(cachedAccessory: PlatformAccessory) {
    const accessory = cachedAccessory as PlatformAccessory<HTDeviceContext>;
    if (excludedDeviceTypes.has(accessory.context.device?.deviceType)) {
      this.excludedAccessories.push(accessory);
      return;
    }
    this.cachedAccessories.set(accessory.UUID, accessory);
    // Restore cached handlers before contacting the server, so startup outages are recoverable.
    if (accessory.context.device) {
      try {
        this.attach(accessory);
      } catch {
        this.log.warn("Could not restore cached device: %s", accessory.displayName);
      }
    }
  }

  private attach(accessory: PlatformAccessory<HTDeviceContext>) {
    const Handler = handlers[accessory.context.device.deviceType];
    if (Handler && this.store && !this.controllers.has(accessory.UUID)) {
      this.controllers.set(accessory.UUID, new Handler(accessory, this.log, this.api, this.store));
    }
  }

  private async start() {
    await this.discoverDevices();
    if (this.stopped) {
      return;
    }
    const configured = Number(this.config.pollInterval ?? 30);
    const seconds = Number.isFinite(configured) ? Math.max(15, configured) : 30;
    this.timer = setInterval(() => {
      void this.tick();
    }, seconds * 1000);
    this.timer.unref();
  }

  async discoverDevices() {
    if (!this.webservice || !this.store || this.stopped) {
      return;
    }
    try {
      if (this.excludedAccessories.length) {
        this.api.unregisterPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, [
          ...this.excludedAccessories,
        ]);
        this.excludedAccessories.length = 0;
      }
      const response = await this.webservice.getDevices();
      if (this.stopped) {
        return;
      }
      const added: PlatformAccessory<HTDeviceContext>[] = [];
      const updated: PlatformAccessory<HTDeviceContext>[] = [];
      for (const device of response.data.deviceList) {
        if (!handlers[device.deviceType]) {
          this.log.debug(
            "Unsupported device skipped: %s %s",
            device.deviceType,
            device.deviceLocation,
          );
          continue;
        }
        const uuid = this.api.hap.uuid.generate(`${device.deviceType}-${device.id}`);
        let accessory = this.cachedAccessories.get(uuid);
        if (accessory) {
          accessory.context.device = device;
          updated.push(accessory);
        } else {
          accessory = new this.api.platformAccessory<HTDeviceContext>(
            `${device.deviceLocation} ${device.deviceName}`,
            uuid,
            categories[device.deviceType],
          );
          accessory.context.device = device;
        }
        try {
          this.attach(accessory);
          if (!this.cachedAccessories.has(uuid)) {
            this.cachedAccessories.set(uuid, accessory);
            added.push(accessory);
          }
        } catch {
          this.log.warn("Could not initialize device: %s", accessory.displayName);
        }
      }
      if (added.length) {
        this.api.registerPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, added);
      }
      if (updated.length) {
        this.api.updatePlatformAccessories(updated);
      }
      // A single incomplete list must not delete HomeKit rooms/automations. Retain absent cached devices.
      await this.refresh();
    } catch (error) {
      this.log.warn(
        "Device discovery failed; will retry: %s",
        error instanceof Error ? error.message : "unknown error",
      );
    }
  }

  private async tick() {
    if (this.stopped || this.refreshing) {
      return;
    }
    this.refreshing = true;
    try {
      // Rediscovery also recovers cached controllers and finds newly added devices after an outage.
      await this.discoverDevices();
    } finally {
      this.refreshing = false;
    }
  }

  private async refresh() {
    if (this.stopped || !this.store) {
      return;
    }
    const types = new Set<HTDeviceType>();
    for (const accessory of this.cachedAccessories.values()) {
      if (this.controllers.has(accessory.UUID)) {
        types.add(accessory.context.device.deviceType);
      }
    }
    for (const type of types) {
      this.store.invalidate(type);
      const controllers = [...this.cachedAccessories.values()]
        .filter((accessory) => accessory.context.device.deviceType === type)
        .map((accessory) => this.controllers.get(accessory.UUID))
        .filter((controller) => controller !== undefined);
      await Promise.all(controllers.map((controller) => controller.refresh()));
      if (this.stopped) {
        return;
      }
    }
  }
}
