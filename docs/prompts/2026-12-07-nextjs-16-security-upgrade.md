# Next.js 16 보안 업그레이드

- 작성일: 2026-12-07
- 관련 이슈: https://github.com/2026-F/frontend/issues/118

## 목적

지원이 종료된 Next.js 14.2.5와 App Router 서비스 거부 취약점에 대응한다. 운영 배포의 실제 버전은 확인되지 않았다.

## 핵심 요청

요약: Next.js 16의 최신 안정 보안 패치로 업그레이드하고 관련 의존성과 호환성을 조정한다. 배포 환경을 확인하고 검증 결과와 남은 사항을 보고한다.

## 선택과 이유

| 검토한 방법 | 선택 | 이유 |
| --- | --- | --- |
| Next.js 16 최신 안정 버전 | 채택 | 사용자 선택. 작업 시점 npm의 최신 안정 버전 16.5.1 |
| Next.js 14.2.35 | 제외 | 해당 공지의 완화 버전이나 14.x는 지원 종료 |
| Webpack 유지 | 채택 | 기존 번들러 유지. 이 환경에서 Turbopack은 내부 포트 바인딩 제한으로 빌드 실패 |
| 신규 React lint 규칙을 오류로 적용 | 보류 | 기존 코드에서 39개 오류 발생. 세 규칙을 경고로 표시하고 별도 정리 필요 |

## 반영 내용

- Next.js와 eslint-config-next 16.5.1, React와 React DOM 19.3.1 및 React 타입으로 변경하고 lockfile 갱신.
- 페이지의 params와 searchParams 비동기 처리, React 19 타입 변경 반영.
- ESLint flat config와 CLI로 전환. Webpack 별칭은 tsconfig 경로 설정으로 대체.
- Next.js가 tsconfig의 JSX 설정과 개발 타입 경로를 갱신.

## 검증

| 확인 항목 | 방법 | 결과 |
| --- | --- | --- |
| 의존성 | npm ls | Next.js 16.5.1, React 19.3.1 확인 |
| 타입 | npx tsc --noEmit | 통과 |
| lint | npm run lint | 통과. 기존 코드에 대한 경고 51개 |
| 빌드 | Node 20.20.2에서 next build --webpack | 통과. TypeScript 검사 포함 |
| 의존성 보안 | npm audit | 취약점 6건: critical 1, high 4, moderate 1. 별도 의존성에서 발생 |

미검증: 운영 배포 버전, 실제 API와 브라우저 화면 및 Playwright 회귀 테스트. 로컬 Node 26에서는 Next.js의 TypeScript 설정 읽기에 실패했다. Turbopack은 실행 환경의 포트 바인딩 제한으로 검증하지 못했다.

## 남은 작업

- 운영 배포 커밋과 설치된 Next.js 버전을 확인하고 수정 사항 배포 후 재확인.
- npm audit의 나머지 의존성 취약점과 신규 React lint 경고를 검토하고 정리.
- CI 및 실제 API, 주요 화면과 방송·결제 흐름을 회귀 검증.

## 2026-12-07 추가 검증과 CI

- 사용자 요청: 검증과 배포 절차 및 Vercel 관련 점검 진행.
- GitHub Actions와 README의 기준 Node 버전을 24로 변경했다. Vercel의 실제 Node 설정은 팀장 계정 접근이 필요해 미확인이다.
- Node 24.23.0에서 `npm ci`, `npm run lint`, `npm run build` 통과. lint 경고는 51개다.
- Playwright 8개 통과. 검색 쿼리, 기획전, 잘못된 작품·경매 ID, 방송 대기 상태, 주문 상세와 기존 주문 권한·재시도 테스트를 포함한다. API는 모의 응답을 사용했다.
- GitHub Actions 활성화와 최근 PR 성공 기록을 확인했다. 브랜치 보호 설정은 GitHub 연동의 권한 부족으로 미확인이다.
- 실제 작품·경매 데이터, IVS 방송 연결, 결제와 실제 API, Vercel Preview 및 운영 배포는 미검증이다. 팀장 검토 후 병합하고 Vercel 설정과 배포를 확인해야 한다.

## 2026-12-08 라이브 회귀 검토

PR #127을 닫았다. 로컬에서 두 송출 화면의 권한 대기 중 이탈과 IVS 참여 실패 시 자원 정리를 수정했다. 방송 ID가 바뀌면 기존 화면의 상태와 연결을 정리한다. IVS SDK의 잠금 버전은 develop과 동일한 1.40.0이다.

Node 24에서 프로덕션 빌드가 통과했다. Chromium 회귀 테스트 12개가 통과했다. 브라우저에서 생성한 미디어 트랙과 모의 API로 두 송출 화면의 이탈, 경매 송출 토큰 실패 시 영상·음성 트랙 정지, 시청 실패 후 종료 상태 표시를 확인했다. 실제 두 기기 간 IVS 영상·음성 송수신 및 네트워크 재연결은 미검증이다.
