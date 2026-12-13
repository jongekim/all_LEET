# 기출문제 PDF Storage 보관

2026-09-18, 연결된 Supabase 프로젝트 `jkxxtyaanyhmjbdtybkp`의 기존 공개 버킷 `past-exams`에 워터마크 PDF **78개 · 1,292쪽 · 약 419.8 MiB**를 업로드했다.

## 파일 경로

- 객체 경로: `watermarked/v1/LEET-{학년도}-{과목}-{문형}.pdf`
- 09예비 학년도: `2009-preliminary`
- 과목: `verbal`, `reasoning`
- 문형: `odd`, `even`, 2027학년도 `single`
- 워터마크: `리트 채점은 all LEET`, 하단 중앙 9pt 연한 회색
- 2017 언어이해 짝수형은 사용자가 교체한 정상 PDF를 기준으로 만들었다.

공개 URL은 다음 형태다.

```text
https://jkxxtyaanyhmjbdtybkp.supabase.co/storage/v1/object/public/past-exams/watermarked/v1/LEET-2027-verbal-single.pdf
```

전체 파일의 URL·학년도·과목·문형·쪽수·용량·SHA-256은 [업로드 기록 JSON](../output/pdf/watermarked/supabase-upload-records.json)과 [CSV](../output/pdf/watermarked/supabase-upload-records.csv)에 있다. [최종 검증 기록](../output/pdf/watermarked/supabase-storage-verification.json)을 함께 보관한다.

## 접근과 검증

기존 공개 버킷과 RLS 정책을 유지했다. 공개 객체 URL의 다운로드는 인증이 필요하지 않다. `storage.objects`의 RLS는 활성화되어 있고, 현재 일반 사용자 쓰기 정책은 `community-post-images` 버킷에만 적용된다. 기출 파일 업로드는 로컬 작업의 관리자 자격 증명으로 Storage API를 호출했다. 관리자 키는 코드·문서·업로드 기록에 저장하지 않았다.

TUS 재개 업로드를 사용했으며 청크는 6 MiB, 덮어쓰기는 비활성화했다. MIME은 `application/pdf`, 캐시 기간은 31,536,000초다. 객체의 사용자 메타데이터에는 학년도·과목·문형·워터마크 문구·출력 SHA-256·원본 SHA-256을 기록했다. 정정본은 새 버전 경로에 올린다.

78개 전부 공개 URL에서 전체 파일을 내려받아 PDF 헤더·MIME·용량·SHA-256을 확인했다. 읽기 전용 DB 조회에서도 객체 78개의 용량·MIME·사용자 메타데이터 SHA-256이 일치했다.

## 웹앱 연결 상태

웹앱의 `pastExamDocuments.ts`는 위 업로드 기록의 공개 URL·파일명·실제 용량으로 워터마크 PDF 78개를 등록한다. 모든 형식은 PDF이고 출처 링크 및 HWP 안내는 제거했다. 열기 링크는 공개 URL, 다운로드 링크는 `?download=<파일명>`으로 Storage의 attachment 응답을 사용한다. 2017 언어이해 짝수형도 사용자가 교체한 정상 PDF 기반의 워터마크 파일을 참조한다. 이전 정적 원본 등록 기록은 [기출문제 파일 내역](past-exam-files.md)에 남아 있으며, 실제 원본은 `downloads/past-exams-original-archive/`로 옮겨 빌드에서 제외했다.

Storage 업로드는 웹앱 재배포 없이 완료되었다. 웹앱 연결 변경은 관련 테스트와 `npm run check`를 통과한 뒤 배포한다. `main` push는 배포를 시작하므로 명시적인 사용자 요청이 필요하다.

## R2 Standard 이전

2026-11-17 로컬 워터마크 PDF 78개의 PDF 서명·용량·SHA-256을 기존 업로드 기록과 전수 대조했다. 2026-12-12 R2 Standard 버킷 `all-leet-past-exams`에 78개를 올렸다. 2026-12-13 버킷을 비공개로 유지하면서 Worker `past-exam-pdf`에 `PAST_EXAM_PDFS`로 연결했다. Worker에서 78개를 다운로드해 총 440,169,064바이트와 각 파일의 SHA-256 일치를 확인했다. 대표 파일에서 `HEAD 200`, `Range 206`, 범위 초과 `416`, 목록 밖 경로 `404`와 다운로드 파일명도 검증했다. 운영 전환에는 아래의 Vercel 경로 설정을 사용한다.

