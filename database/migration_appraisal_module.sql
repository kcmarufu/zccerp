-- ============================================================================
-- Performance Appraisal module (HR) — Phase 1: schema + template seed
-- ----------------------------------------------------------------------------
-- Reproduces the ZCC Performance Appraisal template:
--   header block            -> appraisals
--   Section 1 objectives    -> appraisal_objectives        (rows added by staff)
--   Section 2 questions     -> appraisal_questions         (one row per template question)
--   Section 3 competencies  -> appraisal_competencies      (one row per template competency, incl. Overall)
--   Annual Training Plan    -> appraisal_training_plan     (rows added jointly)
--   Signatures              -> appraisal_signatures        (STAFF + APPRAISER, name + date, optional image)
--   Saved signature images  -> user_signatures             (one per user, reused when signing)
--   Trail                   -> appraisal_audit
--
-- The template's fixed wording lives ONCE in appraisal_question_defs and
-- appraisal_competency_defs. Creating an appraisal copies one row per active
-- definition into appraisal_questions / appraisal_competencies, so every new
-- appraisal opens pre-populated with the template's rows.
--
-- Ratings are 1-5 (5 Highly competent ... 1 Needing significant improvement).
-- Links to users / departments / hr_employees by foreign key only; those tables
-- are not altered.
--
-- Additive and idempotent: CREATE TABLE IF NOT EXISTS, seeds upsert by key.
-- Safe to re-run. No DROP / TRUNCATE.
--
-- Run (from backend/):
--   node src/scripts/runSqlMigration.js ../database/migration_appraisal_module.sql
-- ============================================================================

-- ── Template definitions ────────────────────────────────────────────────────

