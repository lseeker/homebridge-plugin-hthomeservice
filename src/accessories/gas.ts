import { statusDetected } from "@yylee/hthomeservice";
import { HTAccessory } from "./base.js";

/** Read-only detection: valve command polarity contradicts metadata. */
export class HTGasAccessory extends HTAccessory {
  constructor(...args: ConstructorParameters<typeof HTAccessory>) {
    super(...args);
    const { Service, Characteristic: C } = this.api.hap;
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
