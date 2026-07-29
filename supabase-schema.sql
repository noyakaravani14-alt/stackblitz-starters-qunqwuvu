-- הרצה: Supabase Dashboard → SQL Editor → הדבקה והרצה של כל הקובץ

create extension if not exists "pgcrypto";

create table if not exists feedback_responses (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),

  onboarding_date date not null,
  employee_name text not null,
  department text not null,

  access_on_time boolean not null default true,
  initial_login_issue boolean not null default false,
  equipment_before_day1 boolean not null default true,
  equipment_functional boolean not null default true,
  training_provided boolean not null default true,
  knew_it_contact boolean not null default true,

  days_to_resolution numeric,
  tickets_first_week integer,
  avg_ticket_resolution_hours numeric,

  overall_rating integer not null check (overall_rating between 1 and 5),
  comments text default ''
);

alter table feedback_responses enable row level security;

-- כל אחד (כולל אורח לא מחובר) יכול לשלוח משוב חדש - זו למעשה הטופס הציבורי
drop policy if exists "anyone can submit feedback" on feedback_responses;
create policy "anyone can submit feedback"
  on feedback_responses
  for insert
  to anon, authenticated
  with check (true);

-- רק משתמש מחובר (המנהל/ת) יכול לצפות בתשובות
drop policy if exists "authenticated can view feedback" on feedback_responses;
create policy "authenticated can view feedback"
  on feedback_responses
  for select
  to authenticated
  using (true);

-- רק משתמש מחובר יכול למחוק
drop policy if exists "authenticated can delete feedback" on feedback_responses;
create policy "authenticated can delete feedback"
  on feedback_responses
  for delete
  to authenticated
  using (true);

-- רק משתמש מחובר יכול לעדכן (לא בשימוש כרגע בממשק, אבל שמור לעתיד)
drop policy if exists "authenticated can update feedback" on feedback_responses;
create policy "authenticated can update feedback"
  on feedback_responses
  for update
  to authenticated
  using (true);
