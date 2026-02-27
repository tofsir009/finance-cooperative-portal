# Finance Cooperative Portal

A full-stack web application for managing finance cooperative organizations — member contributions, investments, loans, governance, and real-time notifications.

Built and maintained by **Tofsir**.

---

## Features

### Member Management
- Member registration with NID verification and photo upload
- Dual-language profiles (Bangla + English name)
- Member ID system (e.g. SYN-001) with share-based model
- Role system: Super Admin, Admin, Finance Admin, Member
- Member release workflow with configurable asset retention policy

### Financial Operations
- **Contributions** — Monthly contribution tracking per cycle
- **Multi-Holder Accounts** — Bank accounts and personal holder wallets
- **Investments** — Portfolio tracking with unrealized & realized P&L per investment
- **Loans** — Loan requests, approval workflow, repayment schedule
- **Distributions** — Dividend / profit payout system with per-member payouts
- **Expenses** — Organizational expense tracking linked to holder accounts
- **Emergency Fund** — Dedicated fund with credit / debit transaction history

### Governance
- **Discussions** — Forum-style threads with flat comment system and `@mention` support
- **Polls** — Voting system with real-time results and decision logging
- **Announcements** — Pinnable discussion posts

### Notifications
- Real-time notification bell (per-user unread count)
- System-wide activity triggers: new discussions, comments, polls, investments, payments

### Reporting & Analytics
- Dashboard with live financial overview (liquid fund, P&L, investment status)
- Monthly collection reports
- Investment entry P&L breakdown
- Member contribution history and due amounts
- Annual summary reports
- PDF export

---

## Tech Stack

| Category | Technology |
|---|---|
| Framework | Next.js 16 (App Router) |
| Language | TypeScript |
| Database | PostgreSQL via Prisma ORM |
| Authentication | NextAuth.js v4 |
| UI Components | shadcn/ui |
| Styling | Tailwind CSS v4 |
| Deployment | Vercel |

---

## Getting Started

### Prerequisites

- Node.js 18 or higher
- A PostgreSQL database — [Neon](https://neon.tech) (free tier works great) or [Supabase](https://supabase.com)
- npm

### 1. Clone the repository

```bash
git clone https://github.com/tofsir009/finance-cooperative-portal.git
cd finance-cooperative-portal
npm install
```

### 2. Configure environment variables

```bash
cp .env.example .env
```

Open `.env` and fill in your values. At minimum you need:
- `DATABASE_URL` — your PostgreSQL connection string
- `NEXTAUTH_SECRET` — a strong random string (run `openssl rand -base64 32`)
- `NEXTAUTH_URL` — `http://localhost:3000` for local dev

### 3. Set up the database

```bash
# Generate the Prisma client
npx prisma generate

# Push schema to your database (creates all tables)
npx prisma db push

# Seed with demo data
npx prisma db seed
```

### 4. Run the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

---

## Demo Credentials

After seeding the database you can sign in with:

| Role | Username / Email | Password |
|---|---|---|
| Super Admin | `SYNERZY-SA` | `admin123` |
| Admin | `rahim@example.com` | `password123` |
| Finance Admin | `karim@example.com` | `password123` |
| Member | `farida@example.com` | `password123` |

> **Warning:** Change all passwords before any production use.

---

## Deployment

### One-click deploy to Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/tofsir009/finance-cooperative-portal)

1. Click the button or import the repo in your [Vercel dashboard](https://vercel.com)
2. Add all environment variables from `.env.example`
3. Deploy — Vercel will run `prisma generate` automatically on each build

### Self-hosted / Docker

The app outputs standalone mode when `VERCEL` env is not set:

```bash
npm run build
npm start
```

---

## Project Structure

```
src/
├── app/
│   ├── (dashboard)/          # All authenticated pages
│   │   ├── page.tsx          # Main dashboard
│   │   ├── members/          # Member management
│   │   ├── investments/      # Investment portfolio
│   │   ├── loans/            # Loan management
│   │   ├── discussions/      # Forum & comments
│   │   ├── polls/            # Governance voting
│   │   ├── reports/          # Financial reports
│   │   ├── holders/          # Holder account management
│   │   ├── expenses/         # Expense tracking
│   │   ├── transfers/        # Fund transfers
│   │   └── profile/          # Member profile
│   ├── api/                  # Next.js Route Handlers (REST API)
│   ├── login/                # Auth pages
│   └── sa/                   # Super Admin panel
├── components/ui/            # shadcn/ui components
└── lib/                      # Shared utilities (auth, prisma, notifications)
prisma/
├── schema.prisma             # Full database schema
└── seed.ts                   # Demo data seeder
```

---

## Environment Variables

See `.env.example` for the full list. The table below summarizes each variable:

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `POSTGRES_DATABASE_URL` | Yes | Same as DATABASE_URL (used by some utilities) |
| `NEXTAUTH_SECRET` | Yes | Secret for NextAuth session signing |
| `NEXTAUTH_URL` | Yes | Public base URL of the app |
| `DB_MODE` | No | `postgres` (default) or `sqlite` |
| `AUTH_JWT_PRIVATE_KEY` | No | RS256 private key for JWT tokens |
| `AUTH_JWT_PUBLIC_KEY` | No | RS256 public key for JWT tokens |
| `NID_ENCRYPTION_KEY` | No | AES-256-GCM key for NID field encryption |

---

## Contributing

Contributions, issues, and feature requests are welcome.

1. Fork the project
2. Create your feature branch: `git checkout -b feature/my-feature`
3. Commit your changes: `git commit -m 'Add my feature'`
4. Push: `git push origin feature/my-feature`
5. Open a Pull Request

Please open an issue first to discuss significant changes.

---

## Author

**Tofsir**

---

## License

[MIT](LICENSE) — free to use, modify, and distribute.
