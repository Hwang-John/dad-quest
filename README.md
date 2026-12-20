# 아빠 출산 준비 퀘스트

> 외부 사용자에게 공개하려면 [공개 배포 TODO](TODO_PUBLIC_RELEASE.md)를 먼저 확인하세요.

출산 준비 체크리스트를 게임처럼 하나씩 클리어하는 웹앱이에요. 부부가 각자 로그인해서 같은 가족 공간의 기록을 실시간으로 함께 봐요.

- 화면: GitHub Pages (무료, HTTPS)
- 로그인과 데이터: Supabase (무료 플랜으로 충분해요)
- 배포 주소 예시: `https://hwang-john.github.io/dad-quest/`

---

## 현재 설정 상태 (2026-12-20)

- ✅ Supabase 프로젝트 `dad-quest` (서울 리전) 생성 완료
- ✅ `supabase/schema.sql` 적용 완료, Supabase 보안 점검(Security Advisor) 확인 완료
- ✅ `config.js`에 프로젝트 주소와 publishable 키 입력 완료
- ⬜ 3단계 로그인 보안 설정 (Supabase 대시보드에서 직접)
- ⬜ 4단계 3번 GitHub Pages 켜기

> 처음부터 다시 설치하는 경우에만 아래 1~2단계를 따라 하세요.

## 1. Supabase 프로젝트 만들기

1. https://supabase.com 에 가입하고 **New project**를 누르세요.
2. Region은 **Northeast Asia (Seoul)**, Database Password는 길고 복잡하게 정하세요. 이 비밀번호는 앱에 넣지 않아요.
3. 프로젝트가 만들어지면 왼쪽 메뉴 **SQL Editor**를 열어요.
4. 이 저장소의 `supabase/schema.sql` 내용을 전부 붙여넣고 **Run**을 누르세요. 여러 번 실행해도 안전해요.

## 2. 앱에 Supabase 연결하기

1. Supabase **Project Settings → API**(또는 **API Keys**)로 가세요.
2. `config.js`를 열어 두 값을 채우세요.

```js
window.APP_CONFIG = {
  supabaseUrl: 'https://xxxxxxxx.supabase.co',   // Project URL
  supabaseKey: 'sb_publishable_...'              // publishable 키 또는 anon public 키
};
```

> ⚠️ **service_role / secret 키는 절대 넣지 마세요.** publishable(anon) 키는 공개돼도 되는 키라서 GitHub에 올려도 괜찮아요. 데이터는 DB의 보안 정책(RLS)이 지켜요.

## 3. 로그인 보안 설정 (Supabase → Authentication)

| 메뉴 | 설정 |
|---|---|
| **URL Configuration → Site URL** | `https://hwang-john.github.io/dad-quest/` |
| **URL Configuration → Redirect URLs** | 위와 같은 주소 추가 |
| **Sign In / Providers → Email** | **Confirm email** 켜기 |
| 같은 화면 비밀번호 설정 | 최소 길이 **8**, 조건 **소문자·대문자·숫자** 이상 선택 |
| **두 분 가입이 끝난 뒤** | **Allow new users to sign up** 끄기 → 다른 사람이 아예 가입할 수 없게 돼요 |

## 4. GitHub Pages로 배포하기

1. https://github.com/new 에서 저장소 이름을 `dad-quest`로 만들어요. 무료 계정에서 Pages를 쓰려면 **Public**이어야 해요. 코드만 올라가고 우리 기록은 Supabase에 있어서 공개돼도 괜찮아요.
2. 이 폴더의 파일을 모두 올려요. 웹에서는 **Add file → Upload files**에 폴더 안 파일을 끌어다 놓으면 돼요. `vendor/`, `supabase/` 폴더도 함께 올려야 해요.
   ```bash
   # 터미널을 쓴다면
   git init && git add . && git commit -m "첫 배포"
   git branch -M main
   git remote add origin https://github.com/Hwang-John/dad-quest.git
   git push -u origin main
   ```
