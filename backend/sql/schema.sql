CREATE TABLE IF NOT EXISTS salutations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  short_label VARCHAR(50) NOT NULL UNIQUE,
  full_label VARCHAR(100) NOT NULL UNIQUE,
  description VARCHAR(255) NULL
);

CREATE TABLE IF NOT EXISTS ranks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  short_label VARCHAR(50) NOT NULL UNIQUE,
  full_label VARCHAR(120) NOT NULL UNIQUE,
  description VARCHAR(255) NULL
);

CREATE TABLE IF NOT EXISTS users (
  id CHAR(36) PRIMARY KEY,
  id_number VARCHAR(32) NOT NULL UNIQUE,
  rank_id INT NOT NULL,
  name VARCHAR(255) NOT NULL,
  role VARCHAR(255),
  phone VARCHAR(50),
  email VARCHAR(255),
  birth_date VARCHAR(50),
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_email (email),
  CONSTRAINT fk_users_rank
    FOREIGN KEY (rank_id) REFERENCES ranks(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS user_salutations (
  user_id CHAR(36) NOT NULL,
  salutation_id INT NOT NULL,
  PRIMARY KEY (user_id, salutation_id),
  CONSTRAINT fk_user_salutations_user
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_user_salutations_salutation
    FOREIGN KEY (salutation_id) REFERENCES salutations(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS report_types (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  status ENUM('draft','published') NOT NULL DEFAULT 'draft',
  definition JSON NOT NULL,
  chart_defaults JSON NULL,
  yearly_chart_defaults JSON NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS reports (
  id CHAR(36) PRIMARY KEY,
  report_type_id CHAR(36) NOT NULL,
  created_by CHAR(36) NOT NULL,
  period_kind ENUM('monthly','yearly') NOT NULL,
  period_month TINYINT NULL,
  period_year INT NOT NULL,
  status ENUM('draft','submitted') NOT NULL DEFAULT 'draft',
  rows_json JSON NOT NULL,
  chart_config_json JSON NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_reports_report_type
    FOREIGN KEY (report_type_id) REFERENCES report_types(id) ON DELETE CASCADE,
  CONSTRAINT fk_reports_created_by
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_reports_report_type ON reports (report_type_id);
CREATE INDEX IF NOT EXISTS idx_reports_created_by ON reports (created_by);
