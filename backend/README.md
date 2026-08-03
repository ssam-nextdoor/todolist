# QUEST LOG API

MongoDB + Express. QUEST LOG 웹앱의 **캘린더 할 일** 형식에 맞춘 API입니다.

## 할 일 데이터 형식

```json
{
  "id": "6789...",
  "title": "회의",
  "date": "2026-07-31",
  "time": "10:00",
  "completed": false
}
```

## 실행

```bash
cd backend
cp .env.example .env
npm install
npm run dev
```

MongoDB가 로컬에서 먼저 실행 중이어야 합니다.

## API

| 방법 | 주소 | 설명 |
|---|---|---|
| GET | `/api/todos` | 전체 목록 |
| GET | `/api/todos?date=2026-07-31` | 그날만 |
| GET | `/api/todos/:id` | 하나 |
| POST | `/api/todos` | 추가 `{ title, date, time? }` |
| PUT | `/api/todos/:id` | 수정 `{ title?, date?, time?, completed? }` |
| DELETE | `/api/todos/:id` | 삭제 |

## POST 예시

```bash
curl -X POST http://localhost:5000/api/todos \
  -H "Content-Type: application/json" \
  -d '{"title":"운동","date":"2026-07-31","time":"07:00"}'
```
