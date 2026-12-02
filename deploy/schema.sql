-- Badil baseline schema. Apply to an empty PostgreSQL database only.
begin;

--
-- PostgreSQL database dump
--


-- Dumped from database version 16.16
-- Dumped by pg_dump version 16.16

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--



--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: absence_periods; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.absence_periods (
    id integer NOT NULL,
    absence_id integer NOT NULL,
    period_number integer NOT NULL,
    class_id integer,
    created_at timestamp with time zone DEFAULT now(),
    school_id integer NOT NULL,
    CONSTRAINT ck_absence_period CHECK (((period_number >= 1) AND (period_number <= 7)))
);


--
-- Name: absence_periods_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.absence_periods_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: absence_periods_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.absence_periods_id_seq OWNED BY public.absence_periods.id;


--
-- Name: absences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.absences (
    id integer NOT NULL,
    teacher_id integer NOT NULL,
    date date NOT NULL,
    reason text,
    created_by character varying(160),
    created_at timestamp with time zone DEFAULT now(),
    school_id integer NOT NULL
);


--
-- Name: absences_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.absences_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: absences_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.absences_id_seq OWNED BY public.absences.id;


--
-- Name: admin_accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.admin_accounts (
    id integer NOT NULL,
    username character varying(80) NOT NULL,
    password_hash character varying(128) NOT NULL,
    password_salt character varying(64) NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    email character varying(320) NOT NULL,
    school_id integer NOT NULL,
    session_version integer DEFAULT 0 NOT NULL
);


--
-- Name: admin_accounts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.admin_accounts_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: admin_accounts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.admin_accounts_id_seq OWNED BY public.admin_accounts.id;


--
-- Name: alembic_version; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.alembic_version (
    version_num character varying(32) NOT NULL
);


--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id integer NOT NULL,
    entity_type character varying(40) NOT NULL,
    entity_id integer NOT NULL,
    action character varying(40) NOT NULL,
    actor character varying(160),
    detail text,
    created_at timestamp with time zone DEFAULT now(),
    school_id integer NOT NULL
);


--
-- Name: audit_logs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.audit_logs_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: audit_logs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.audit_logs_id_seq OWNED BY public.audit_logs.id;


--
-- Name: classes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.classes (
    id integer NOT NULL,
    name character varying(80) NOT NULL,
    grade character varying(40),
    section character varying(40),
    is_active boolean DEFAULT true NOT NULL,
    school_id integer NOT NULL
);


--
-- Name: classes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.classes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: classes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.classes_id_seq OWNED BY public.classes.id;


--
-- Name: license_keys; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.license_keys (
    id integer NOT NULL,
    key_hash character varying(64) NOT NULL,
    status character varying(20) DEFAULT 'UNUSED'::character varying NOT NULL,
    assigned_user_id integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    activated_at timestamp with time zone,
    CONSTRAINT ck_license_key_status CHECK (((status)::text = ANY ((ARRAY['UNUSED'::character varying, 'ACTIVATED'::character varying])::text[])))
);


--
-- Name: license_keys_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.license_keys_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: license_keys_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.license_keys_id_seq OWNED BY public.license_keys.id;


--
-- Name: schedule_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schedule_entries (
    id integer NOT NULL,
    teacher_id integer NOT NULL,
    day_of_week character varying(12) NOT NULL,
    period_number integer NOT NULL,
    class_id integer,
    subject_id integer,
    status character varying(12) DEFAULT 'FREE'::character varying NOT NULL,
    notes text,
    school_id integer NOT NULL,
    CONSTRAINT ck_schedule_period CHECK (((period_number >= 1) AND (period_number <= 7)))
);


--
-- Name: schedule_entries_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.schedule_entries_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: schedule_entries_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.schedule_entries_id_seq OWNED BY public.schedule_entries.id;


