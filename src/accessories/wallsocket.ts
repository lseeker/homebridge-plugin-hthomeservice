import { statusNumber, statusOn } from "@yylee/hthomeservice";
import { HTAccessory } from "./base.js";

export class HTWallSocketAccessory extends HTAccessory {
  constructor(...args: ConstructorParameters<typeof HTAccessory>) {
    super(...args);
    const { Service, Characteristic: C } = this.api.hap;
    const service = this.service(Service.Outlet);
    this.bind(
      service,
      C.On,
      (device) => statusOn(device),
      (value) => this.power(value === true),
    );
    this.bind(service, C.OutletInUse, (device) => statusNumber(device, "currentWatt") > 0);
    this.fault(service);
    // sleep/currentWatt/blockWatt remain available through HTDeviceApi without an unverified write mapping.
  }
}