3. 저장소 **Settings → Pages → Build and deployment**에서 Source를 **Deploy from a branch**, Branch를 **main / (root)**로 저장해요.
4. 1~2분 뒤 `https://hwang-john.github.io/dad-quest/`로 접속하세요.

## 5. 처음 사용하기

1. **아빠**: 회원가입 → 메일 인증 → 로그인 → **새 가족 공간 만들기**
2. **기록·배지** 탭에서 **초대 코드**(10자리)를 복사해 아내에게 보내요. 코드는 7일 동안 유효하고, 만료되면 **새 코드**를 누르면 돼요.
3. **아내**: 회원가입 → 메일 인증 → 로그인 → **초대 코드로 참여하기**
4. 두 분 다 들어왔으면 3단계 표의 마지막 줄대로 **새 가입을 막아** 두세요.
5. 휴대폰에서는 브라우저 메뉴의 **홈 화면에 추가**를 누르면 앱처럼 쓸 수 있어요.

---

## 보안 설계

- **행 수준 보안(RLS)**: 모든 테이블에서 같은 가족 공간 구성원만 읽고 쓸 수 있어요. 로그인하지 않은 사용자는 테이블에 접근 권한 자체가 없어요.
- **가족 공간 보호**: 공간 생성과 참여는 서버 함수로만 할 수 있어요. 구성원 테이블에 직접 넣어서 남의 공간에 끼어드는 건 막혀 있어요. 초대 코드는 무작위 10자리이고, 7일 뒤 만료되며, 공간당 최대 4명이에요.
- **위조 방지**: 누가 언제 수정했는지는 서버 트리거가 기록해서, 클라이언트가 바꿀 수 없어요.
- **입력 검증**: 미션 ID 형식, 메모 2,000자, 제목 120자 제한을 DB에서도 검사해요. 화면은 모든 사용자 입력을 이스케이프해서 스크립트 삽입(XSS)을 막아요.
- **콘텐츠 보안 정책(CSP)**: 스크립트는 이 사이트 파일만 실행돼요. Supabase 라이브러리도 CDN이 아니라 `vendor/`에 넣어 두었어요(v2.120.1, MIT).
- **비밀 키 없음**: 저장소에는 공개용 키만 있어요.

### 개발 중 시험한 것
- 실제 PostgreSQL 16에서 스키마를 두 번 연속 실행했어요.
- 공격 시나리오를 시험했어요: 로그인 안 한 사용자 접근, 모르는 사람의 읽기·쓰기·삭제·구성원 추가, 잘못되거나 만료된 초대 코드, 작성자 위조, 잘못된 값 입력, 정원 초과. 모두 막혔어요.
- 가짜 서버로 브라우저 흐름 27단계를 시험했어요: 가입·로그인·공간 생성·미션 체크·메모·직접 추가·삭제·주말 점검·새로고침 유지·로그아웃·아내 참여. 휴대폰 폭(390px)에서 모두 통과했어요.

## 문제 해결

- **인증 메일 링크를 누르면 localhost로 가요** → 3단계의 Site URL과 Redirect URLs를 확인하세요.
- **인증 메일이 안 와요** → Supabase 기본 메일 발송은 시간당 보낼 수 있는 수가 적어요. 잠시 뒤 다시 시도하거나, Authentication → SMTP에서 자체 메일 서버를 연결하세요.
- **"설정이 필요해요" 화면이 떠요** → `config.js` 값을 확인하세요.
- **한동안 안 썼더니 접속이 안 돼요** → 무료 프로젝트는 오래 쓰지 않으면 일시 정지될 수 있어요. Supabase 대시보드에서 다시 켜세요.

## 파일 구성

```
index.html              화면
app.js                  앱 로직 (로그인, 가족 공간, 동기화)
data.js                 미션 목록과 2027 정책 정보
config.js               Supabase 주소와 공개 키 (직접 입력)
vendor/                 Supabase 라이브러리 (내장)
supabase/schema.sql     DB 테이블과 보안 정책
icon.svg, *.png, manifest.webmanifest   홈 화면 아이콘
```