--
-- Name: school_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.school_roles (
    id integer NOT NULL,
    school_id integer NOT NULL,
    name character varying(80) NOT NULL,
    description character varying(300) DEFAULT ''::character varying NOT NULL,
    permissions json NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: school_roles_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.school_roles_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: school_roles_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.school_roles_id_seq OWNED BY public.school_roles.id;


--
-- Name: school_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.school_settings (
    id integer NOT NULL,
    school_name character varying(160) DEFAULT 'المدرسة'::character varying NOT NULL,
    school_logo_url text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    school_id integer NOT NULL
);


--
-- Name: school_settings_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.school_settings_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: school_settings_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.school_settings_id_seq OWNED BY public.school_settings.id;


--
-- Name: schools; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schools (
    id integer NOT NULL,
    name character varying(160) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: schools_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.schools_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: schools_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.schools_id_seq OWNED BY public.schools.id;


--
-- Name: staff_accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.staff_accounts (
    id integer NOT NULL,
    school_id integer NOT NULL,
    teacher_id integer NOT NULL,
    username character varying(80) NOT NULL,
    email character varying(320) NOT NULL,
    role character varying(20) NOT NULL,
    password_hash character varying(128) NOT NULL,
    is_active boolean DEFAULT false NOT NULL,
    invite_token_hash character varying(64),
    invite_expires_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    session_version integer DEFAULT 0 NOT NULL,
    custom_role_id integer,
    CONSTRAINT ck_staff_account_role CHECK (((role)::text = ANY ((ARRAY['COORDINATOR'::character varying, 'TEACHER'::character varying, 'CUSTOM'::character varying])::text[]))),
    CONSTRAINT ck_staff_custom_role CHECK (((((role)::text = 'CUSTOM'::text) AND (custom_role_id IS NOT NULL)) OR (((role)::text <> 'CUSTOM'::text) AND (custom_role_id IS NULL))))
);


--
-- Name: staff_accounts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.staff_accounts_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: staff_accounts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.staff_accounts_id_seq OWNED BY public.staff_accounts.id;


--
-- Name: subjects; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.subjects (
    id integer NOT NULL,
    name character varying(120) NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    school_id integer NOT NULL
);


--
-- Name: subjects_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.subjects_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: subjects_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.subjects_id_seq OWNED BY public.subjects.id;


--
-- Name: substitution_assignments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.substitution_assignments (
    id integer NOT NULL,
    absence_period_id integer NOT NULL,
    absent_teacher_id integer NOT NULL,
    substitute_teacher_id integer,
    date date NOT NULL,
    period_number integer NOT NULL,
    class_id integer,
    waiting_location character varying(160),
    status character varying(16) DEFAULT 'SUGGESTED'::character varying NOT NULL,
    notes text,
    created_by character varying(160),
    created_at timestamp with time zone DEFAULT now(),
    approved_at timestamp with time zone,
    approved_by character varying(160),
    signature character varying(160),
    school_id integer NOT NULL,
    CONSTRAINT ck_assignment_period CHECK (((period_number >= 1) AND (period_number <= 7)))
);


--
-- Name: substitution_assignments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.substitution_assignments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: substitution_assignments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.substitution_assignments_id_seq OWNED BY public.substitution_assignments.id;


--
-- Name: teacher_subjects; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.teacher_subjects (
    teacher_id integer NOT NULL,
    subject_id integer NOT NULL
);


--
-- Name: teachers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.teachers (
    id integer NOT NULL,
    name character varying(160) NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    school_id integer NOT NULL
);


--
-- Name: teachers_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.teachers_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: teachers_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.teachers_id_seq OWNED BY public.teachers.id;


--
-- Name: absence_periods id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.absence_periods ALTER COLUMN id SET DEFAULT nextval('public.absence_periods_id_seq'::regclass);


--
-- Name: absences id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.absences ALTER COLUMN id SET DEFAULT nextval('public.absences_id_seq'::regclass);


--
-- Name: admin_accounts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_accounts ALTER COLUMN id SET DEFAULT nextval('public.admin_accounts_id_seq'::regclass);


--
-- Name: audit_logs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs ALTER COLUMN id SET DEFAULT nextval('public.audit_logs_id_seq'::regclass);


--
-- Name: classes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.classes ALTER COLUMN id SET DEFAULT nextval('public.classes_id_seq'::regclass);


--
-- Name: license_keys id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.license_keys ALTER COLUMN id SET DEFAULT nextval('public.license_keys_id_seq'::regclass);


--
-- Name: schedule_entries id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedule_entries ALTER COLUMN id SET DEFAULT nextval('public.schedule_entries_id_seq'::regclass);


--
-- Name: school_roles id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.school_roles ALTER COLUMN id SET DEFAULT nextval('public.school_roles_id_seq'::regclass);


--
-- Name: school_settings id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.school_settings ALTER COLUMN id SET DEFAULT nextval('public.school_settings_id_seq'::regclass);


--
-- Name: schools id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schools ALTER COLUMN id SET DEFAULT nextval('public.schools_id_seq'::regclass);


--
-- Name: staff_accounts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_accounts ALTER COLUMN id SET DEFAULT nextval('public.staff_accounts_id_seq'::regclass);


--
-- Name: subjects id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subjects ALTER COLUMN id SET DEFAULT nextval('public.subjects_id_seq'::regclass);


--
-- Name: substitution_assignments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.substitution_assignments ALTER COLUMN id SET DEFAULT nextval('public.substitution_assignments_id_seq'::regclass);


--
-- Name: teachers id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teachers ALTER COLUMN id SET DEFAULT nextval('public.teachers_id_seq'::regclass);


--
-- Name: absence_periods absence_periods_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.absence_periods
    ADD CONSTRAINT absence_periods_pkey PRIMARY KEY (id);


--
-- Name: absences absences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.absences
    ADD CONSTRAINT absences_pkey PRIMARY KEY (id);


--
-- Name: admin_accounts admin_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_accounts
    ADD CONSTRAINT admin_accounts_pkey PRIMARY KEY (id);


--
-- Name: alembic_version alembic_version_pkc; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.alembic_version
    ADD CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num);


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);


