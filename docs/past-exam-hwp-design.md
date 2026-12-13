# 기출문제 PDF·HWP 제공 설계

2026-12-13 · 출시 설계

## 변경 범위

서비스에서 제공 중인 **워터마크 PDF 78개는 현재 파일과 열기·다운로드 주소를 그대로 사용한다.** `watermarked/v1/`에 저장된 기존 PDF 객체의 바이트, 메타데이터, 캐시 설정을 유지한다. 신규 업로드 범위는 검증을 마친 HWP 원본과 `original-hwp/v1/` 경로로 한정한다. HWP는 워터마크 가공 없이 확보한 바이트 그대로 제공한다. [현재 워터마크 PDF 제공 내역](past-exam-storage.md)

## 확보 범위

| 학년도 | 공식 LEET 자료실의 문제지 | HWP 공개 범위 제안 |
| --- | --- | --- |
| 09예비 및 2009~2021 | 언어이해·추리논증 각각 홀수형·짝수형 HWP | 56개를 확보했고, 2017학년도 언어이해 짝수형을 제외한 **55개**를 1차로 등록한다. |
| 2022~2024 | 언어이해·추리논증 각각 홀수형·짝수형 PDF | PDF 제공. |
| 2025~2026 | 언어이해·추리논증 각각 홀수형·짝수형 PDF | 두 과목의 홀·짝수형 HWP **8개**는 외부 보존본이다. 당시 공식 배포본과의 동일성 및 재배포 근거를 확인한 뒤 추가한다. |
| 2027 | 과목당 단일 문형 PDF. 정답표 첨부만 HWP. | 두 과목 모두 PDF 제공. |

