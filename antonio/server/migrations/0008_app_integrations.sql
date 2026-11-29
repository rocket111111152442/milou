CREATE TABLE "app_integrations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"app" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"account_label" text,
	"token_enc" text,
	"refresh_token_enc" text,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"last_sync_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app_integrations" ADD CONSTRAINT "app_integrations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "app_integrations_user_app" ON "app_integrations" USING btree ("user_id","app");
--> statement-breakpoint
CREATE TABLE "app_links" (
	"integration_id" uuid NOT NULL,
	"local_type" text NOT NULL,
	"local_id" uuid NOT NULL,
	"remote_id" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_links_pk" PRIMARY KEY("integration_id","local_type","local_id")
);
--> statement-breakpoint
ALTER TABLE "app_links" ADD CONSTRAINT "app_links_integration_id_fk" FOREIGN KEY ("integration_id") REFERENCES "public"."app_integrations"("id") ON DELETE cascade ON UPDATE no action;