--
-- Name: classes classes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.classes
    ADD CONSTRAINT classes_pkey PRIMARY KEY (id);


--
-- Name: license_keys license_keys_assigned_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.license_keys
    ADD CONSTRAINT license_keys_assigned_user_id_key UNIQUE (assigned_user_id);


--
-- Name: license_keys license_keys_key_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.license_keys
    ADD CONSTRAINT license_keys_key_hash_key UNIQUE (key_hash);


--
-- Name: license_keys license_keys_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.license_keys
    ADD CONSTRAINT license_keys_pkey PRIMARY KEY (id);


--
-- Name: schedule_entries schedule_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedule_entries
    ADD CONSTRAINT schedule_entries_pkey PRIMARY KEY (id);


--
-- Name: school_roles school_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.school_roles
    ADD CONSTRAINT school_roles_pkey PRIMARY KEY (id);


--
-- Name: school_settings school_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.school_settings
    ADD CONSTRAINT school_settings_pkey PRIMARY KEY (id);


--
-- Name: schools schools_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schools
    ADD CONSTRAINT schools_pkey PRIMARY KEY (id);


--
-- Name: staff_accounts staff_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_accounts
    ADD CONSTRAINT staff_accounts_pkey PRIMARY KEY (id);


--
-- Name: subjects subjects_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subjects
    ADD CONSTRAINT subjects_pkey PRIMARY KEY (id);


--
-- Name: substitution_assignments substitution_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.substitution_assignments
    ADD CONSTRAINT substitution_assignments_pkey PRIMARY KEY (id);


--
-- Name: teacher_subjects teacher_subjects_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_subjects
    ADD CONSTRAINT teacher_subjects_pkey PRIMARY KEY (teacher_id, subject_id);


--
-- Name: teachers teachers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teachers
    ADD CONSTRAINT teachers_pkey PRIMARY KEY (id);


