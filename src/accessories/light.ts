import { statusOn } from "@yylee/hthomeservice";
import { HTAccessory } from "./base.js";

export class HTLightAccessory extends HTAccessory {
  constructor(...args: ConstructorParameters<typeof HTAccessory>) {
    super(...args);
    const { Service, Characteristic: C } = this.api.hap;
    this.bind(
      this.service(Service.Lightbulb),
      C.On,
      (device) => statusOn(device),
      (value) => this.power(value === true),
    );
  }
}
