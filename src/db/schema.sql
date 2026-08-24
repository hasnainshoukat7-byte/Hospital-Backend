-- ============================================================
-- Hospital System - Core Schema (Foundation Layer)
-- Entities: users, patients, doctors, departments, appointments,
--           medical_records
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto"; -- for gen_random_uuid()

-- ------------------------------------------------------------
-- USERS  (single auth table for all roles)
-- ------------------------------------------------------------
CREATE TYPE user_role AS ENUM ('patient', 'doctor', 'reception', 'admin');

CREATE TABLE IF NOT EXISTS users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email           VARCHAR(255) UNIQUE NOT NULL,
    password_hash   VARCHAR(255) NOT NULL,
    role            user_role NOT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------
-- DEPARTMENTS
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS departments (
    id              SERIAL PRIMARY KEY,
    name            VARCHAR(120) UNIQUE NOT NULL,
    description     TEXT
);

-- ------------------------------------------------------------
-- PATIENTS  (1:1 with users where role = 'patient')
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS patients (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    full_name           VARCHAR(150) NOT NULL,
    date_of_birth       DATE,
    gender              VARCHAR(20),
    phone               VARCHAR(30),
    address             TEXT,
    blood_group         VARCHAR(5),
    allergies           TEXT,          -- comma-separated or JSON string
    medical_history     TEXT,
    emergency_contact    VARCHAR(150),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------
-- DOCTORS  (1:1 with users where role = 'doctor')
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS doctors (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    full_name           VARCHAR(150) NOT NULL,
    specialization      VARCHAR(150),
    department_id       INTEGER REFERENCES departments(id),
    phone               VARCHAR(30),
    available_from      TIME,
    available_to        TIME,
    available_days      VARCHAR(50), -- e.g. 'Mon,Tue,Wed,Thu,Fri'
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------
-- APPOINTMENTS
-- ------------------------------------------------------------
CREATE TYPE appointment_status AS ENUM ('pending', 'confirmed', 'completed', 'cancelled');
CREATE TYPE appointment_priority AS ENUM ('normal', 'high', 'emergency');

CREATE TABLE IF NOT EXISTS appointments (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id          UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    doctor_id           UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
    department_id       INTEGER REFERENCES departments(id),
    appointment_date    TIMESTAMPTZ NOT NULL,
    status              appointment_status NOT NULL DEFAULT 'pending',
    priority            appointment_priority NOT NULL DEFAULT 'normal',
    symptoms            TEXT,
    notes               TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------
-- MEDICAL RECORDS  (created after doctor consultation)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS medical_records (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    appointment_id      UUID NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
    patient_id          UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    doctor_id           UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
    ai_summary          TEXT,          -- filled later by AI/n8n pipeline
    risk_flags          TEXT,          -- filled later by AI/n8n pipeline
    diagnosis           TEXT,
    treatment            TEXT,
    prescription         TEXT,
    follow_up_date       DATE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------
-- Indexes
-- ------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_appointments_patient ON appointments(patient_id);
CREATE INDEX IF NOT EXISTS idx_appointments_doctor ON appointments(doctor_id);
CREATE INDEX IF NOT EXISTS idx_appointments_date ON appointments(appointment_date);
CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_doctor_date_clash ON appointments(doctor_id, appointment_date) WHERE (status IN ('pending', 'confirmed'));
CREATE INDEX IF NOT EXISTS idx_medical_records_patient ON medical_records(patient_id);

-- ------------------------------------------------------------
-- Seed a couple of departments to start
-- ------------------------------------------------------------
INSERT INTO departments (name, description) VALUES
    ('General Medicine', 'General physician consultations'),
    ('Cardiology', 'Heart and cardiovascular care'),
    ('Pediatrics', 'Child healthcare'),
    ('Orthopedics', 'Bone and joint care')
ON CONFLICT (name) DO NOTHING;
