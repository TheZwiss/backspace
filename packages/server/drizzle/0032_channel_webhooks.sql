CREATE TABLE `webhooks` (
	`id` text PRIMARY KEY NOT NULL,
	`channel_id` text NOT NULL,
	`issuer_id` text NOT NULL,
	`name` text NOT NULL,
	`avatar_url` text,
	`token_seed` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`issuer_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_webhooks_channel_id` ON `webhooks` (`channel_id`);
--> statement-breakpoint
-- Recreate messages:
--   - make user_id nullable (webhook messages carry no user)
--   - add webhook JSON column (snapshot of the authoring webhook)
--   - add messages_author_check enforcing exactly one author source
CREATE TABLE `__new_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`channel_id` text NOT NULL,
	`user_id` text,
	`webhook` text,
	`reply_to_id` text,
	`content` text,
	`type` text DEFAULT 'user' NOT NULL,
	`edited_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reply_to_id`) REFERENCES `__new_messages`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT `messages_author_check` CHECK (
		(`user_id` IS NOT NULL AND `webhook` IS NULL)
		OR
		(`user_id` IS NULL AND `webhook` IS NOT NULL AND `type` = 'user')
	)
);
--> statement-breakpoint
INSERT INTO `__new_messages` (`id`, `channel_id`, `user_id`, `webhook`, `reply_to_id`, `content`, `type`, `edited_at`, `created_at`)
SELECT `id`, `channel_id`, `user_id`, NULL, `reply_to_id`, `content`, `type`, `edited_at`, `created_at`
FROM `messages`;
--> statement-breakpoint
DROP TABLE `messages`;
--> statement-breakpoint
ALTER TABLE `__new_messages` RENAME TO `messages`;
--> statement-breakpoint
CREATE INDEX `idx_messages_channel_id` ON `messages` (`channel_id`);
--> statement-breakpoint
CREATE INDEX `idx_messages_user_id` ON `messages` (`user_id`);
--> statement-breakpoint
CREATE INDEX `idx_messages_channel_unread` ON `messages` (`channel_id`,CAST(`id` AS INTEGER),`user_id`,`type`);
