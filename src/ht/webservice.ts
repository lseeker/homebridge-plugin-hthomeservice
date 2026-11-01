import got, { type Got, type NormalizedOptions } from 'got';
import { CookieJar } from 'tough-cookie';
import { encryptAES } from './credentials.js';
import type { HTLogger } from './logger.js';
import type { HTDeviceApi } from './device-api.js';
import type {
  HTDevicesResponse, HTFanStateResponse, HTHeatingStateResponse, HTHouseholdResponse, HTLightStateResponse,
} from './types.js';

const HTSECRET = 'hTsEcret';
const HTURL = 'https://www2.hthomeservice.com';

export interface HTWebServiceOptions {
  /** Override for a local test server or a compatible HT web service. */
  baseUrl?: string;
  requestTimeoutMs?: number;
}

/** HT web protocol client. Contains no Homebridge or Matter dependencies. */
export class HTWebService implements HTDeviceApi {
  private readonly username: string;
  private readonly password: string;
  private readonly cookieJar = new CookieJar();
  private readonly client: Got;
  private readonly baseUrl: string;
  private readonly refreshTimer: ReturnType<typeof setInterval>;
  private readonly abortController = new AbortController();
  private expire: Date | null = null;
  private authentication: Promise<void> | null = null;
  private nextAuthAttemptAt = 0;

  constructor(username: string, password: string, private readonly log: HTLogger, options: HTWebServiceOptions = {}) {
    this.username = encryptAES(username, HTSECRET);
    this.password = encryptAES(password, HTSECRET);
    this.baseUrl = options.baseUrl ?? HTURL;
    this.client = got.extend({
      prefixUrl: this.baseUrl,
      cookieJar: this.cookieJar,
      signal: this.abortController.signal,
      timeout: { request: options.requestTimeoutMs ?? 10000 },
      retry: {
        statusCodes: [401, 408, 429, 502, 503, 504],
      },
      hooks: {
        beforeRequest: [async (options) => {
          if (!options.context.onAuthenticate) {
            await this.ensureAuthenticated(options);
          }
        }],
        beforeRetry: [async (error) => {
          // Authentication calls must never wait for their own authentication task.
          if (error.response?.statusCode === 401 && !error.options.context.onAuthenticate) {
            this.expire = null;
            await this.ensureAuthenticated(error.options);
          }
        }],
        beforeError: [(error) => {
          if (error.response?.statusCode === 401) {
            this.expire = null;
          }
          return error;
        }],
      },
    });

    this.refreshTimer = setInterval(() => {
      if (this.expire !== null && this.isExpired()) {
        void this.ensureAuthenticated().catch(() => {
          this.log.warn('HTWS: Background authentication failed; waiting for the next request');
        });
      }
    }, 30000);
    this.refreshTimer.unref();
  }

  /** Stop background renewal and cancel in-flight requests when the owning bridge stops. */
  public close() {
    clearInterval(this.refreshTimer);
    this.abortController.abort();
  }

  private async postLogin() {
    this.log.debug('HTWS: post login');
    await this.client.post('login', {
      json: { id: this.username, password: this.password, rememberMe: false },
      context: { onAuthenticate: true },
      retry: { limit: 0 },
    });
  }

  private async postCtocToken() {
    this.log.debug('HTWS: get household');
    const household = await this.client.get('proxy/bearer/api/v1/user/danji/household', {
      context: { onAuthenticate: true },
      retry: { limit: 0 },
    }).json<HTHouseholdResponse>();
    // Preserve existing household selection until a configurable selector is introduced.
    const [danji] = household.resultData.danjiList;
    if (!danji) {
      throw new Error('No household found for the user');
    }
    await this.client.post('getctoctoken', {
      json: { siteId: danji.siteId, dong: danji.dong, ho: danji.ho, clientId: 'HT-WEB', uuid: '' },
      context: { onAuthenticate: true },
      retry: { limit: 0 },
    });
    const session = this.cookieJar.getCookiesSync(this.baseUrl).find((cookie) => cookie.key === 'connect.sid');
    if (!session) {
      throw new Error('HT web service did not provide a session cookie');
    }
    this.expire = session.expires === 'Infinity' ? new Date('9999-12-31T23:59:59Z') : session.expires;
    if (this.isExpired()) {
      throw new Error('HT web service provided an expired session cookie');
    }
    this.log.info('HTWS: Session expire at', this.expire);
  }

  private isExpired() {
    return this.expire === null || this.expire.getTime() <= Date.now();
  }

  private async authenticate() {
    try {
      this.log.info('HTWS: Re-authenticating');
      await this.postLogin();
      await this.postCtocToken();
    } catch {
      this.expire = null;
      this.nextAuthAttemptAt = Date.now() + 30000;
      // Request errors can contain encrypted credentials and cookies; do not propagate those options.
      throw new Error('HTWS: Authentication failed; check account access and service availability. Retry after 30 seconds.');
    }
  }

  private async ensureAuthenticated(options?: Pick<NormalizedOptions, 'headers'>) {
    if (this.abortController.signal.aborted) {
      throw new Error('HTWS: Client is closed');
    }
    if (this.isExpired()) {
      if (this.authentication === null) {
        if (Date.now() < this.nextAuthAttemptAt) {
          throw new Error('HTWS: Authentication is temporarily paused after a failed attempt');
        }
        this.authentication = this.authenticate().finally(() => {
          this.authentication = null;
        });
      }
      await this.authentication;
    }
    if (options) {
      // got can prepare cookies before the login performed inside this hook.
      options.headers.cookie = this.cookieJar.getCookieStringSync(this.baseUrl);
    }
  }

  public getDevices() {
    this.log.debug('HTWS: get devices');
    return this.client.get('proxy/ctoc/devices').json<HTDevicesResponse>();
  }

  public getLightState(deviceId: string) {
    this.log.debug('HTWS: get light state', deviceId);
    return this.client.get(`proxy/ctoc/lights/${deviceId}`).json<HTLightStateResponse>();
  }

  public putLightPower(deviceId: string, power: boolean) {
    this.log.debug('HTWS: put light power', deviceId, power);
    return this.client.put(`proxy/ctoc/lights/${deviceId}`, {
      json: {
        commandList: [{
          command: 'power',
          value: power ? 'on' : 'off',
        }],
      },
    }).json<HTLightStateResponse>();
  }

  public getFanState(deviceId: string) {
    this.log.debug('HTWS: get fan state', deviceId);
    return this.client.get(`proxy/ctoc/fans/${deviceId}`).json<HTFanStateResponse>();
  }

  public putFanPower(deviceId: string, power: boolean) {
    this.log.debug('HTWS: put fan power', deviceId, power);
    return this.client.put(`proxy/ctoc/fans/${deviceId}`, {
      json: {
        commandList: [{
          command: 'power',
          value: power ? 'on' : 'off',
        }],
      },
    }).json<HTFanStateResponse>();
  }

  public putFanWind(deviceId: string, wind: 'light' | 'mid' | 'pow') {
    this.log.debug('HTWS: put fan wind', deviceId, wind);
    return this.client.put(`proxy/ctoc/fans/${deviceId}`, {
      json: {
        commandList: [{
          command: 'wind',
          value: wind,
        }],
      },
    }).json<HTFanStateResponse>();
  }

  public getHeaterState(deviceId: string) {
    this.log.debug('HTWS: get heater state', deviceId);
    return this.client.get(`proxy/ctoc/heaters/${deviceId}`).json<HTHeatingStateResponse>();
  }
}
