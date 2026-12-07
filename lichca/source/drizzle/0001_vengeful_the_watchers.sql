CREATE TABLE `schedule_state` (
	`id` varchar(32) NOT NULL,
	`data` longtext NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `schedule_state_id` PRIMARY KEY(`id`)
);
