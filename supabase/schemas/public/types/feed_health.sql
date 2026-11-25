CREATE TYPE "public"."feed_health" AS ENUM (
  'ok',
  'slow',
  'failing',
  'gone'
);
