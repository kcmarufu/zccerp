-- ============================================================================
-- Monitoring & Evaluation (M&E) Module
-- ----------------------------------------------------------------------------
-- Holds organisational plans and tracks implementation against them.
--
--   me_plans                    the pyramid: 3-yr strategic -> annual -> 6-month
--                               -> quarterly -> monthly, nested by parent_plan_id
--   me_outcomes / me_outputs /  the results framework, owned by one plan
--   me_activities
--   me_activity_schedules       where / when an activity runs (location, month, weeks)
--   me_implementation_records   monthly actuals
--   me_indicator_categories     configurable disaggregation buckets
--   me_participant_breakdown    counts per category per implementation record
--
-- Nothing here duplicates data that already exists. Users, departments,
-- projects and donors are referenced by FK, never copied. Roll-ups (plan
-- implementation %, reach, budget allocated / spent) are computed by the
-- service layer from these rows and are NOT stored.
--
-- Disaggregation rule (from the CPJS workbook): category counts are SUBSETS of
-- participants_reached. They are stored as independent counts and are never
-- summed to produce total reach.
--
-- Delete behaviour is deliberately conservative:
--   * A plan with child plans cannot be deleted (RESTRICT on the self-FK).
--   * Outcomes and outputs cascade with their parent, BUT an activity blocks
--     the delete of its output (RESTRICT). So a plan / outcome / output can be
--     removed only while it has no activities under it.
--   * An activity with recorded implementation cannot be deleted (RESTRICT).
--     Cancel it instead (status = CANCELLED). Likewise a schedule with
--     recorded implementation cannot be deleted.
--   * An indicator category that has counts recorded against it cannot be
--     deleted. Deactivate it instead (is_active = 0).
--
-- Additive and idempotent: CREATE TABLE IF NOT EXISTS and INSERT IGNORE only.
-- Safe to re-run. Touches no existing table.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Plans -- the pyramid
-- ----------------------------------------------------------------------------
-- department_id is NULL for an organisation-wide plan (e.g. the 3-year
-- strategic plan), otherwise the owning department (HSD, CPJS, ...).
CREATE TABLE IF NOT EXISTS `me_plans` (
  `id`                INT NOT NULL AUTO_INCREMENT,
  `parent_plan_id`    INT NULL,
  `plan_level`        ENUM('STRATEGIC_3YR','STRATEGIC_2YR','ANNUAL','SIX_MONTH','QUARTERLY','MONTHLY') NOT NULL,
  `title`             VARCHAR(255) NOT NULL,
  `description`       TEXT NULL,
  `project_id`        INT NULL,
  `department_id`     INT NULL,
  `period_start_date` DATE NOT NULL,
  `period_end_date`   DATE NOT NULL,
  `fiscal_year`       INT NULL,
  `status`            ENUM('DRAFT','ACTIVE','CLOSED') NOT NULL DEFAULT 'DRAFT',
  `created_by`        INT NULL,
  `created_at`        DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`        DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `me_plans_parent_idx` (`parent_plan_id`),
  KEY `me_plans_level_idx` (`plan_level`),
  KEY `me_plans_department_idx` (`department_id`),
  KEY `me_plans_project_idx` (`project_id`),
  KEY `me_plans_status_idx` (`status`),
  KEY `me_plans_period_idx` (`period_start_date`, `period_end_date`),
  CONSTRAINT `chk_me_plans_period` CHECK (`period_end_date` >= `period_start_date`),
  CONSTRAINT `fk_me_plan_parent`     FOREIGN KEY (`parent_plan_id`) REFERENCES `me_plans` (`id`)    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_me_plan_project`    FOREIGN KEY (`project_id`)     REFERENCES `projects` (`id`)    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_me_plan_department` FOREIGN KEY (`department_id`)  REFERENCES `departments` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_me_plan_created_by` FOREIGN KEY (`created_by`)     REFERENCES `users` (`id`)       ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 2. Outcomes
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `me_outcomes` (
  `id`          INT NOT NULL AUTO_INCREMENT,
  `plan_id`     INT NOT NULL,
  `code`        VARCHAR(50) NULL,
  `title`       VARCHAR(500) NOT NULL,
  `description` TEXT NULL,
  `sort_order`  INT NOT NULL DEFAULT 0,
  `created_at`  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `me_outcomes_plan_idx` (`plan_id`, `sort_order`),
  CONSTRAINT `fk_me_outcome_plan` FOREIGN KEY (`plan_id`) REFERENCES `me_plans` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 3. Outputs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `me_outputs` (
  `id`          INT NOT NULL AUTO_INCREMENT,
  `outcome_id`  INT NOT NULL,
  `code`        VARCHAR(50) NULL,
  `title`       VARCHAR(500) NOT NULL,
  `description` TEXT NULL,
  `sort_order`  INT NOT NULL DEFAULT 0,
  `created_at`  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `me_outputs_outcome_idx` (`outcome_id`, `sort_order`),
  CONSTRAINT `fk_me_output_outcome` FOREIGN KEY (`outcome_id`) REFERENCES `me_outcomes` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 4. Activities
-- ----------------------------------------------------------------------------
-- responsible_user_id may be anyone in any department (e.g. a Finance officer
-- implementing a CPJS activity). That person may record implementation for
-- this activity regardless of their role -- enforced in the service layer.
-- responsible_text is the free-text fallback the workbook uses ("CPJS team").
--
-- start_month / end_month hold the FIRST DAY of the planned month
-- (e.g. 2026-07-01). A DATE rather than a bare 1-12 so a plan that crosses a
-- year boundary (Oct 2026 -> Mar 2027) stays unambiguous.
--
-- is_continuous = 1: a multi-month activity tracked as ONE activity with
-- per-month progress, not repeated once per month.
CREATE TABLE IF NOT EXISTS `me_activities` (
  `id`                  INT NOT NULL AUTO_INCREMENT,
  `output_id`           INT NOT NULL,
  `activity_code`       VARCHAR(50) NOT NULL,
  `title`               VARCHAR(500) NOT NULL,
  `description`         TEXT NULL,
  `responsible_user_id` INT NULL,
  `responsible_text`    VARCHAR(255) NULL,
  `department_id`       INT NULL,
  `project_id`          INT NULL,
  `budget_amount`       DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `is_continuous`       TINYINT(1) NOT NULL DEFAULT 0,
  `start_month`         DATE NULL,
  `end_month`           DATE NULL,
  `status`              ENUM('NOT_SCHEDULED','SCHEDULED','IN_PROGRESS','COMPLETED','CANCELLED') NOT NULL DEFAULT 'NOT_SCHEDULED',
  `sort_order`          INT NOT NULL DEFAULT 0,
  `created_by`          INT NULL,
  `created_at`          DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`          DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `me_activities_code_key` (`activity_code`),
  KEY `me_activities_output_idx` (`output_id`, `sort_order`),
  KEY `me_activities_responsible_idx` (`responsible_user_id`),
  KEY `me_activities_department_idx` (`department_id`),
  KEY `me_activities_project_idx` (`project_id`),
  KEY `me_activities_status_idx` (`status`),
  CONSTRAINT `chk_me_activities_months` CHECK (`end_month` IS NULL OR `start_month` IS NULL OR `end_month` >= `start_month`),
  CONSTRAINT `fk_me_activity_output`      FOREIGN KEY (`output_id`)           REFERENCES `me_outputs` (`id`)  ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_me_activity_responsible` FOREIGN KEY (`responsible_user_id`) REFERENCES `users` (`id`)       ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_me_activity_department`  FOREIGN KEY (`department_id`)       REFERENCES `departments` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_me_activity_project`     FOREIGN KEY (`project_id`)          REFERENCES `projects` (`id`)    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_me_activity_created_by`  FOREIGN KEY (`created_by`)          REFERENCES `users` (`id`)       ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 5. Activity schedules -- per location, per month, by week or by dates
-- ----------------------------------------------------------------------------
-- scheduled_month is NULL while the month is still to be confirmed
-- (schedule_status = TO_CONFIRM). week_flags holds e.g. 'W1,W3'.
CREATE TABLE IF NOT EXISTS `me_activity_schedules` (
  `id`                 INT NOT NULL AUTO_INCREMENT,
  `activity_id`        INT NOT NULL,
  `location`           VARCHAR(255) NULL,
  `scheduled_year`     SMALLINT NULL,
  `scheduled_month`    TINYINT NULL,
  `week_flags`         VARCHAR(16) NULL,
  `planned_start_date` DATE NULL,
  `planned_end_date`   DATE NULL,
  `participant_target` INT NOT NULL DEFAULT 0,
  `allocated_budget`   DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `schedule_status`    ENUM('TO_CONFIRM','SCHEDULED','DONE') NOT NULL DEFAULT 'TO_CONFIRM',
  `notes`              TEXT NULL,
  `created_by`         INT NULL,
  `created_at`         DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`         DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `me_schedules_activity_idx` (`activity_id`),
  KEY `me_schedules_period_idx` (`scheduled_year`, `scheduled_month`),
  KEY `me_schedules_status_idx` (`schedule_status`),
  CONSTRAINT `chk_me_schedules_month` CHECK (`scheduled_month` IS NULL OR (`scheduled_month` BETWEEN 1 AND 12)),
  CONSTRAINT `chk_me_schedules_target` CHECK (`participant_target` >= 0),
  CONSTRAINT `fk_me_schedule_activity`   FOREIGN KEY (`activity_id`) REFERENCES `me_activities` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_me_schedule_created_by` FOREIGN KEY (`created_by`)  REFERENCES `users` (`id`)         ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 6. Implementation records -- monthly actuals
-- ----------------------------------------------------------------------------
-- One row per schedule-month, or per activity-month for a continuous activity
-- (schedule_id NULL). `schedule_key` folds NULL to 0 so the unique key holds
-- for continuous activities too, and gives the service a clean upsert target.
--
-- The schedule FK must be RESTRICT: MySQL forbids SET NULL / CASCADE on the
-- base column of a stored generated column. It is also the safer rule -- a
-- schedule that has actuals recorded against it cannot be deleted.
--
-- progress_status is the per-month progress cell for continuous activities.
CREATE TABLE IF NOT EXISTS `me_implementation_records` (
  `id`                   INT NOT NULL AUTO_INCREMENT,
  `activity_id`          INT NOT NULL,
  `schedule_id`          INT NULL,
  `schedule_key`         INT AS (IFNULL(`schedule_id`, 0)) STORED,
  `year`                 SMALLINT NOT NULL,
  `month`                TINYINT NOT NULL,
  `was_implemented`      TINYINT(1) NOT NULL DEFAULT 0,
  `progress_status`      ENUM('NOT_STARTED','IN_PROGRESS','COMPLETE') NULL,
  `implemented_date`     DATE NULL,
  `participants_reached` INT NOT NULL DEFAULT 0,
  `narrative`            TEXT NULL,
  `spent_amount`         DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `recorded_by`          INT NULL,
  `recorded_at`          DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`           DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `me_impl_unique` (`activity_id`, `schedule_key`, `year`, `month`),
  KEY `me_impl_schedule_idx` (`schedule_id`),
  KEY `me_impl_period_idx` (`year`, `month`),
  CONSTRAINT `chk_me_impl_month` CHECK (`month` BETWEEN 1 AND 12),
  CONSTRAINT `chk_me_impl_reached` CHECK (`participants_reached` >= 0),
  CONSTRAINT `fk_me_impl_activity`    FOREIGN KEY (`activity_id`) REFERENCES `me_activities` (`id`)         ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_me_impl_schedule`    FOREIGN KEY (`schedule_id`) REFERENCES `me_activity_schedules` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_me_impl_recorded_by` FOREIGN KEY (`recorded_by`) REFERENCES `users` (`id`)                ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 7. Indicator categories -- configurable disaggregation buckets
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `me_indicator_categories` (
  `id`             INT NOT NULL AUTO_INCREMENT,
  `name`           VARCHAR(150) NOT NULL,
  `category_group` ENUM('DEMOGRAPHIC','STAKEHOLDER') NOT NULL,
  `sort_order`     INT NOT NULL DEFAULT 0,
  `is_active`      TINYINT(1) NOT NULL DEFAULT 1,
  `created_at`     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `me_indicator_categories_name_key` (`category_group`, `name`),
  KEY `me_indicator_categories_active_idx` (`is_active`, `sort_order`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 8. Participant breakdown -- one count per category per implementation record
-- ----------------------------------------------------------------------------
-- These counts are SUBSETS of me_implementation_records.participants_reached.
-- They are never summed into total reach.
CREATE TABLE IF NOT EXISTS `me_participant_breakdown` (
  `id`                       INT NOT NULL AUTO_INCREMENT,
  `implementation_record_id` INT NOT NULL,
  `indicator_category_id`    INT NOT NULL,
  `count`                    INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `me_breakdown_unique` (`implementation_record_id`, `indicator_category_id`),
  KEY `me_breakdown_category_idx` (`indicator_category_id`),
  CONSTRAINT `chk_me_breakdown_count` CHECK (`count` >= 0),
  CONSTRAINT `fk_me_breakdown_record`   FOREIGN KEY (`implementation_record_id`) REFERENCES `me_implementation_records` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_me_breakdown_category` FOREIGN KEY (`indicator_category_id`)    REFERENCES `me_indicator_categories` (`id`)   ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 9. Seed indicator categories (from the CPJS workbook)
-- ----------------------------------------------------------------------------
-- INSERT IGNORE against the (category_group, name) unique key: re-running adds
-- nothing, and never overwrites a name or sort order an admin has since edited.
INSERT IGNORE INTO `me_indicator_categories` (`name`, `category_group`, `sort_order`, `is_active`) VALUES
  ('Women/girls',                           'DEMOGRAPHIC', 10, 1),
  ('Men/boys',                              'DEMOGRAPHIC', 20, 1),
  ('Youth',                                 'DEMOGRAPHIC', 30, 1),
  ('Persons with disabilities',             'DEMOGRAPHIC', 40, 1),
  ('Local Ecumenical Fellowship Leadership','STAKEHOLDER', 10, 1),
  ('Church Formations',                     'STAKEHOLDER', 20, 1),
  ('Bishops / Heads of Denominations',      'STAKEHOLDER', 30, 1),
  ('Chapter 12 Commissions',                'STAKEHOLDER', 40, 1),
  ('Parliamentarians',                      'STAKEHOLDER', 50, 1),
  ('Community / Traditional Leaders',       'STAKEHOLDER', 60, 1),
  ('Government Line Ministries / Departments','STAKEHOLDER', 70, 1),
  ('Politicians',                           'STAKEHOLDER', 80, 1),
  ('Community Members',                     'STAKEHOLDER', 90, 1),
  ('Law Enforcement Authorities',           'STAKEHOLDER', 100, 1),
  ('CSO Representatives',                   'STAKEHOLDER', 110, 1),
  ('Church Commissions',                    'STAKEHOLDER', 120, 1);
