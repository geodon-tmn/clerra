CREATE TYPE "public"."plan" AS ENUM('starter', 'growth', 'pro');--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "plan" "plan";