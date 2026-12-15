# TanDem (Mission Control)

**Couples Money Mastery, Ventures & Cash Flow System** — built with **Python on Cloudflare Workers**, **Cloudflare D1 (SQLite)**, **Cloudflare Workers Static Assets (React + Vite + Tailwind)**, and **Cloudflare Access (Zero Trust Email OTP)**.

## Architecture
- **Backend**: Python ASGI/FastAPI on Cloudflare Workers (`src/tandem/`)
- **Database**: Cloudflare D1 SQLite (`migrations/`), all monetary amounts stored in integer minor units (kobo/cents)
- **Frontend**: React + TypeScript + Vite + Tailwind CSS (`frontend/`)
- **Auth**: Cloudflare Access (`Cf-Access-Jwt-Assertion`) with local-dev/test adapter

## Development & Testing (TDD + Regression)
```powershell
# Backend tests & linter
uv sync --dev
uv run ruff check .
uv run pytest

# Frontend tests & build
cd frontend
npm install
npm test
npm run build
```

## Agile Branching Workflow
- `main`: Protected release branch (full regression + build green)
- `sprint-<N>/*`: Sprint integration branches
- `feat/s<N>-*`: Feature branches created from the active sprint branch
