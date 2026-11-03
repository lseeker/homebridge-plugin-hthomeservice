import {
  HAPStatus,
  type API,
  type Characteristic,
  type CharacteristicValue,
  type Logging,
  type PlatformAccessory,
  type Service,
} from "homebridge";
import {
  HTDeviceStore,
  type HTDevice,
  type HTStatus,
  type HTWritableDeviceType,
} from "@yylee/hthomeservice";

export interface HTDeviceContext {
  device: HTDevice;
}
type Getter = (device: HTDevice) => CharacteristicValue;
type Setter = (value: CharacteristicValue) => Promise<HTDevice>;

export abstract class HTAccessory {
  private readonly getters = new Map<Characteristic, Getter>();

  constructor(
    protected readonly accessory: PlatformAccessory<HTDeviceContext>,
    protected readonly log: Logging,
    protected readonly api: API,
    protected readonly store: HTDeviceStore,
  ) {}

  protected service(
    type: { new (name?: string, subtype?: string): Service; UUID: string },
    name = this.accessory.displayName,
    subtype?: string,
  ): Service {
    return (
      this.accessory.services.find(
        (service) =>
          service.UUID === type.UUID && (subtype === undefined || service.subtype === subtype),
      ) ?? this.accessory.addService(new type(name, subtype))
    );
  }

  protected bind(
    service: Service,
    type: { new (): Characteristic; UUID: string },
    getter: Getter,
    setter?: Setter,
  ) {
    const characteristic = service.getCharacteristic(type);
    this.getters.set(characteristic, getter);
    characteristic.onGet(async () => {
      try {
        const device = await this.read();
        this.sync(device);
        return getter(device);
      } catch {
        throw this.failure();
      }
    });
    if (setter) {
      characteristic.onSet(async (value) => {
        try {
          this.sync(await setter(value));
        } catch (error) {
          this.log.warn(
            "%s: control failed: %s",
            this.accessory.displayName,
            error instanceof Error ? error.message : "unknown error",
          );
          this.store.invalidate(this.device.deviceType);
          throw this.failure();
        }
      });
    }
    return characteristic;
  }

  protected get device() {
    return this.accessory.context.device;
  }
  protected read() {
    return this.store.read(this.device.deviceType, this.device.id);
  }
  protected write(commands: readonly HTStatus[]) {
    return this.store.write(
      this.device.deviceType as HTWritableDeviceType,
      this.device.id,
      commands,
    );
  }

  protected power(on: boolean) {
    return this.write([{ command: "power", value: on ? "on" : "off" }]);
  }
  protected fault(service: Service) {
    const C = this.api.hap.Characteristic;
    if (!service.testCharacteristic(C.StatusFault)) {
      service.addOptionalCharacteristic(C.StatusFault);
    }
    this.bind(service, C.StatusFault, (device) =>
      device.state === "NORMAL" ? C.StatusFault.NO_FAULT : C.StatusFault.GENERAL_FAULT,
    );
  }

  private failure() {
    return new this.api.hap.HapStatusError(HAPStatus.SERVICE_COMMUNICATION_FAILURE);
  }
  protected sync(device: HTDevice) {
    for (const [characteristic, getter] of this.getters) {
      try {
        characteristic.updateValue(getter(device));
      } catch {
        characteristic.updateValue(this.failure());
      }
    }
  }

  public async refresh() {
    try {
      this.sync(await this.read());
    } catch {
      for (const characteristic of this.getters.keys()) {
        characteristic.updateValue(this.failure());
      }
    }
  }
}
