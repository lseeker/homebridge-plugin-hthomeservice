import { statusOn, statusValue, type HTDevice } from "@yylee/hthomeservice";
import { HTAccessory } from "./base.js";

export class HTFanAccessory extends HTAccessory {
  constructor(...args: ConstructorParameters<typeof HTAccessory>) {
    super(...args);
    const { Service, Characteristic: C } = this.api.hap;
    // Preserve the existing service identity and paired accessory.
    const service = this.service(Service.AirPurifier);
    this.bind(
      service,
      C.Active,
      (device) => (statusOn(device) ? C.Active.ACTIVE : C.Active.INACTIVE),
      (value) => this.power(value === C.Active.ACTIVE),
    );
    this.bind(service, C.CurrentAirPurifierState, (device) => {
      if (!statusOn(device)) {
        return C.CurrentAirPurifierState.INACTIVE;
      }
      return statusValue(device, "wind") === "stop"
        ? C.CurrentAirPurifierState.IDLE
        : C.CurrentAirPurifierState.PURIFYING_AIR;
    });
    this.bind(
      service,
      C.TargetAirPurifierState,
      () => C.TargetAirPurifierState.MANUAL,
      async () => this.read(),
    ).setProps({ validValues: [C.TargetAirPurifierState.MANUAL] });
    this.bind(
      service,
      C.RotationSpeed,
      (device) => this.speed(device),
      async (value) => {
        const speed = Number(value);
        if (!Number.isFinite(speed) || speed < 0 || speed > 100) {
          throw new Error("Invalid fan speed");
        }
        if (speed === 0) {
          return this.power(false);
        }
        const wind = speed <= 40 ? "light" : speed <= 80 ? "mid" : "pow";
        return this.write([
          { command: "wind", value: wind },
          { command: "power", value: "on" },
        ]);
      },
    ).setProps({ minValue: 0, maxValue: 100, minStep: 1, validValues: null });
  }

  private speed(device: HTDevice) {
    if (!statusOn(device)) {
      return 0;
    }
    const wind = statusValue(device, "wind");
    const speed: Record<string, number> = { stop: 0, light: 30, mid: 60, pow: 100 };
    if (speed[wind] === undefined) {
      throw new Error("Unsupported fan wind state");
    }
    return speed[wind];
  }
}
