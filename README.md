# Crowdbash

Live football and cricket watchalongs: voice rooms with a host and stage, spoiler-free sync, live scores and fan chat.

## Quick Start

### Backend
```bash
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Fill in your .env values
uvicorn app.main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm install
cp .env.example .env.local
# Fill in your .env.local values
npm run dev
```

### Database
Run `backend/migrations/001_initial_schema.sql` against your Neon PostgreSQL database.

## Environment Variables

See `backend/.env.example` and `frontend/.env.example`.

## Watchalong voice rooms

1. Create a LiveKit Cloud project and set `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` on the backend. Voice stays off until all three are set; chat and scores work without it.
2. Set `WATCH_HOST_EMAILS` to the verified emails that may host. Hosts can host any room.
3. Create a match room in `/admin` as before and share its link.

On match day the host joins, taps **Set match clock**, and sets it again after half-time.

Removals and stage roles are kept per match in Redis, with an in-process copy for chat, so run a single backend process (the WebSocket rooms already need this).

## Fantasy league

Hidden by default, with code and data intact. To bring it back, set `VITE_FANTASY_ENABLED=true` on the frontend and `FANTASY_ENABLED=true` on the backend.

## Architecture

- **Frontend**: React 18 + Vite + TypeScript + Tailwind + Zustand
- **Backend**: Python FastAPI + WebSockets
- **Database**: PostgreSQL on Neon
- **Cache/Leaderboard**: Upstash Redis
- **Auth**: Supabase Auth
- **Cricket Data**: CricAPI
- **Quiz AI**: Google Gemini 2.5 Flash
- **Voice**: LiveKit
- **Payments**: Razorpay

## Keys to Obtain Before Running

| Service | Where to get | Free tier |
|---|---|---|
| CricAPI key | https://cricapi.com | 100 calls/day |
| Gemini API key | https://aistudio.google.com | 15 RPM free |
| Supabase project | https://supabase.com | 50k MAU free |
| Neon database | https://neon.tech | 0.5 GB free |
| Upstash Redis | https://upstash.com | 10k req/day free |
| Razorpay | https://razorpay.com | 2% per txn, no monthly fee |

---

*Built by Rakesh*
