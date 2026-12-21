-- Business name for customers saved under a person's name (QuickBooks "Company name").
alter table public.customers add column if not exists company text;
