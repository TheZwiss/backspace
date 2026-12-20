ALTER TABLE `roles` ADD `mentionable` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `roles` ADD `hoisted` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `spaces` ADD `owner_hoisted` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `spaces` ADD `owner_color` text;--> statement-breakpoint
ALTER TABLE `spaces` ADD `owner_color_override` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `spaces` ADD `owner_crown` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `spaces` ADD `owner_mentionable` integer DEFAULT 0 NOT NULL;