--
-- Name: absence_periods uq_absence_period; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.absence_periods
    ADD CONSTRAINT uq_absence_period UNIQUE (absence_id, period_number);


--
-- Name: admin_accounts uq_admin_accounts_username; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_accounts
    ADD CONSTRAINT uq_admin_accounts_username UNIQUE (username);


--
-- Name: classes uq_class_school_name; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.classes
    ADD CONSTRAINT uq_class_school_name UNIQUE (school_id, name);


--
-- Name: schedule_entries uq_schedule_teacher_day_period; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedule_entries
    ADD CONSTRAINT uq_schedule_teacher_day_period UNIQUE (school_id, teacher_id, day_of_week, period_number);


--
-- Name: school_roles uq_school_role_name; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.school_roles
    ADD CONSTRAINT uq_school_role_name UNIQUE (school_id, name);


--
-- Name: school_settings uq_school_settings_school_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.school_settings
    ADD CONSTRAINT uq_school_settings_school_id UNIQUE (school_id);


--
-- Name: staff_accounts uq_staff_account_email; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_accounts
    ADD CONSTRAINT uq_staff_account_email UNIQUE (email);


--
-- Name: staff_accounts uq_staff_account_invite_token_hash; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_accounts
    ADD CONSTRAINT uq_staff_account_invite_token_hash UNIQUE (invite_token_hash);


--
-- Name: staff_accounts uq_staff_account_teacher; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_accounts
    ADD CONSTRAINT uq_staff_account_teacher UNIQUE (school_id, teacher_id);


--
-- Name: staff_accounts uq_staff_account_username; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_accounts
    ADD CONSTRAINT uq_staff_account_username UNIQUE (username);


--
-- Name: subjects uq_subject_school_name; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subjects
    ADD CONSTRAINT uq_subject_school_name UNIQUE (school_id, name);


--
-- Name: substitution_assignments uq_substitute_date_period_teacher; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.substitution_assignments
    ADD CONSTRAINT uq_substitute_date_period_teacher UNIQUE (school_id, date, period_number, substitute_teacher_id);


--
-- Name: teachers uq_teacher_school_name; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teachers
    ADD CONSTRAINT uq_teacher_school_name UNIQUE (school_id, name);


--
-- Name: ix_absence_periods_absence_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_absence_periods_absence_id ON public.absence_periods USING btree (absence_id);


--
-- Name: ix_absence_periods_school_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_absence_periods_school_id ON public.absence_periods USING btree (school_id);


--
-- Name: ix_absences_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_absences_date ON public.absences USING btree (date);


--
-- Name: ix_absences_date_teacher; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_absences_date_teacher ON public.absences USING btree (date, teacher_id);


--
-- Name: ix_absences_school_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_absences_school_id ON public.absences USING btree (school_id);


--
-- Name: ix_absences_teacher_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_absences_teacher_id ON public.absences USING btree (teacher_id);


--
-- Name: ix_admin_accounts_email; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_admin_accounts_email ON public.admin_accounts USING btree (email);


--
-- Name: ix_admin_accounts_school_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_admin_accounts_school_id ON public.admin_accounts USING btree (school_id);


--
-- Name: ix_admin_accounts_username; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_admin_accounts_username ON public.admin_accounts USING btree (username);


--
-- Name: ix_assignment_date_period_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_assignment_date_period_status ON public.substitution_assignments USING btree (date, period_number, status);


--
-- Name: ix_audit_logs_entity_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_audit_logs_entity_id ON public.audit_logs USING btree (entity_id);


--
-- Name: ix_audit_logs_entity_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_audit_logs_entity_type ON public.audit_logs USING btree (entity_type);


--
-- Name: ix_audit_logs_school_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_audit_logs_school_id ON public.audit_logs USING btree (school_id);


--
-- Name: ix_classes_school_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_classes_school_id ON public.classes USING btree (school_id);


--
-- Name: ix_license_keys_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_license_keys_status ON public.license_keys USING btree (status);


--
-- Name: ix_schedule_day_period_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_schedule_day_period_status ON public.schedule_entries USING btree (day_of_week, period_number, status);


