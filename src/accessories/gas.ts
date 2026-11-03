import { statusDetected, statusOn } from "@yylee/hthomeservice";
import { HTAccessory } from "./base.js";

/** Valve state and close-only control alongside read-only detection sensors. */
export class HTGasAccessory extends HTAccessory {
  constructor(...args: ConstructorParameters<typeof HTAccessory>) {
    super(...args);
    const { Service, Characteristic: C } = this.api.hap;
    const obsolete = this.accessory.services.filter(
      (service) =>
        (service.UUID === Service.Switch.UUID && service.subtype === "close") ||
        (service.UUID === Service.ContactSensor.UUID && service.subtype === "valve-state"),
    );
    for (const service of obsolete) {
      this.accessory.removeService(service);
    }
    const name = `${this.accessory.displayName} 가스 밸브: 닫기 전용`;
    const valve = this.service(Service.Switch, name, "valve");
    valve.setCharacteristic(C.Name, name);
    const on = this.bind(
      valve,
      C.On,
      (device) => statusOn(device),
      async (value) => {
        if (value === true) {
          this.store.invalidate("gas");
        }
        const device = value === false ? await this.power(false) : await this.read();
        const actual = statusOn(device);
        // HAP stores the requested value after the setter resolves; restore the actual state afterward.
        setImmediate(() => on.updateValue(actual));
        return device;
      },
    );
    this.fault(valve);
    const gas = this.service(Service.LeakSensor, `${this.accessory.displayName} 가스 감지`, "gas");
    this.bind(gas, C.LeakDetected, (device) =>
      statusDetected(device, "gas")
        ? C.LeakDetected.LEAK_DETECTED
        : C.LeakDetected.LEAK_NOT_DETECTED,
    );
    this.fault(gas);
    const fire = this.service(
      Service.SmokeSensor,
      `${this.accessory.displayName} 화재 감지`,
      "fire",
    );
    this.bind(fire, C.SmokeDetected, (device) =>
      statusDetected(device, "fire")
        ? C.SmokeDetected.SMOKE_DETECTED
        : C.SmokeDetected.SMOKE_NOT_DETECTED,
    );
    this.fault(fire);
  }
}