-- Section 2 questions. min_staff_level: shown only to that level and above
-- (GENERAL < OFFICER < MANAGEMENT < SENIOR_MANAGEMENT); NULL = everyone.
CREATE TABLE IF NOT EXISTS `appraisal_question_defs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `question_key` varchar(50) NOT NULL,
  `label` varchar(255) NOT NULL,
  `prompt` text NOT NULL,
  `min_staff_level` enum('GENERAL','OFFICER','MANAGEMENT','SENIOR_MANAGEMENT') DEFAULT NULL,
  `sort_order` int NOT NULL DEFAULT 0,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_appraisal_question_defs_key` (`question_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Section 3 competencies. is_overall marks the "Overall Rating" row.
CREATE TABLE IF NOT EXISTS `appraisal_competency_defs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `competency_key` varchar(50) NOT NULL,
  `label` varchar(255) NOT NULL,
  `description` text,
  `is_overall` tinyint(1) NOT NULL DEFAULT 0,
  `sort_order` int NOT NULL DEFAULT 0,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_appraisal_competency_defs_key` (`competency_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Appraisal (header block + workflow) ─────────────────────────────────────

CREATE TABLE IF NOT EXISTS `appraisals` (
  `id` int NOT NULL AUTO_INCREMENT,
  `employee_user_id` int NOT NULL,
  `employee_id` int DEFAULT NULL,
  `department_id` int NOT NULL,
  `reviewer_user_id` int DEFAULT NULL,
  `review_date` date DEFAULT NULL,
  `length_in_post` varchar(100) DEFAULT NULL,
  `supervisor_name` varchar(255) DEFAULT NULL,
  `position` varchar(255) DEFAULT NULL,
  -- Appraisal period: MID_YEAR (6-month review) or ANNUAL, for review_year.
  -- One appraisal per staff member per period and year (enforced by the service).
  `review_schedule` varchar(100) DEFAULT NULL,
  `review_year` smallint DEFAULT NULL,
  -- Reporting period the appraisal covers; defaults from the schedule
  -- (6-month: 1 Jan - 30 Jun, annual: 1 Jan - 31 Dec), editable in draft.
  `period_start` date DEFAULT NULL,
  `period_end` date DEFAULT NULL,
  `overall_deliverables` text,
  `staff_level` enum('GENERAL','OFFICER','MANAGEMENT','SENIOR_MANAGEMENT') NOT NULL DEFAULT 'GENERAL',
  `status` enum('DRAFT','SUBMITTED','UNDER_REVIEW','RETURNED','APPROVED','REJECTED','FILED') NOT NULL DEFAULT 'DRAFT',
  -- Copy of the "overall" competency row, kept in step by the service, for lists and filters.
  `overall_reviewee_rating` tinyint DEFAULT NULL,
  `overall_reviewer_rating` tinyint DEFAULT NULL,
  `overall_comment` text,
  `submitted_at` datetime DEFAULT NULL,
  `reviewed_at` datetime DEFAULT NULL,
  `filed_at` datetime DEFAULT NULL,
  `filed_by` int DEFAULT NULL,
  -- The filed PDF, stored through the existing uploads storage (path relative to uploads).
  `filed_document_path` varchar(500) DEFAULT NULL,
  `created_by` int DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_appraisals_employee_status` (`employee_user_id`, `status`),
  KEY `idx_appraisals_employee_period` (`employee_user_id`, `review_year`, `review_schedule`),
  KEY `idx_appraisals_reviewer_status` (`reviewer_user_id`, `status`),
  KEY `idx_appraisals_status` (`status`),
  KEY `idx_appraisals_department` (`department_id`),
  KEY `idx_appraisals_hr_employee` (`employee_id`),
  KEY `idx_appraisals_filed_by` (`filed_by`),
  KEY `idx_appraisals_created_by` (`created_by`),
  CONSTRAINT `fk_appraisals_employee_user` FOREIGN KEY (`employee_user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_appraisals_hr_employee` FOREIGN KEY (`employee_id`) REFERENCES `hr_employees` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_appraisals_department` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_appraisals_reviewer` FOREIGN KEY (`reviewer_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_appraisals_filed_by` FOREIGN KEY (`filed_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_appraisals_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `chk_appraisals_overall_reviewee` CHECK (`overall_reviewee_rating` IS NULL OR `overall_reviewee_rating` BETWEEN 1 AND 5),
  CONSTRAINT `chk_appraisals_overall_reviewer` CHECK (`overall_reviewer_rating` IS NULL OR `overall_reviewer_rating` BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Databases that created `appraisals` before review_year existed get it here.
SET @db := DATABASE();
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'appraisals' AND COLUMN_NAME = 'review_year') = 0,
  'ALTER TABLE appraisals ADD COLUMN review_year SMALLINT NULL DEFAULT NULL AFTER review_schedule, ADD KEY idx_appraisals_employee_period (employee_user_id, review_year, review_schedule)',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

-- Reporting period (added after the first local build).
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'appraisals' AND COLUMN_NAME = 'period_start') = 0,
  'ALTER TABLE appraisals ADD COLUMN period_start DATE NULL DEFAULT NULL AFTER review_year, ADD COLUMN period_end DATE NULL DEFAULT NULL AFTER period_start',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

-- Fill the reporting period from the schedule where it is missing.
UPDATE appraisals
   SET period_start = MAKEDATE(review_year, 1),
       period_end = IF(review_schedule = 'MID_YEAR', DATE(CONCAT(review_year, '-06-30')), DATE(CONCAT(review_year, '-12-31')))
 WHERE period_start IS NULL AND review_year IS NOT NULL AND review_schedule IN ('MID_YEAR', 'ANNUAL');

-- ── Section 1: performance objectives (repeatable rows) ─────────────────────

CREATE TABLE IF NOT EXISTS `appraisal_objectives` (
  `id` int NOT NULL AUTO_INCREMENT,
  `appraisal_id` int NOT NULL,
  `row_no` int NOT NULL DEFAULT 1,
  `objective` text,
  `indicator` text,
  `time_frame` varchar(100) DEFAULT NULL,
  `performance_status` varchar(100) DEFAULT NULL,
  `comments` text,
  `sort_order` int NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_appraisal_objectives_appraisal` (`appraisal_id`, `sort_order`),
  CONSTRAINT `fk_appraisal_objectives_appraisal` FOREIGN KEY (`appraisal_id`) REFERENCES `appraisals` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Section 2: objectives and tasks (one row per template question) ─────────

CREATE TABLE IF NOT EXISTS `appraisal_questions` (
  `id` int NOT NULL AUTO_INCREMENT,
  `appraisal_id` int NOT NULL,
  `question_key` varchar(50) NOT NULL,
  `staff_comment` text,
  `supervisor_comment` text,
  `sort_order` int NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_appraisal_questions_key` (`appraisal_id`, `question_key`),
  CONSTRAINT `fk_appraisal_questions_appraisal` FOREIGN KEY (`appraisal_id`) REFERENCES `appraisals` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Section 3: rated competencies (one row per template competency) ─────────

CREATE TABLE IF NOT EXISTS `appraisal_competencies` (
  `id` int NOT NULL AUTO_INCREMENT,
  `appraisal_id` int NOT NULL,
  `competency_key` varchar(50) NOT NULL,
  `reviewee_rating` tinyint DEFAULT NULL,
  `reviewer_rating` tinyint DEFAULT NULL,
  `comment` text,
  `sort_order` int NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_appraisal_competencies_key` (`appraisal_id`, `competency_key`),
  CONSTRAINT `fk_appraisal_competencies_appraisal` FOREIGN KEY (`appraisal_id`) REFERENCES `appraisals` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `chk_appraisal_competencies_reviewee` CHECK (`reviewee_rating` IS NULL OR `reviewee_rating` BETWEEN 1 AND 5),
  CONSTRAINT `chk_appraisal_competencies_reviewer` CHECK (`reviewer_rating` IS NULL OR `reviewer_rating` BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Annual Training Plan (repeatable rows) ──────────────────────────────────

CREATE TABLE IF NOT EXISTS `appraisal_training_plan` (
  `id` int NOT NULL AUTO_INCREMENT,
  `appraisal_id` int NOT NULL,
  `training_needed` text,
  `how_met` text,
  `timing` varchar(100) DEFAULT NULL,
  `benefit` text,
  `sort_order` int NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_appraisal_training_plan_appraisal` (`appraisal_id`, `sort_order`),
  CONSTRAINT `fk_appraisal_training_plan_appraisal` FOREIGN KEY (`appraisal_id`) REFERENCES `appraisals` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Signatures (staff member + appraiser) ───────────────────────────────────

CREATE TABLE IF NOT EXISTS `appraisal_signatures` (
  `id` int NOT NULL AUTO_INCREMENT,
  `appraisal_id` int NOT NULL,
  `role` enum('STAFF','APPRAISER') NOT NULL,
  `signed_by` int DEFAULT NULL,
  `signed_name` varchar(255) NOT NULL,
  `signed_date` date NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_appraisal_signatures_role` (`appraisal_id`, `role`),
  KEY `idx_appraisal_signatures_signed_by` (`signed_by`),
  CONSTRAINT `fk_appraisal_signatures_appraisal` FOREIGN KEY (`appraisal_id`) REFERENCES `appraisals` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_appraisal_signatures_user` FOREIGN KEY (`signed_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Signature image copied for this appraisal when the signer chose to add it
-- (path under the uploads storage, signatures/). NULL = typed name only.
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'appraisal_signatures' AND COLUMN_NAME = 'signature_path') = 0,
  'ALTER TABLE appraisal_signatures ADD COLUMN signature_path VARCHAR(500) NULL DEFAULT NULL AFTER signed_date',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

-- ── Saved signature images (one per user) ───────────────────────────────────
-- Uploaded once by the staff member (PNG/JPEG, up to 1 MB) and offered when
-- they sign an appraisal. Each signed appraisal keeps its own copy, so
-- replacing or removing this never changes a signed appraisal.

CREATE TABLE IF NOT EXISTS `user_signatures` (
  `user_id` int NOT NULL,
  `file_path` varchar(500) NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_user_signatures_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Audit trail ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS `appraisal_audit` (
  `id` int NOT NULL AUTO_INCREMENT,
  `appraisal_id` int NOT NULL,
  `actor_user_id` int DEFAULT NULL,
  `action` varchar(50) NOT NULL,
  `from_status` varchar(20) DEFAULT NULL,
  `to_status` varchar(20) DEFAULT NULL,
  `comment` text,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_appraisal_audit_appraisal` (`appraisal_id`, `created_at`),
  KEY `idx_appraisal_audit_actor` (`actor_user_id`),
  CONSTRAINT `fk_appraisal_audit_appraisal` FOREIGN KEY (`appraisal_id`) REFERENCES `appraisals` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_appraisal_audit_actor` FOREIGN KEY (`actor_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Seed: Section 2 questions (template wording) ────────────────────────────

INSERT INTO `appraisal_question_defs` (`question_key`, `label`, `prompt`, `min_staff_level`, `sort_order`) VALUES
  ('performance', 'Performance',
   'Please describe some of your achievements over the past 6-12 months. Are there any areas in which you would like to improve your performance or make additional contribution?',
   NULL, 1),
  ('workload', 'Workload and time management',
   'Please describe how you feel about your overall workload and the balance between different areas of work?',
   NULL, 2),
  ('org_direction', 'Organization''s direction (For Management and Officer level)',
   'How well is the Company progressing in the direction set in the Strategic Plan? Is there anything that could assist achievement of strategic plan goals?',
   'OFFICER', 3),
  ('performance_contract', 'Performance Contract',
   'Are there areas of your work not covered by the performance contract or areas which are in the performance contract which don''t seem to form a part of the job?',
   NULL, 4),
  ('board_comms', 'Board communications (For Senior Management)',
   'Effectiveness of communications with the Board. How do you feel about the level and nature of communications, as they affect your work?',
   'SENIOR_MANAGEMENT', 5),
  ('work_aspirations', 'Work aspirations',
   'Are there particular areas of work that you would like to develop further?',
   NULL, 6),
  ('career_aspirations', 'Career aspirations',
   'What are your short and long-term career goals/ aspirations?',
   NULL, 7),
  ('other_comments', 'Other comments',
   'Are there any broader comments you would like to make about your progress?',
   NULL, 8)
ON DUPLICATE KEY UPDATE
  `label` = VALUES(`label`), `prompt` = VALUES(`prompt`),
  `min_staff_level` = VALUES(`min_staff_level`), `sort_order` = VALUES(`sort_order`);

-- ── Seed: Section 3 competencies (template wording) ─────────────────────────

INSERT INTO `appraisal_competency_defs` (`competency_key`, `label`, `description`, `is_overall`, `sort_order`) VALUES
  ('teamwork', 'Teamwork',
   'Works effectively with other staff. Displays an appropriate balance between personal effort and the team effort. Helps others when needed. Plays appropriate role in the team relative to expectations of the position.',
   0, 1),
  ('problem_solving', 'Problem Solving',
   'Ability to focus on significant matters. Uses available resources to evaluate potential solutions.',
   0, 2),
  ('accountability', 'Accountability',
   'Able to follow instructions or advice when appropriate. Does not blame others for mistakes.',
   0, 3),
  ('motivation', 'Motivation',
   'Displays drive, initiative and energy in accomplishing tasks. Displays a positive attitude in completing work tasks and interacting with others.',
   0, 4),
  ('technical_skills', 'Technical Skills',
   'Possesses sufficient skills and knowledge to perform all parts of the job effectively and efficiently.',
   0, 5),
  ('planning_organising', 'Planning and Organising',
   'Plans and organises work effectively. Sets appropriate deadlines and meets them.',
   0, 6),
  ('communication', 'Communication',
   'Conveys thoughts clearly and concisely. Listens well and asks appropriate questions. Communicates well in writing.',
   0, 7),
  ('adaptability_flexibility', 'Adaptability and Flexibility',
   'Creativity and flexibility of mind. Accepts constructive criticism and suggestions and uses them to advantage.',
   0, 8),
  ('service_to_stakeholders', 'Service to stakeholders',
   'Deals with stakeholders such as workshop participants in an appropriate manner. Stakeholders are satisfied with service by the staff member.',
   0, 9),
  ('quality_ethics_policies', 'Quality of work, adherence to ethical principles and ZCC policies and procedures',
   'Has not been responsible for any review findings, has submitted all required returns and reconciliations on a timely basis, and has not advertently contravened any ethical policies.',
   0, 10),
  ('leadership', 'Leadership',
   'Communicates effectively with staff. Coaches and counsels staff. Uses feedback and reinforcement to motivate staff. Makes timely and logical decisions. Fosters a team environment.',
   0, 11),
  ('overall', 'Overall Rating',
   NULL,
   1, 12)
ON DUPLICATE KEY UPDATE
  `label` = VALUES(`label`), `description` = VALUES(`description`),
  `is_overall` = VALUES(`is_overall`), `sort_order` = VALUES(`sort_order`);
