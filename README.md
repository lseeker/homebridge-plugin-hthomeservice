# Hyundai HT HomeService for Homebridge

HT HomeService 웹 인터페이스로 조명과 전열교환기를 연결하는 Homebridge 플러그인입니다.

## 설정

```json
{
  "platform": "HTHomeServicePlugin",
  "username": "<HT HomeService 계정>",
  "password": "<비밀번호>"
}
```

Homebridge 설정 화면에서도 계정 정보를 입력할 수 있습니다. 현재 기기 등록은 조명과 환기를 지원하며, 난방은 통신 계층의 상태 조회만 구현되어 있습니다.

## 개발

```sh
npm ci
npm run lint
npm test
```

`npm test`는 TypeScript 빌드 후 로컬 가짜 서버로 인증·제어 흐름을 확인합니다. 실서버 로그인이나 실제 장치 제어는 하지 않습니다.

## 통신 모듈과 조사 문서

HT 통신 코드는 Homebridge와 독립적인 `src/ht` 모듈로 분리했습니다. 외부 어댑터는 빌드된 패키지의 `@yylee/homebridge-hthomeservice/ht` 진입점을 사용할 수 있습니다. 이번 변경은 아직 배포되지 않았습니다.

- [API 및 추가 제어 항목 조사](../analysis/API.md)
- [스마트린 WebSocket 분석](../analysis/websocket-analysis.md)
- [코드 구조와 사용 예제](../analysis/architecture.md)
- [앱 분석 근거](../analysis/smartlynn-evidence.json)

API 문서는 기존 구현과 로컬 앱 파일의 정적 분석을 바탕으로 합니다. 스마트린 WebSocket 연결은 아직 구현하지 않았으며, HT 웹 계정과 인증을 공유하는지도 확인되지 않았습니다.
