import type { HTDevicesResponse, HTFanStateResponse, HTHeatingStateResponse, HTLightStateResponse } from './types.js';

/** Device operations required by adapters, independent of the underlying transport. */
export interface HTDeviceApi {
  getDevices(): Promise<HTDevicesResponse>;
  getLightState(deviceId: string): Promise<HTLightStateResponse>;
  putLightPower(deviceId: string, power: boolean): Promise<HTLightStateResponse>;
  getFanState(deviceId: string): Promise<HTFanStateResponse>;
  putFanPower(deviceId: string, power: boolean): Promise<HTFanStateResponse>;
  putFanWind(deviceId: string, wind: 'light' | 'mid' | 'pow'): Promise<HTFanStateResponse>;
  getHeaterState(deviceId: string): Promise<HTHeatingStateResponse>;
}
