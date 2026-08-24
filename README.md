# Hospital Backend — Core Foundation

This is the foundation layer of the hospital system backend: authentication,
role-based access, and patient/doctor profile management. It's built to plug
into the larger architecture (React frontend, n8n automation, AI layer) later.

## Stack
- Node.js + Express
- PostgreSQL (`pg` driver, raw SQL — no ORM, for full control)
- JWT auth with role-based middleware
- bcrypt for password hashing

## Setup

```bash
cd hospital-backend
npm install
cp .env.example .env
# edit .env with your real DATABASE_URL and a strong JWT_SECRET
npm run db:init   # applies src/db/schema.sql to your database
npm run dev        # starts on http://localhost:4000
```

You need a running PostgreSQL instance. Locally, the quickest option is:

```bash
docker run --name hospital-pg -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=hospital_db -p 5432:5432 -d postgres:16
```

## Roles

Four roles exist in `users.role`: `patient`, `doctor`, `reception`, `admin`.
- `patient` / `doctor` registrations auto-create a linked profile row
  (`patients` / `doctors` table) in the same transaction.
- `reception` / `admin` are staff accounts with no profile table (yet) —
  they act on behalf of patients/doctors via the API.

## Endpoints (so far)

### Auth
| Method | Route             | Access        | Description                          |
|--------|-------------------|---------------|---------------------------------------|
| POST   | /api/auth/register | Public        | Create user + role profile, returns JWT |
| POST   | /api/auth/login     | Public        | Returns JWT                          |
| GET    | /api/auth/me         | Authenticated | Returns decoded token info            |

**Register body example (patient):**
```json
{
  "email": "patient@example.com",
  "password": "secret123",
  "role": "patient",
  "profile": {
    "full_name": "Jane Doe",
    "date_of_birth": "1990-05-12",
    "gender": "female",
    "phone": "+92300...",
    "blood_group": "O+",
    "allergies": "Penicillin"
  }
}
```

**Register body example (doctor):**
```json
{
  "email": "doctor@example.com",
  "password": "secret123",
  "role": "doctor",
  "profile": {
    "full_name": "Dr. Ahmed Khan",
    "specialization": "Cardiology",
    "department_id": 2,
    "available_from": "09:00",
    "available_to": "17:00",
    "available_days": "Mon,Tue,Wed,Thu,Fri"
  }
}
```

All protected routes expect: `Authorization: Bearer <token>`

### Patients
| Method | Route              | Access                         |
|--------|--------------------|---------------------------------|
| GET    | /api/patients        | admin, reception, doctor       |
| GET    | /api/patients/:id     | owner patient, or staff        |
| PATCH  | /api/patients/:id     | owner patient, or staff        |

### Doctors
| Method | Route             | Access                          |
|--------|-------------------|-----------------------------------|
| GET    | /api/doctors        | any authenticated user (directory) |
| GET    | /api/doctors/:id     | any authenticated user           |
| PATCH  | /api/doctors/:id     | owner doctor, admin, reception   |

### Appointments
| Method | Route                     | Access                                             |
|--------|---------------------------|------------------------------------------------------|
| POST   | /api/appointments          | patient (books for self), doctor/reception/admin (any patient_id) |
| GET    | /api/appointments          | role-filtered: patient/doctor see only their own; reception/admin see all + can filter |
| GET    | /api/appointments/:id       | owner patient/doctor, or reception/admin              |
| PATCH  | /api/appointments/:id/status | owner patient (cancel only), owner doctor, reception/admin |
| PATCH  | /api/appointments/:id       | doctor (own), reception, admin — reschedule/priority/notes |

`GET /api/appointments` query filters (staff only, except date range which applies to all):
`status`, `priority`, `doctor_id`, `patient_id`, `from`, `to` (ISO date/timestamp bounds on `appointment_date`)

**Book an appointment (as patient):**
```json
POST /api/appointments
{
  "doctor_id": "uuid-of-doctor",
  "appointment_date": "2026-08-25T10:00:00Z",
  "symptoms": "Persistent headache, mild fever"
}
```