1. Vercel의 `/watermarked/v1/:filename` 요청을 `past-exam-pdf.all-leet.workers.dev`의 동일 경로로 전달한다. 브라우저에는 `all-leet.vercel.app` 주소가 표시된다. Worker는 기출 목록의 경로에 대해 `GET`과 `HEAD`를 처리한다. 열기와 `?download=1` 응답은 각각 `inline`과 `attachment` 파일명을 제공한다.
2. Vercel의 해당 경로에는 `x-vercel-enable-rewrite-caching: 0`을 지정한다. v1.14.5에서는 Vercel 캐시가 구간 응답을 전체 파일 요청에 반환해 배포를 되돌렸다. Worker는 전체 PDF 응답을 Cloudflare 캐시에 저장하고 `Cache-Control: public, max-age=31536000, immutable`을 설정한다. 구간 요청은 R2에서 필요한 바이트를 읽어 `206`으로 응답한다. 파일 내용이 달라지면 새 버전 경로를 사용한다.
3. Vercel Preview 빌드에 `VITE_PAST_EXAM_PDF_ORIGIN=same-origin`을 지정한다. 열기·다운로드 링크는 배포 주소의 상대 경로를 사용한다. 같은 열기·다운로드 URL에 먼저 구간 요청을 보낸 뒤 전체 GET이 200으로 응답하고 원본 SHA-256과 일치하는지 확인한다. 실제 브라우저 열기·다운로드와 다른 앱 경로도 확인한다. 운영 빌드는 `.env.production`의 같은 값을 사용해 `all-leet.vercel.app`에서 파일을 제공한다. 값이 비어 있으면 앱은 기존 Supabase 주소를 사용한다.
4. 운영 배포 이후 실제 앱에서 열기·다운로드를 확인한다. 이전 Supabase 주소로 들어오는 요청은 해당 사용량에 남는다. PDF 응답은 Vercel의 전송 사용량에 포함된다. 운영 대시보드에서 Vercel의 전송 사용량과 Workers Free의 계정당 일일 10만 요청 한도를 확인한다.

2026-12-13 [Vercel Preview](https://all-leet-pjbaf3roc-jekims-projects-e62391e5.vercel.app/past-exams?year=2027&subject=verbal&type=odd)에서 Chrome Playwright로 2027학년도 언어이해 PDF 열기와 다운로드를 실행했다. 열기는 같은 Preview 도메인의 새 탭에서 15쪽 PDF를 표시했다. 다운로드 요청은 Vercel CDN 로그에서 `200`과 `HIT`를 기록했다. Playwright 세션의 Chrome은 최종 저장 단계에서 ‘조직에서 차단함’을 표시했다. 이어 디버깅 연결이 없는 일반 Chrome의 새 탭에서 같은 다운로드 버튼으로 저장에 성공했고, 저장된 파일의 7,598,097바이트와 SHA-256이 원본과 일치했다. 최초 차단을 일으킨 규칙은 확인되지 않았다.

[Cloudflare R2 Worker 바인딩](https://developers.cloudflare.com/r2/api/workers/workers-api-usage/) · [Vercel 외부 Rewrite](https://vercel.com/docs/routing/rewrites#rewrites-to-external-origins) · [Vercel 전송 사용량](https://vercel.com/docs/manage-cdn-usage) · [Workers 한도](https://developers.cloudflare.com/workers/platform/limits/)

## HWP 원본

신규 제공 대상은 [등록 목록](../src/utils/pastExamHwpManifest.json)의 55개이며 총 26,120,192바이트다. 권리자 이용허락이 확인된 원본 바이트만 R2 `all-leet-past-exams`의 `original-hwp/v1/`에 등록한다. 기존 `watermarked/v1/`의 PDF 객체, 공개 주소 및 캐시 설정을 유지한다.

Vercel은 `/original-hwp/v1/:filename`을 기존 Worker의 동일 경로로 전달한다. Worker는 등록된 파일에 `GET`과 `HEAD`를 제공하며 파일명과 첨부 저장 응답을 반환한다. Vercel rewrite 캐시를 끄고 브라우저 캐시는 5분으로 유지한다. 공개 전 전체 GET의 SHA-256·용량과 HEAD의 파일명을 확인한다. 파일을 정정할 때는 새 버전 경로를 등록한다.
