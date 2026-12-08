CREATE TABLE `free_download_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`apkFileId` int NOT NULL,
	`status` enum('issued','completed','failed') NOT NULL DEFAULT 'issued',
	`requestedAt` timestamp NOT NULL DEFAULT (now()),
	`completedAt` timestamp,
	CONSTRAINT `free_download_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `local_credentials` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`email` varchar(320) NOT NULL,
	`passwordHash` varchar(255) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`passwordChangedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `local_credentials_id` PRIMARY KEY(`id`),
	CONSTRAINT `local_credentials_user_uq` UNIQUE(`userId`),
	CONSTRAINT `local_credentials_email_uq` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `login_rate_limits` (
	`keyHash` varchar(64) NOT NULL,
	`failureCount` int NOT NULL DEFAULT 0,
	`windowStartedAt` timestamp NOT NULL,
	`lockedUntil` timestamp,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `login_rate_limits_keyHash` PRIMARY KEY(`keyHash`)
);
--> statement-breakpoint
CREATE TABLE `web_sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`sessionType` enum('customer','owner') NOT NULL,
	`tokenHash` varchar(64) NOT NULL,
	`expiresAt` timestamp NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`revokedAt` timestamp,
	CONSTRAINT `web_sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `web_sessions_token_uq` UNIQUE(`tokenHash`)
);
--> statement-breakpoint
ALTER TABLE `free_download_events` ADD CONSTRAINT `free_download_events_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `free_download_events` ADD CONSTRAINT `free_download_events_apkFileId_apk_files_id_fk` FOREIGN KEY (`apkFileId`) REFERENCES `apk_files`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `local_credentials` ADD CONSTRAINT `local_credentials_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `web_sessions` ADD CONSTRAINT `web_sessions_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `free_download_events_user_created_idx` ON `free_download_events` (`userId`,`requestedAt`);--> statement-breakpoint
CREATE INDEX `free_download_events_apk_status_idx` ON `free_download_events` (`apkFileId`,`status`);--> statement-breakpoint
CREATE INDEX `web_sessions_user_type_expiry_idx` ON `web_sessions` (`userId`,`sessionType`,`expiresAt`);