**Book on behalf of a patient (as reception/admin), with priority:**
```json
POST /api/appointments
{
  "patient_id": "uuid-of-patient",
  "doctor_id": "uuid-of-doctor",
  "appointment_date": "2026-08-25T10:00:00Z",
  "priority": "high",
  "symptoms": "Chest pain reported over phone"
}
```

Notes on appointment behavior:
- Double-booking the same doctor at the exact same `appointment_date` is rejected (409).
- `status` flows: `pending → confirmed → completed`, or `→ cancelled` at any point.
- Patients can only cancel; they cannot confirm/complete their own appointments.
- Appointment creation and status changes both fire outbound webhooks to n8n (see below).

## n8n integration

### Outbound (backend → n8n)
The backend calls n8n via `N8N_WEBHOOK_BASE_URL` (fire-and-forget — a slow or
down n8n instance never blocks the API response):

| Event                        | Webhook path                  | Fired when                          |
|-------------------------------|--------------------------------|---------------------------------------|
| Appointment created            | `appointment-created`            | `POST /api/appointments` succeeds     |
| Appointment status changed      | `appointment-status-changed`      | `PATCH /api/appointments/:id/status`  |

In n8n, create a **Webhook node** at `{N8N_WEBHOOK_BASE_URL}/appointment-created`
(and another for `appointment-status-changed`) to receive these. From there you
can branch into an AI-summary workflow, send reminders, etc.

### Inbound (n8n → backend)
n8n calls back into the backend once a workflow finishes. These routes skip
normal user JWT auth and instead require a shared secret header:
`X-API-Key: <N8N_API_KEY>` (must match `.env`'s `N8N_API_KEY`).

| Method | Route                          | Purpose                                             |
|--------|----------------------------------|--------------------------------------------------------|
| POST   | /api/webhooks/n8n/ai-summary       | Deliver an AI-generated clinical summary for an appointment |

**Example call from n8n (HTTP Request node):**
```json
POST /api/webhooks/n8n/ai-summary
Headers: { "X-API-Key": "your-n8n-api-key" }
{
  "appointment_id": "uuid-of-appointment",
  "ai_summary": "Patient reports 3-day headache with mild fever, no prior history of migraines.",
  "risk_flags": "Possible viral infection - monitor temperature"
}
```
This upserts a `medical_records` row for that appointment (so the doctor sees
it before the consultation), and if `risk_flags` is present, auto-bumps the
appointment's `priority` to `high` so it surfaces in the queue.

Set both `N8N_WEBHOOK_BASE_URL` and `N8N_API_KEY` in `.env` before relying on
this — if `N8N_API_KEY` is unset, inbound webhook calls are rejected (503) as
a safety default rather than silently accepting unauthenticated requests.

## What's next (not built yet)
This foundation intentionally stops before:
- `medical_records` CRUD API (doctor manually adding diagnosis, treatment, prescription, follow-up date)
- n8n webhook integration points — e.g. an outbound call on
  `appointment.created` to `N8N_WEBHOOK_BASE_URL/appointment-created`,
  and an inbound endpoint like `POST /api/webhooks/n8n/ai-summary` for n8n
  to push back an AI-generated clinical summary
- Doctor/reception/admin dashboards (frontend)

The `.env.example` already has `N8N_WEBHOOK_BASE_URL` and `N8N_API_KEY`
placeholders — set both to actually use the webhook layer above.

## Project structure
```
hospital-backend/
├── server.js
├── package.json
├── .env.example
└── src/
    ├── app.js
    ├── config/db.js
    ├── db/
    │   ├── schema.sql
    │   └── init.js
    ├── middleware/
    │   ├── auth.js
    │   └── n8nAuth.js
    ├── services/
    │   └── n8nService.js
    ├── controllers/
    │   ├── authController.js
    │   ├── patientController.js
    │   ├── doctorController.js
    │   ├── appointmentController.js
    │   └── webhookController.js
    └── routes/
        ├── authRoutes.js
        ├── patientRoutes.js
        ├── doctorRoutes.js
        ├── appointmentRoutes.js
        └── webhookRoutes.js
```
