export interface HTDevice {
  id: string
  deviceType: 'heating' | 'light' | 'gas' | 'aircon' | 'wallsocket' | 'multi_switch' | 'fan' | 'elevator' | 'eventsender'
  deviceName: string
  deviceLocation: string
  state: 'NORMAL' | 'INIT'
  deviceDetailName: string
  statusList: []
}

export interface HTHouseholdResponse {
  resultCode: '100',
  resultMessage: string
  resultData: {
    danjiList: {
      siteId: string
      siteName: string
      dong: string
      ho: string
      isApproved: boolean
      homepageDomain: string
      siteAddress: string
    }[]
  }
}

export interface HTDevicesResponse {
  resultStatus: 'success'
  transactionId: string
  data: {
    deviceList: HTDevice[],
    totalCount: number
  }
}

export interface HTStateResponse {
  resultStatus: 'success'
  transactionId: string
}

export interface HTStatusPower {
  command: 'power'
  value: 'on' | 'off'
}

export interface HTLightStateResponse extends HTStateResponse {
  data: {
    deviceType: 'light'
    statusList: [HTStatusPower]
    deviceDetailName: string
    id: string
    state: 'NORMAL'
  }
}

export interface HTFanStateResponse extends HTStateResponse {
  data: {
    deviceType: 'fan'
    statusList: [
      HTStatusPower,
      {
        command: 'wind'
        value: 'stop' | 'light' | 'mid' | 'pow'
      }
    ],
    deviceDetailName: string,
    id: string,
    state: 'NORMAL'
  }
}

export interface HTHeatingStateResponse extends HTStateResponse {
  data: {
    deviceType: 'heating'
    statusList: [
      HTStatusPower,
      {
        command: 'reservationType'
        value: 'none'
      },
      {
        command: 'mode'
        value: 'in'
      },
      {
        command: 'errorCode'
        value: '0'
      },
      {
        command: 'currTemperature'
        value: string
      },
      {
        command: 'setTemperature',
        value: string
      },
      {
        command: 'flowValueOpenClose'
        value: 'close' | 'open'
      }
    ]
  }
}