--
-- Name: ix_schedule_entries_class_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_schedule_entries_class_id ON public.schedule_entries USING btree (class_id);


--
-- Name: ix_schedule_entries_day_of_week; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_schedule_entries_day_of_week ON public.schedule_entries USING btree (day_of_week);


--
-- Name: ix_schedule_entries_school_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_schedule_entries_school_id ON public.schedule_entries USING btree (school_id);


--
-- Name: ix_schedule_entries_subject_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_schedule_entries_subject_id ON public.schedule_entries USING btree (subject_id);


--
-- Name: ix_schedule_entries_teacher_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_schedule_entries_teacher_id ON public.schedule_entries USING btree (teacher_id);


--
-- Name: ix_school_roles_school_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_school_roles_school_id ON public.school_roles USING btree (school_id);


--
-- Name: ix_school_settings_school_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_school_settings_school_id ON public.school_settings USING btree (school_id);


--
-- Name: ix_staff_accounts_custom_role_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_staff_accounts_custom_role_id ON public.staff_accounts USING btree (custom_role_id);


--
-- Name: ix_staff_accounts_email; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_staff_accounts_email ON public.staff_accounts USING btree (email);


--
-- Name: ix_staff_accounts_school_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_staff_accounts_school_id ON public.staff_accounts USING btree (school_id);


--
-- Name: ix_staff_accounts_teacher_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_staff_accounts_teacher_id ON public.staff_accounts USING btree (teacher_id);


--
-- Name: ix_staff_accounts_username; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_staff_accounts_username ON public.staff_accounts USING btree (username);


--
-- Name: ix_subjects_school_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_subjects_school_id ON public.subjects USING btree (school_id);


--
-- Name: ix_substitution_assignments_absence_period_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_substitution_assignments_absence_period_id ON public.substitution_assignments USING btree (absence_period_id);


--
-- Name: ix_substitution_assignments_absent_teacher_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_substitution_assignments_absent_teacher_id ON public.substitution_assignments USING btree (absent_teacher_id);


--
-- Name: ix_substitution_assignments_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_substitution_assignments_date ON public.substitution_assignments USING btree (date);


--
-- Name: ix_substitution_assignments_school_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_substitution_assignments_school_id ON public.substitution_assignments USING btree (school_id);


--
-- Name: ix_substitution_assignments_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_substitution_assignments_status ON public.substitution_assignments USING btree (status);


--
-- Name: ix_substitution_assignments_substitute_teacher_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_substitution_assignments_substitute_teacher_id ON public.substitution_assignments USING btree (substitute_teacher_id);


--
-- Name: ix_teachers_school_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_teachers_school_id ON public.teachers USING btree (school_id);


--
-- Name: absence_periods absence_periods_absence_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.absence_periods
    ADD CONSTRAINT absence_periods_absence_id_fkey FOREIGN KEY (absence_id) REFERENCES public.absences(id) ON DELETE CASCADE;


--
-- Name: absence_periods absence_periods_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.absence_periods
    ADD CONSTRAINT absence_periods_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE SET NULL;


--
-- Name: absences absences_teacher_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.absences
    ADD CONSTRAINT absences_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES public.teachers(id) ON DELETE RESTRICT;


--
-- Name: absence_periods fk_absence_periods_school_id_schools; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.absence_periods
    ADD CONSTRAINT fk_absence_periods_school_id_schools FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE CASCADE;


--
-- Name: absences fk_absences_school_id_schools; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.absences
    ADD CONSTRAINT fk_absences_school_id_schools FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE CASCADE;


--
-- Name: admin_accounts fk_admin_accounts_school_id_schools; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_accounts
    ADD CONSTRAINT fk_admin_accounts_school_id_schools FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE RESTRICT;


--
-- Name: audit_logs fk_audit_logs_school_id_schools; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT fk_audit_logs_school_id_schools FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE CASCADE;


