CREATE TABLE `pin_read_states` (
	`user_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`seen_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `channel_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `dm_messages` ADD `pinned_at` integer;--> statement-breakpoint
ALTER TABLE `dm_messages` ADD `pin_changed_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_dm_messages_channel_pinned` ON `dm_messages` (`dm_channel_id`,`pinned_at`) WHERE pinned_at IS NOT NULL;--> statement-breakpoint
ALTER TABLE `messages` ADD `pinned_at` integer;--> statement-breakpoint
CREATE INDEX `idx_messages_channel_pinned` ON `messages` (`channel_id`,`pinned_at`) WHERE pinned_at IS NOT NULL;--> statement-breakpoint
-- PIN_MESSAGES (bit 17) takes the value of MANAGE_MESSAGES (bit 11) in every stored permissions value, so whoever could pin before (MANAGE_MESSAGES granted it) still can and nobody else can (docs/systems/permissions.md, "Pinned messages"). Only canonical decimal values are read; the boot normalisation runs after migrations and leaves the rest as they were.
UPDATE `roles` SET `permissions` = CAST(((CAST(`permissions` AS INTEGER)) & ~131072) | (((CAST(`permissions` AS INTEGER)) & 2048) << 6) AS TEXT) WHERE `permissions` GLOB '[0-9]*' AND `permissions` NOT GLOB '*[^0-9]*' AND length(`permissions`) <= 18 AND (((CAST(`permissions` AS INTEGER)) >> 11) & 1) != (((CAST(`permissions` AS INTEGER)) >> 17) & 1);
--> statement-breakpoint
UPDATE `channel_overrides` SET `allow` = CAST(((CAST(`allow` AS INTEGER)) & ~131072) | (((CAST(`allow` AS INTEGER)) & 2048) << 6) AS TEXT) WHERE `allow` GLOB '[0-9]*' AND `allow` NOT GLOB '*[^0-9]*' AND length(`allow`) <= 18 AND (((CAST(`allow` AS INTEGER)) >> 11) & 1) != (((CAST(`allow` AS INTEGER)) >> 17) & 1);
--> statement-breakpoint
UPDATE `channel_overrides` SET `deny` = CAST(((CAST(`deny` AS INTEGER)) & ~131072) | (((CAST(`deny` AS INTEGER)) & 2048) << 6) AS TEXT) WHERE `deny` GLOB '[0-9]*' AND `deny` NOT GLOB '*[^0-9]*' AND length(`deny`) <= 18 AND (((CAST(`deny` AS INTEGER)) >> 11) & 1) != (((CAST(`deny` AS INTEGER)) >> 17) & 1);
--> statement-breakpoint
UPDATE `category_overrides` SET `allow` = CAST(((CAST(`allow` AS INTEGER)) & ~131072) | (((CAST(`allow` AS INTEGER)) & 2048) << 6) AS TEXT) WHERE `allow` GLOB '[0-9]*' AND `allow` NOT GLOB '*[^0-9]*' AND length(`allow`) <= 18 AND (((CAST(`allow` AS INTEGER)) >> 11) & 1) != (((CAST(`allow` AS INTEGER)) >> 17) & 1);
--> statement-breakpoint
UPDATE `category_overrides` SET `deny` = CAST(((CAST(`deny` AS INTEGER)) & ~131072) | (((CAST(`deny` AS INTEGER)) & 2048) << 6) AS TEXT) WHERE `deny` GLOB '[0-9]*' AND `deny` NOT GLOB '*[^0-9]*' AND length(`deny`) <= 18 AND (((CAST(`deny` AS INTEGER)) >> 11) & 1) != (((CAST(`deny` AS INTEGER)) >> 17) & 1);