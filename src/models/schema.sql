-- =====================================================
--  Esquema de la Base de Datos - Junta de Agua Potable
-- =====================================================
-- Este script crea las tablas si no existen.
-- Es ejecutado automáticamente por el backend al arrancar.
-- =====================================================

ALTER TABLE abonados ADD COLUMN email VARCHAR(120) AFTER cedula;
--ALTER TABLE abonados ADD COLUMN IF NOT EXISTS descuento_tercera_edad TINYINT(1) DEFAULT 0 AFTER medidor_numero;
ALTER TABLE abonados ADD COLUMN tarifaId INT DEFAULT NULL AFTER medidor_numero;


CREATE TABLE IF NOT EXISTS usuarios (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  nombre        VARCHAR(120) NOT NULL,
  username      VARCHAR(60)  NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  email         VARCHAR(120),
  rol           ENUM('admin','cajero','lecturador') NOT NULL DEFAULT 'cajero',
  estado        ENUM('activo','inactivo') NOT NULL DEFAULT 'activo',
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS abonados (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  codigo         VARCHAR(30) NOT NULL UNIQUE,
  nombre         VARCHAR(150) NOT NULL,
  cedula         VARCHAR(20),
  email          VARCHAR(120),
  direccion      VARCHAR(200),
  sector         VARCHAR(80),
  telefono       VARCHAR(30),
  medidor_numero VARCHAR(40),
  tarifaId       INT DEFAULT NULL,
  descuento_tercera_edad TINYINT(1) DEFAULT 0,
  fecha_alta     DATE,
  estado         ENUM('activo','suspendido','cortado') NOT NULL DEFAULT 'activo',
  created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_abonados_sector (sector),
  INDEX idx_abonados_estado (estado)
);

CREATE TABLE IF NOT EXISTS tarifas (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  concepto    VARCHAR(40) NOT NULL,
  descripcion VARCHAR(120),
  valor       DECIMAL(10,2) NOT NULL DEFAULT 0,
  unidad      VARCHAR(20),
  estado      ENUM('activo','inactivo') NOT NULL DEFAULT 'activo',
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS lecturas (
  id               INT AUTO_INCREMENT PRIMARY KEY,
  abonado_id       INT NOT NULL,
  periodo          CHAR(7) NOT NULL,            -- formato YYYY-MM
  lectura_anterior INT NOT NULL DEFAULT 0,
  lectura_actual   INT NOT NULL DEFAULT 0,
  consumo_m3       INT NOT NULL DEFAULT 0,
  fecha_lectura    DATE NOT NULL,
  lecturador_id    INT,
  observacion      VARCHAR(255),
  created_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (abonado_id) REFERENCES abonados(id) ON DELETE CASCADE,
  FOREIGN KEY (lecturador_id) REFERENCES usuarios(id) ON DELETE SET NULL,
  UNIQUE KEY uk_lectura_abonado_periodo (abonado_id, periodo),
  INDEX idx_lecturas_periodo (periodo)
);

CREATE TABLE IF NOT EXISTS facturas (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  abonado_id     INT NOT NULL,
  periodo        CHAR(7) NOT NULL,
  lectura_id     INT,
  consumo_m3     INT NOT NULL DEFAULT 0,
  subtotal_agua  DECIMAL(10,2) NOT NULL DEFAULT 0,
  excedente      DECIMAL(10,2) NOT NULL DEFAULT 0,
  alcantarillado DECIMAL(10,2) NOT NULL DEFAULT 0,
  mora           DECIMAL(10,2) NOT NULL DEFAULT 0,
  multas         DECIMAL(10,2) NOT NULL DEFAULT 0,
  total          DECIMAL(10,2) NOT NULL DEFAULT 0,
  estado         ENUM('pendiente','pagada','vencida','anulada') NOT NULL DEFAULT 'pendiente',
  fecha_emision  DATE NOT NULL,
  fecha_vencimiento DATE NOT NULL,
  created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (abonado_id) REFERENCES abonados(id) ON DELETE CASCADE,
  FOREIGN KEY (lectura_id) REFERENCES lecturas(id) ON DELETE SET NULL,
  UNIQUE KEY uk_factura_abonado_periodo (abonado_id, periodo),
  INDEX idx_facturas_estado (estado),
  INDEX idx_facturas_periodo (periodo)
);

CREATE TABLE IF NOT EXISTS pagos (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  factura_id   INT,
  abonado_id   INT NOT NULL,
  monto        DECIMAL(10,2) NOT NULL,
  fecha_pago   DATE NOT NULL,
  metodo       ENUM('efectivo','transferencia','cheque','tarjeta') NOT NULL DEFAULT 'efectivo',
  cajero_id    INT,
  concepto     VARCHAR(120),
  comprobante  VARCHAR(60),
  created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (factura_id) REFERENCES facturas(id) ON DELETE SET NULL,
  FOREIGN KEY (abonado_id) REFERENCES abonados(id) ON DELETE CASCADE,
  FOREIGN KEY (cajero_id) REFERENCES usuarios(id) ON DELETE SET NULL,
  INDEX idx_pagos_fecha (fecha_pago),
  INDEX idx_pagos_abonado (abonado_id)
);

CREATE TABLE IF NOT EXISTS caja (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  tipo        ENUM('ingreso','egreso') NOT NULL,
  concepto    VARCHAR(150) NOT NULL,
  monto       DECIMAL(10,2) NOT NULL,
  fecha       DATE NOT NULL,
  usuario_id  INT,
  factura_id  INT,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL,
  FOREIGN KEY (factura_id) REFERENCES facturas(id) ON DELETE SET NULL,
  INDEX idx_caja_fecha (fecha)
);

CREATE TABLE IF NOT EXISTS tegresos (
  egresoId    INT AUTO_INCREMENT PRIMARY KEY,
  descripcion VARCHAR(50) NOT NULL,
  status      ENUM('Y','N') NOT NULL DEFAULT 'Y'
);

CREATE TABLE IF NOT EXISTS tsector (
  sectorId    INT AUTO_INCREMENT PRIMARY KEY,
  descripcion VARCHAR(150) CHARACTER SET utf32 COLLATE utf32_spanish_ci DEFAULT NULL,
  status      ENUM('Y','N') DEFAULT 'Y'
);

CREATE TABLE IF NOT EXISTS ordenes_corte (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  abonado_id     INT NOT NULL,
  factura_id     INT,
  motivo         VARCHAR(255),
  fecha_emision  DATE NOT NULL,
  estado         ENUM('pendiente','ejecutada','anulada') NOT NULL DEFAULT 'pendiente',
  fecha_ejecucion DATE,
  created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (abonado_id) REFERENCES abonados(id) ON DELETE CASCADE,
  FOREIGN KEY (factura_id) REFERENCES facturas(id) ON DELETE SET NULL,
  INDEX idx_ordenes_estado (estado)
);

ALTER TABLE lecturas ADD COLUMN factura_id INT DEFAULT NULL AFTER observacion;
ALTER TABLE facturas ADD COLUMN descuento DECIMAL(10,2) NOT NULL DEFAULT 0 AFTER multas;
ALTER TABLE facturas ADD COLUMN conceptos_adicionales JSON DEFAULT NULL AFTER total;

CREATE TABLE IF NOT EXISTS tparametros (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  key_param   VARCHAR(50) NOT NULL,
  value_param VARCHAR(50) NOT NULL,
  status      ENUM('Y','N') NOT NULL DEFAULT 'Y',
  UNIQUE KEY uk_parametros_key (key_param)
);

CREATE TABLE IF NOT EXISTS tperiodo (
  id      INT AUTO_INCREMENT PRIMARY KEY,
  anio    VARCHAR(4)  NOT NULL DEFAULT '',
  periodo VARCHAR(2)  NOT NULL DEFAULT '',
  status  ENUM('A','C') NOT NULL DEFAULT 'A',
  UNIQUE KEY uk_periodo_anio (periodo, anio)
);

CREATE TABLE IF NOT EXISTS usuarios_periodo (
  id        INT AUTO_INCREMENT PRIMARY KEY,
  usuarioId INT DEFAULT NULL,
  periodoId INT DEFAULT NULL,
  UNIQUE KEY uk_usuario_periodo (usuarioId, periodoId)
);

CREATE TABLE IF NOT EXISTS chat_logs (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT DEFAULT NULL,
  rol        VARCHAR(20),
  tipo       ENUM('interno','abonado') NOT NULL DEFAULT 'interno',
  prompt     TEXT,
  respuesta  TEXT,
  modelo     VARCHAR(60),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_chat_logs_usuario (usuario_id),
  INDEX idx_chat_logs_tipo (tipo)
);

-- Sesiones de refresh token (Fase 1: sesión invalidable server-side)
-- Solo se guarda el hash del token (sha256) y el token crudo va en cookie HttpOnly
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  revoked    TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_refresh_token_hash (token_hash),
  INDEX idx_refresh_usuario (usuario_id),
  CONSTRAINT fk_refresh_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
);