--
-- Name: classes fk_classes_school_id_schools; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.classes
    ADD CONSTRAINT fk_classes_school_id_schools FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE CASCADE;


--
-- Name: schedule_entries fk_schedule_entries_school_id_schools; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedule_entries
    ADD CONSTRAINT fk_schedule_entries_school_id_schools FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE CASCADE;


--
-- Name: school_settings fk_school_settings_school_id_schools; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.school_settings
    ADD CONSTRAINT fk_school_settings_school_id_schools FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE CASCADE;


--
-- Name: staff_accounts fk_staff_custom_role; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_accounts
    ADD CONSTRAINT fk_staff_custom_role FOREIGN KEY (custom_role_id) REFERENCES public.school_roles(id) ON DELETE RESTRICT;


--
-- Name: subjects fk_subjects_school_id_schools; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subjects
    ADD CONSTRAINT fk_subjects_school_id_schools FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE CASCADE;


--
-- Name: substitution_assignments fk_substitution_assignments_school_id_schools; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.substitution_assignments
    ADD CONSTRAINT fk_substitution_assignments_school_id_schools FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE CASCADE;


--
-- Name: teachers fk_teachers_school_id_schools; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teachers
    ADD CONSTRAINT fk_teachers_school_id_schools FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE CASCADE;


--
-- Name: license_keys license_keys_assigned_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.license_keys
    ADD CONSTRAINT license_keys_assigned_user_id_fkey FOREIGN KEY (assigned_user_id) REFERENCES public.admin_accounts(id) ON DELETE SET NULL;


--
-- Name: schedule_entries schedule_entries_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedule_entries
    ADD CONSTRAINT schedule_entries_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE SET NULL;


--
-- Name: schedule_entries schedule_entries_subject_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedule_entries
    ADD CONSTRAINT schedule_entries_subject_id_fkey FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE SET NULL;


--
-- Name: schedule_entries schedule_entries_teacher_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedule_entries
    ADD CONSTRAINT schedule_entries_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES public.teachers(id) ON DELETE CASCADE;


--
-- Name: school_roles school_roles_school_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.school_roles
    ADD CONSTRAINT school_roles_school_id_fkey FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE CASCADE;


--
-- Name: staff_accounts staff_accounts_school_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_accounts
    ADD CONSTRAINT staff_accounts_school_id_fkey FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE CASCADE;


--
-- Name: staff_accounts staff_accounts_teacher_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_accounts
    ADD CONSTRAINT staff_accounts_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES public.teachers(id) ON DELETE CASCADE;


--
-- Name: substitution_assignments substitution_assignments_absence_period_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.substitution_assignments
    ADD CONSTRAINT substitution_assignments_absence_period_id_fkey FOREIGN KEY (absence_period_id) REFERENCES public.absence_periods(id) ON DELETE CASCADE;


--
-- Name: substitution_assignments substitution_assignments_absent_teacher_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.substitution_assignments
    ADD CONSTRAINT substitution_assignments_absent_teacher_id_fkey FOREIGN KEY (absent_teacher_id) REFERENCES public.teachers(id) ON DELETE RESTRICT;


--
-- Name: substitution_assignments substitution_assignments_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.substitution_assignments
    ADD CONSTRAINT substitution_assignments_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE SET NULL;


--
-- Name: substitution_assignments substitution_assignments_substitute_teacher_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.substitution_assignments
    ADD CONSTRAINT substitution_assignments_substitute_teacher_id_fkey FOREIGN KEY (substitute_teacher_id) REFERENCES public.teachers(id) ON DELETE RESTRICT;


--
-- Name: teacher_subjects teacher_subjects_subject_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_subjects
    ADD CONSTRAINT teacher_subjects_subject_id_fkey FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE CASCADE;


--
-- Name: teacher_subjects teacher_subjects_teacher_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_subjects
    ADD CONSTRAINT teacher_subjects_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES public.teachers(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--


INSERT INTO public.alembic_version(version_num) VALUES ('0009_custom_roles');
commit;
