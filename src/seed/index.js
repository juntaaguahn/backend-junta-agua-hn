import bcrypt from "bcryptjs";
import pool from "../config/db.js";
import { initDatabase } from "../config/schemaLoader.js";

async function seed() {
  console.log("🌱 Iniciando seed...\n");
  await initDatabase();

  // ===== Usuario admin por defecto =====
  // La contraseña inicial se lee de SEED_ADMIN_PASSWORD (opcional). Nunca se imprime.
  const seedAdminPassword = process.env.SEED_ADMIN_PASSWORD || "admin123";
  const [adminExists] = await pool.query(
    "SELECT id FROM usuarios WHERE username = 'admin'",
  );
  if (!adminExists.length) {
    const hash = await bcrypt.hash(seedAdminPassword, 10);
    await pool.query(
      `INSERT INTO usuarios (nombre, username, password_hash, email, rol)
       VALUES (?, ?, ?, ?, 'admin')`,
      ["Administrador", "admin", hash, "admin@junta.gob"],
    );
    console.log("✅ Usuario admin creado");
  } else {
    console.log("ℹ️  Usuario admin ya existe");
  }

  // ===== Tarifas base =====
  const [tarifaExists] = await pool.query("SELECT id FROM tarifas LIMIT 1");
  if (!tarifaExists.length) {
    await pool.query(
      `INSERT INTO tarifas (concepto, descripcion, valor, unidad, estado) VALUES
        ('agua_base',        'Cargo fijo mensual por servicio de agua potable', 5.00,  NULL,    'activo'),
        ('excedente',        'Precio por m³ de consumo excedente',              0.80,  '10',     'activo'),
        ('alcantarillado',   'Porcentaje sobre consumo de agua',                40.00, '%',      'activo'),
        ('mora',             'Recargo mensual por mora (5%)',                    5.00, '%',      'activo'),
        ('multa_reconexion', 'Multa por reconexión tras corte',                 15.00, NULL,     'activo'),
        ('descuento_tercera_edad', 'Descuento por tercera edad (%)',             5.00, '%',      'activo')`,
    );
    console.log("✅ Tarifas base creadas");
  } else {
    console.log("ℹ️  Ya existen tarifas");
  }

  // ===== Abonados demo =====
  const [abonadoExists] = await pool.query("SELECT id FROM abonados LIMIT 1");
  if (!abonadoExists.length) {
    const abonadosDemo = [
      [
        "AB-001",
        "Juan Pérez González",
        "1234567890",
        "Calle Principal 100",
        "Centro",
        "0991234567",
        "M-1001",
        "2023-01-15",
      ],
      [
        "AB-002",
        "María García López",
        "0987654321",
        "Av. Bolívar 245",
        "Centro",
        "0982345678",
        "M-1002",
        "2023-02-10",
      ],
      [
        "AB-003",
        "Carlos Rodríguez Ruiz",
        "1111222233",
        "Calle Sucre 50",
        "La Feria",
        "0973456789",
        "M-1003",
        "2023-03-05",
      ],
      [
        "AB-004",
        "Ana Martínez Silva",
        "2222333344",
        "Av. Amazonas 12",
        "La Feria",
        "0964567890",
        "M-1004",
        "2023-04-20",
      ],
      [
        "AB-005",
        "Luis Hernández Gómez",
        "3333444455",
        "Calle Olmedo 78",
        "El Parque",
        "0955678901",
        "M-1005",
        "2023-05-12",
      ],
      [
        "AB-006",
        "Sofía Torres Díaz",
        "4444555566",
        "Av. Colón 330",
        "El Parque",
        "0946789012",
        "M-1006",
        "2023-06-08",
      ],
      [
        "AB-007",
        "Pedro Vargas Mora",
        "5555666677",
        "Calle Guayaquil 15",
        "San Vicente",
        "0937890123",
        "M-1007",
        "2023-07-22",
      ],
      [
        "AB-008",
        "Elena Ramírez Cruz",
        "6666777788",
        "Av. Quito 200",
        "San Vicente",
        "0928901234",
        "M-1008",
        "2023-08-30",
      ],
    ];

    for (const a of abonadosDemo) {
      await pool.query(
        `INSERT INTO abonados
          (codigo, nombre, cedula, direccion, sector, telefono, medidor_numero, fecha_alta, estado)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'activo')`,
        a,
      );
    }
    console.log(`✅ ${abonadosDemo.length} abonados demo creados`);
  } else {
    console.log("ℹ️  Ya existen abonados");
  }

  console.log("\n🌱 Seed finalizado correctamente.");
  await pool.end();
}

seed().catch((err) => {
  console.error("❌ Error en seed:", err);
  process.exit(1);
});
