ALTER TABLE "connections" ADD COLUMN "provider_settings" jsonb DEFAULT '{}'::jsonb NOT NULL;
