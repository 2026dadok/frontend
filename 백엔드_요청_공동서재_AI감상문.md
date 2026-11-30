# 공동서재에도 AI 감상문 만들기 — 백엔드 요청

## 하고 싶은 것
나의 서재 책처럼 **공동서재 책도 "독다지와 함께"(AI 감상문)로 감상문을 만들고 싶습니다.**
만든 감상문은 나의 서재가 아니라 **공동서재 감상문**(`/shared-readings/{id}/reflections`)으로 저장되어야 합니다.

## 지금 왜 안 되나요?
AI 감상문은 두 단계로 동작합니다.

| 단계 | API | 공동서재에서 |
|---|---|---|
| 1. 대화 | `POST /api/v1/reviews/interview` | **됩니다.** 책 제목·저자·대화만 보내서 서재와 상관없음 |
| 2. 감상문 만들기 | `POST /api/v1/reviews/generate` | **안 됩니다** |

2단계가 안 되는 이유 (`ReviewService.generateAndSaveOnce`):
- `lib_book_id`(**나의 서재** 칸 번호)가 필수이고, `requireOwnedLibBook` 으로 내 서재 책인지 확인합니다.
- 만든 글을 `Review`(**나의 서재 감상문**)로 바로 저장합니다.

공동서재 책에는 `lib_book_id` 가 없고, 있더라도 나의 서재에 저장되어 버립니다.
그래서 지금은 공동서재 책을 다 읽으면 바로 "스스로 쓰기" 창으로 보내고 있습니다.

## 요청 (둘 중 편한 방법 하나)

### 방법 A — 공동서재 전용 AI 감상문 API (추천)
```
POST /shared-readings/{sharedReadingId}/reflections/ai
헤더: Authorization, Idempotency-Key (generate 와 같게: 같은 요청을 두 번 보내도 한 번만 만든다)
보냄: { "book_title": "...", "author": "...", "messages": [{ "role": "user" | "assistant", "content": "..." }] }
받음: { "reflectionId": 12, "content": "만든 감상문", "new_achievements": [] }
```
- 서버가 AI 서버로 감상문을 만든 뒤, **공동서재 감상문으로 저장**합니다 (`createReflection` 과 같은 저장).
- 확인할 것: 로그인한 사람이 이 공동서재의 참여자인지, 종료된 공동 읽기가 아닌지 (`createReflection` 과 같게).
- **하루 한 번 제한**: 공동서재 감상문은 하루 한 번이라, 오늘 이미 썼으면 AI 를 부르기 **전에** `409 "오늘의 감상문은 이미 작성했습니다."` 를 주세요. (AI 를 불러 글을 만든 뒤 저장에서 막히면 AI 사용량만 낭비됩니다)
- 제한·오류는 기존 generate 와 같게: messages 20개 이하, 1분에 2번(429), AI 서버 오류는 502/504.

### 방법 B — 저장하지 않고 글만 만들어 주는 API
```
POST /api/v1/reviews/draft
보냄: { "book_title", "author", "messages" }   (lib_book_id 없음)
받음: { "review_content": "만든 감상문" }
```
- 서버는 글만 만들어 돌려주고 **저장하지 않습니다.**
- 프론트가 받은 글을 기존 `POST /shared-readings/{id}/reflections { content }` 로 저장합니다.
- 단점: 오늘 이미 감상문을 썼는지 AI 를 부르기 전에 알 수 없어서, 글을 만든 뒤 저장 단계에서 409 가 날 수 있습니다.

## 프론트에서 할 일 (API 가 생기면)
- 타이머에서 공동서재 책을 다 읽으면 "독다지와 함께 / 스스로" 를 고르게 합니다 (지금은 바로 스스로 쓰기).
- AI 감상문 화면에서 공동서재 책이면 위 API 를 부르고, 결과를 공동서재 감상문 목록에 보여줍니다.
- API 주소·필드 이름이 위와 다르면 알려주세요. 그대로 맞추겠습니다.

## 참고 (지금 코드 위치)
- 나의 서재 AI 감상문: `ReviewController` `@PostMapping("/generate")` → `ReviewService.generateAndSave`
- 공동서재 감상문 저장: `SharedReadingController` `@PostMapping("/{sharedReadingId}/reflections")` → `SharedReadingService.createReflection` (하루 한 번 검사 포함)
