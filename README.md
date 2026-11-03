# Hyundai HT HomeService for Homebridge

HT HomeService 계정에 연결된 집의 기기를 Apple 홈 앱에서 조회하고 제어하는 Homebridge 플러그인입니다.

## 지원 환경

- Homebridge: 1.x는 1.8.5부터, 2.x는 모든 정식 버전을 지원합니다.
- Node.js: 22.x(22.13.0 이상), 24.x 또는 26.x. 사용하는 Homebridge도 해당 Node.js 버전을 지원해야 합니다.
- HT HomeService 웹사이트(`www2.hthomeservice.com`)에서 사용하는 계정

Homebridge 1.8.5~1.11.0에서는 Node.js 22를 사용하세요. Homebridge 1.11.1 이상은 Node.js 24도 지원하며, Node.js 26은 최신 Homebridge 2.x에서 사용하세요.

## 설치 및 설정

Homebridge UI의 플러그인 화면에서 `@yylee/homebridge-hthomeservice`를 검색해 설치한 뒤, 설정 화면에 HT HomeService 계정과 비밀번호를 입력하고 Homebridge를 재시작하세요.

명령줄로 설치할 수도 있습니다.

```sh
npm install -g @yylee/homebridge-hthomeservice
```

설정 파일을 직접 편집한다면 `config.json`의 `platforms` 배열에 다음 항목을 추가하세요.

```json
{
  "platform": "HTHomeServicePlugin",
  "username": "<HT HomeService 계정>",
  "password": "<비밀번호>",
  "pollInterval": 30
}
```

`pollInterval`은 상태 갱신 간격(초)이며 기본 30초, 최소 15초입니다. 기기 상태가 홈 앱에 반영되기까지 갱신 간격과 서버 응답 시간만큼 지연될 수 있습니다.

## 지원 기기

| 기기            | 홈 앱 표시          | 지원 기능                                              |
| --------------- | ------------------- | ------------------------------------------------------ |
| 조명            | 조명                | 전원 켜기·끄기                                         |
| 환기            | 공기청정기          | 전원·3단 풍량. 풍량 0은 전원 끄기                      |
| 콘센트          | 콘센트              | 전원 켜기·끄기, 전력값에 따른 사용 여부 표시           |
| 일괄 스위치     | 스위치              | 켜짐=전체 소등, 꺼짐=소등 해제                         |
| 가스 밸브       | 스위치              | 열림·닫힘 상태 조회, 밸브 닫기                         |
| 가스/자동소화기 | 누수 센서·연기 센서 | 가스·화재 감지 상태 조회. 가스 감지는 누수 센서로 표시 |

‘가스 밸브: 닫기 전용’ 스위치는 켜짐이 열림, 꺼짐이 닫힘입니다. 스위치를 끄면 밸브를 닫습니다. 켜기를 눌러도 열기 명령은 보내지 않고 실제 상태로 되돌아갑니다. 다시 열려면 현장에서 조작해야 하며, 현장에서 연 상태는 다음 갱신 때 반영됩니다.

환기 자동 모드와 콘센트 자동 차단 설정은 지원하지 않습니다. 에어컨·난방은 홈 앱에 등록하지 않습니다.

서버에서 정상 연결 상태로 확인된 기기만 제어할 수 있습니다. 실제 장치 제어와 Homebridge/홈 앱 설치 환경에서의 검증은 아직 완료하지 않았습니다.

## 연결 및 기기 관리

서버에 일시적으로 접속하지 못하면 다음 갱신 주기에 다시 시도합니다. 일시적인 조회 실패나 목록 누락으로 기존 기기를 자동 삭제하지 않습니다. 영구적으로 제거한 기기는 Homebridge UI에서 캐시 액세서리를 직접 정리하세요.

이전 개발 버전에서 등록한 에어컨·난방 액세서리는 다음 시작 시 제거됩니다.

## 문제 신고

문제가 발생하면 [GitHub Issues](https://github.com/lseeker/homebridge-hthomeservice/issues)에 Homebridge·Node.js·플러그인 버전과 증상, 관련 로그를 남겨주세요. 계정·비밀번호·세션 쿠키 등 개인정보는 지워주세요.
