import { statusOn } from "@yylee/hthomeservice";
import { HTAccessory } from "./base.js";

/** On means "all lights out", matching the HT batch switch. */
export class HTMultiSwitchAccessory extends HTAccessory {
  constructor(...args: ConstructorParameters<typeof HTAccessory>) {
    super(...args);
    const { Service, Characteristic: C } = this.api.hap;
    const service = this.service(Service.Switch, `${this.accessory.displayName} 전체 소등`);
    // Bulk status uses light; the individual /switches endpoint accepts power.
    this.bind(
      service,
      C.On,
      (device) => statusOn(device, "light"),
      (value) => this.power(value === true),
    );
    this.fault(service);
  }
}
