-- Extensions, private schema, and custom enum types.

create extension if not exists pg_trgm with schema extensions;
create extension if not exists pg_cron;
create extension if not exists pg_net;

create schema if not exists private;

create type public.feed_kind as enum ('article', 'video', 'podcast', 'social');
create type public.feed_health as enum ('ok', 'slow', 'failing', 'gone');
create type public.topic_source as enum ('ai', 'admin', 'crowd');
create type public.topic_status as enum ('proposed', 'active', 'rejected', 'merged');
create type private.site_mode as enum ('auto', 'feed', 'browser');