공식 게시물에서 홀수형 HWP 28개를 내려받아 OLE 서명과 HWP 파일 식별 문자열을 검사하고 SHA-256을 기록했다. 총 13,469,696바이트이며 파일·게시물 주소·첨부명·해시는 로컬 `downloads/past-exams-official-odd-hwp/records.json`에 있다. 기존 짝수형 HWP 28개의 해시는 [원본 보관 내역](past-exam-files.md) 및 변환 기록과 모두 일치했다. 두 보관소는 로컬 `downloads/`에 있다. 출시 대상의 해시와 게시물 번호는 [등록 목록](../src/utils/pastExamHwpManifest.json)에서 관리한다. [공식 기출문제 목록](https://leet.uwayapply.com/gichul/BoardList.htm?board_id=84) · [09예비 언어이해](https://leet.uwayapply.com/gichul/BoardView.htm?board_id=84&board_seqnum=23011) · [2021 추리논증](https://leet.uwayapply.com/gichul/BoardView.htm?board_id=84&board_seqnum=75257) · [2022 언어이해](https://leet.uwayapply.com/gichul/BoardView.htm?board_id=84&board_seqnum=78850) · [2027 언어이해](https://leet.uwayapply.com/gichul/BoardView.htm?board_id=84&board_seqnum=86672)

2025·2026학년도 외부 첨부 8개도 모두 실제 HWP 바이트를 반환했다. 게시물은 공식 LEET 사이트를 출처로 적고 있으며, 현재 공식 자료실의 문제지 첨부는 두 해 모두 PDF다. 2025·2026은 출처 확인이 끝날 때까지 PDF를 제공한다. [2025 언어이해 외부 보존본](https://ceoparkjh.tistory.com/1160) · [2025 추리논증 외부 보존본](https://ceoparkjh.tistory.com/1161) · [2026 언어이해 외부 보존본](https://ceoparkjh.tistory.com/1302) · [2026 추리논증 외부 보존본](https://ceoparkjh.tistory.com/1303) · [2025 공식 언어이해](https://leet.uwayapply.com/gichul/BoardView.htm?board_id=84&board_seqnum=84810) · [2026 공식 언어이해](https://leet.uwayapply.com/gichul/BoardView.htm?board_id=84&board_seqnum=85780)

2017학년도 언어이해는 공식 게시물에 두 문형 모두 수정본 HWP가 있다. 짝수형의 현재 공식 첨부는 로컬 HWP와 바이트가 일치한다. 서비스의 짝수형 PDF는 변환본을 교체한 이력이 있으므로 공개 전에 현재 PDF와 HWP의 지문·문항·선지·도표 및 정답 버전을 대조한다. 대조 결과는 HWP 공개 여부에만 반영한다. [공식 수정본](https://leet.uwayapply.com/gichul/BoardView.htm?board_id=84&board_seqnum=60542) · [PDF 교체 기록](../output/pdf/README.md)

## 화면 제안

기존 `/past-exams`에서 학년도·과목·문형을 고르면 같은 문제지 카드에 해당 조합의 파일을 표시한다. HWP가 등록된 조합에서는 기존 PDF 행 바로 아래에 `HWP 원본`과 `HWP 다운로드`를 추가한다. 카드의 형식 표시는 해당 조합에 맞춰 `PDF` 또는 `PDF · HWP`로 표시한다. HWP 다운로드는 브라우저에서 바로 시작한다. 기존 PDF의 새 탭 열기와 다운로드, 저작권 안내를 그대로 사용한다.

| 선택 예시 | 문제지 카드의 동작 |
| --- | --- |
| 2021학년도 언어이해 홀수형 | `PDF 열기` · `다운로드` / `HWP 다운로드` |
| 2021학년도 추리논증 짝수형 | `PDF 열기` · `다운로드` / `HWP 다운로드` |
| 2022학년도 언어이해 홀수형 | `PDF 열기` · `다운로드` |
| 2027학년도 언어이해 단일 문형 | `PDF 열기` · `다운로드` |

HWP 행은 기존 파일 행 스타일과 키보드 포커스를 재사용한다. 모바일에서는 PDF 행 아래에 표시한다. 실제 화면 변경의 승인 범위는 문제지 카드 안의 형식 표시와 HWP 행이다.

## 데이터와 파일 제공

1. **문제지 한 건에 파일을 연결한다.** `학년도 + 과목 + 문형`이 문제지 키다. [PDF 등록 목록](../src/utils/pastExamDocuments.ts)을 78개 문제지의 기준으로 사용하고, 공개 HWP 목록을 같은 키로 연결한다. HWP 목록에는 버전이 포함된 객체 키, 파일명, 바이트 수, SHA-256을 기록한다. 확보·검수 기록에는 공식 게시물 주소와 실제 첨부명도 보관한다. 빌드 시 중복 HWP, PDF와 연결되지 않는 HWP, 파일명이나 문형이 키와 다른 항목을 검사한다.
2. **기존 기출 파일 인프라를 사용한다.** 공개가 결정된 HWP를 비공개 R2 `all-leet-past-exams`의 `original-hwp/v1/LEET-2021-verbal-odd.hwp` 형태로 올린다. Vercel의 동일 경로를 기존 Worker로 전달하고, Worker는 공개 목록에 등록된 객체만 제공한다. 기존 PDF 경로와 구간 응답 처리를 유지한다. HWP 링크는 PDF 호스트 설정과 독립적으로 활성화하고, 운영 문제지 78개의 사전 렌더링과 사이트맵은 같은 URL을 사용한다. 데이터베이스나 인증 연결이 필요 없는 구조다. [현재 PDF 제공 구조](past-exam-storage.md) · [Cloudflare R2 바인딩](https://developers.cloudflare.com/r2/api/workers/workers-api-usage/) · [Vercel 외부 rewrite](https://vercel.com/docs/routing/rewrites#rewrites-to-external-origins)
3. **HWP 다운로드 응답을 고정한다.** HWP는 `GET`·`HEAD`, `Content-Disposition: attachment`와 `.hwp` 파일명, `Content-Type: application/octet-stream`, `X-Content-Type-Options: nosniff`를 적용한다. HWP에는 짧은 브라우저 캐시를 적용하고 해당 Vercel rewrite의 응답 캐시는 끈다. HWP 정정본은 새 버전 주소로 올린다. [HTTP attachment](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Disposition) · [Vercel rewrite 캐시 해제](https://vercel.com/docs/routing/rewrites#disabling-caching-for-rewrites-to-external-origins)

첫 배포에서는 관리자 대시보드의 기존 PDF 클릭 지표를 그대로 사용한다. HWP 클릭 계측이 필요해지면 수집 계약과 관리자 표시를 함께 확장한다. [기존 이벤트 계약](../supabase/functions/_shared/analytics-contract.ts)

## 공개 및 검증 순서

1. 공개 전 원본 재배포 범위를 확인한다. 파일마다 공식 게시물과 표지의 학년도·과목·문형, 본문과 첨부 상태를 확인한다. 기존 홀수형 PDF는 다른 경로로 수집한 파일이므로 문제 번호, 지문·선지·도표와 최종 정답 버전을 비교한다. 불일치한 조합의 HWP 공개를 보류한다.
2. 검증된 HWP 원본만 R2의 `original-hwp/v1/` 아래에 올리고 준비된 Worker 경로를 확인한다. 각 HWP를 내려받아 응답 상태·파일명·용량·SHA-256을 원본과 대조한다. 존재하지 않거나 공개 목록에서 빠진 객체는 `404`로 응답해야 한다.
3. Vercel Preview에서 홀수형·짝수형 각 두 과목, 09예비, 2017 수정본, 2022 PDF 및 2027 단일 문형을 확인한다. 모바일과 데스크톱에서 HWP 저장을 확인하고 자바스크립트를 끈 사전 HTML에서도 동일한 링크가 노출되는지 검사한다. 기존 PDF 78개의 열기·다운로드 주소를 기존 등록 목록과 대조한다. 대표 PDF는 읽기 전용으로 확인한다. 구간 요청 뒤 같은 주소의 전체 GET이 `200`을 반환하고 파일의 SHA-256이 기존 워터마크 PDF와 일치해야 한다. `npm run check` 및 기출 Playwright 검증 후 운영 배포를 준비한다.
4. 화면의 HWP 링크는 배포 설정을 꺼서 회수할 수 있게 한다. 직접 주소까지 중지해야 하는 파일은 Worker 공개 목록에서도 제거하고 캐시 만료를 확인한다. 이미 이용자가 저장한 파일은 회수 대상에서 제외한다.
