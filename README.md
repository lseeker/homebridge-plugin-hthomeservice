# Hyundai HT HomeService for Homebridge

HT HomeService 웹 API로 집의 기기 상태를 조회하고 HomeKit에 연결합니다.

## 지원 기능

| 기기 | HomeKit 연결 | 제어 범위 |
|---|---|---|
| 조명 | Lightbulb | 전원 |
| 환기 | 기존 AirPurifier 유지 | 전원·3단 풍량. 풍량 0은 전원 끄기 |
| 콘센트 | Outlet | 전원, 전력값으로 사용 여부 표시 |
| 일괄 스위치 | Switch | 켜짐=전체 소등, 꺼짐=소등 해제 |
| 가스/자동소화기 | LeakSensor + SmokeSensor | 가스·화재 감지 상태만 조회 |
| 엘리베이터·이벤트 센더 | HomeKit 등록 없음 | API에서 목록·상태 조회만 제공 |

에어컨(`aircon`)과 난방(`heating`)은 정식 지원 대상이 아니므로 HomeKit에 등록하거나 제어하지 않습니다. 이전 개발 버전에서 등록한 두 종류의 캐시 액세서리는 다음 시작 시 정리합니다. 별도 `hthomeservice` 라이브러리의 API 제공 범위와는 구분됩니다.

`UNKNOWN`/`INIT` 상태는 정상 연결로 간주하지 않으며, HomeKit 제어는 `NORMAL` 기기에만 허용합니다.

가스 밸브는 서버 속성 정보와 웹 화면의 값 해석이 충돌해 제어를 제공하지 않습니다. 환기 자동 모드·정지 풍량 쓰기, 콘센트 자동 차단 설정, 엘리베이터 호출 역시 확인되지 않은 명령을 보내지 않습니다.

Node.js 22.13 이상(22 계열) 또는 24 계열이 필요합니다.

## 설정

```json
{
  "platform": "HTHomeServicePlugin",
  "username": "<HT HomeService 계정>",
  "password": "<비밀번호>",
  "pollInterval": 30
}
```

Homebridge 설정 화면에서도 입력할 수 있습니다. `pollInterval`은 기본 30초, 최소 15초입니다. 종류별 상태 포함 목록을 사용해 여러 장치/특성의 조회를 공유하며, 읽기 캐시는 5초입니다. 실제 서버 응답에 따라 갱신에는 추가 시간이 걸릴 수 있습니다.

시작 시 서버에 접속하지 못해도 캐시 기기의 핸들러를 복원하고 다음 주기에 검색을 재시도합니다. 일시적인 목록 누락 때문에 기존 기기를 자동 삭제하지 않습니다. 영구적으로 제거한 기기는 Homebridge UI에서 캐시 기기를 직접 정리할 수 있습니다.

## 독립 API 라이브러리

통신·인증·응답 검증·상태 관리는 별도 프로젝트 `@yylee/hthomeservice`에서 제공합니다. 이 플러그인은 HomeKit 변환과 폴링·기기 등록을 담당합니다.

npm에 배포된 `@yylee/hthomeservice`의 `0.1.0`을 정확한 버전으로 고정해 사용합니다. 형제 폴더의 소스나 빌드 결과에 의존하지 않으며, 이 프로젝트에서 `npm ci`로 잠금 파일에 기록된 패키지를 설치할 수 있습니다.

라이브러리 업데이트는 새 버전 검토 후 `npm install --save-exact @yylee/hthomeservice@<버전>`으로 명시적으로 반영하고 `package-lock.json`도 함께 관리합니다. `npm run check:release`는 로컬 의존성이나 버전 범위가 남아 있는 상태의 배포를 막습니다. 라이브러리를 직접 사용할 때는 `@yylee/hthomeservice`에서 가져옵니다.

## 개발·검증

```sh
npm ci
npm run lint
npm test
```

`npm test`는 플러그인을 빌드하고 실제 HAP 객체로 기기 변환·액세서리 등록·캐시 복원을 검사합니다. 인증·HTTP·상태 관리 테스트는 라이브러리 프로젝트에서 실행합니다. 테스트에 실제 계정·세션 쿠키·집의 기기 식별자는 사용하지 않습니다.

실서버 GET 응답과 웹 프런트엔드의 요청 코드를 바탕으로 구현했으며 실제 장치 제어 및 Homebridge/홈 앱에서의 설치 검증은 수행하지 않았습니다. 스마트린 WebSocket 연결은 아직 구현하지 않았습니다. 상세 API 조사 자료와 분석 도구는 플러그인 저장소 밖의 `analysis` 폴더에 별도 보관합니다.
