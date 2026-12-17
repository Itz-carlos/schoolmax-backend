# SchoolMax — School & Student Management System

Full-stack School & Student Management System built with **React (Vite)**, **Node.js / Express**, and **SQLite** (`node:sqlite`), featuring **Admission Number Login**, **Fee Structure & Statements**, **Memos with File Uploads**, **Direct Messaging**, **Results & Report Cards**, and **Granular Role-Based Access Control (RBAC)**.

## Key Features

- **School Admission Number Login & Account Creation**
  - Sign in using your **School Admission Number** (e.g., `ADM-2026-001`) or school email.
  - Create a student portal account to claim a pre-admitted record (e.g., `ADM-2026-005`) or register a new student profile; duplicate account creation is detected and directed to Sign In.
- **Authorized Personnel & Granular RBAC**
  - **Admin**: Full access across academics, finance, memos, messages, and per-user permission overrides.
  - **Bursar (Finance Officer)**: Manages Fee Structures, Fee Statements, Invoices, Payment Receipts, Memos, and Messages; blocked from academic exam grades and attendance.
  - **Teacher**: Manages assigned classes, attendance, exam results, memos, and messages; blocked from private student fee statements unless explicitly granted `fees:read`.
  - **Student**: Views own admission profile, results & letter grades, own fee statement, school fee structure, targeted memos, and messages.
  - **Parent**: Views linked children's results, attendance, fee statements, school fee structure, targeted memos, and messages.
- **Fee Structure & Fee Statements**: Grade-level term fee schedules, itemized student invoices, scholarships/discounts, payment receipts (`RCP-2026-...`), running balance, and printable statements.
- **Memos, Circulars & Uploads**: Upload memos with real file attachments (`multipart/form-data`), scoped by target audience (`all`, `student`, `parent`, `teacher`, `bursar`) and grade level, with authenticated downloads.
- **Messages**: Direct inbox/sent messaging between students/parents and school personnel with optional file attachments and unread indicators.

## Demo Accounts

| Role | Login Identifier (Admission No. / Email) | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@schoolmax.edu` | `Admin123!` |
| **Bursar (Finance)** | `bursar@schoolmax.edu` | `Bursar123!` |
| **Teacher** | `teacher@schoolmax.edu` | `Teacher123!` |
| **Student** | `ADM-2026-001` (or `student@schoolmax.edu`) | `Student123!` |
| **Parent** | `parent@schoolmax.edu` | `Parent123!` |
| **Unclaimed Admission (for testing Create Account)** | `ADM-2026-005` | *(choose on registration)* |

## Running Locally

```bash
cd /home/carlos/Desktop/schoolmax

# Development (two terminals)
npm run dev:backend     # API on http://localhost:4000
npm run dev:frontend    # Vite UI on http://localhost:5173 (proxies /api)

# Production single-server mode
npm run build
npm start               # Serves UI + API on http://localhost:4000
```

## Running Tests

```bash
npm test
```
