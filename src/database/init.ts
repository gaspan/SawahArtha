/**
 * Database initialization for SawahArtha
 * Creates all tables and seeds default season
 */
import { type SQLiteDatabase } from 'expo-sqlite';
import { seedDefaultBudgets } from './budgetService';
import { UID_TABLES } from '../utils/restoreCore';

export const DEFAULT_SEASON = 'MT-2026-1';

export async function initializeDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS seasons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season_code TEXT UNIQUE NOT NULL,
      land_size_m2 REAL DEFAULT 0,
      is_active INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT,
      amount REAL NOT NULL,
      category TEXT NOT NULL,
      season_code TEXT NOT NULL,
      date TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS income (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gkp_weight REAL NOT NULL,
      gkg_weight REAL NOT NULL,
      gacong_type TEXT NOT NULL DEFAULT 'berat',
      gacong_input REAL DEFAULT 0,
      gacong_weight REAL DEFAULT 0,
      net_gkp REAL NOT NULL DEFAULT 0,
      harvest_method TEXT NOT NULL DEFAULT 'mandiri',
      grain_unit TEXT NOT NULL DEFAULT 'gkp',
      gross_weight REAL NOT NULL DEFAULT 0,
      share_percent REAL NOT NULL DEFAULT 100,
      owner_share_weight REAL NOT NULL DEFAULT 0,
      price_per_kg REAL DEFAULT 0,
      total_revenue REAL DEFAULT 0,
      season_code TEXT NOT NULL,
      date TEXT NOT NULL
    );
  `);

  // Migrate seasons table to add land_size_m2 column if it doesn't exist yet
  try {
    await db.execAsync('ALTER TABLE seasons ADD COLUMN land_size_m2 REAL DEFAULT 0');
  } catch (error) {
    // Column already exists or table isn't created yet (handled above)
  }

  // Migrate seasons table to add ref_price_per_kg column
  try {
    await db.execAsync('ALTER TABLE seasons ADD COLUMN ref_price_per_kg REAL DEFAULT 0');
  } catch (error) {
    // Column already exists
  }

  // Migrate income table to add gacong (harvest fee) columns
  try {
    await db.execAsync("ALTER TABLE income ADD COLUMN gacong_type TEXT NOT NULL DEFAULT 'berat'");
  } catch (error) {
    // Column already exists
  }
  try {
    await db.execAsync('ALTER TABLE income ADD COLUMN gacong_input REAL DEFAULT 0');
  } catch (error) {
    // Column already exists
  }
  try {
    await db.execAsync('ALTER TABLE income ADD COLUMN gacong_weight REAL DEFAULT 0');
  } catch (error) {
    // Column already exists
  }
  try {
    await db.execAsync('ALTER TABLE income ADD COLUMN net_gkp REAL');
  } catch (error) {
    // Column already exists
  }

  // Backfill legacy rows: net_gkp = gross gkp (no gacong recorded)
  await db.execAsync('UPDATE income SET net_gkp = gkp_weight WHERE net_gkp IS NULL');

  // Migrate income table to add maro / bagi hasil columns
  const maroColumns = [
    "ALTER TABLE income ADD COLUMN harvest_method TEXT NOT NULL DEFAULT 'mandiri'",
    "ALTER TABLE income ADD COLUMN grain_unit TEXT NOT NULL DEFAULT 'gkp'",
    'ALTER TABLE income ADD COLUMN gross_weight REAL NOT NULL DEFAULT 0',
    'ALTER TABLE income ADD COLUMN share_percent REAL NOT NULL DEFAULT 100',
    'ALTER TABLE income ADD COLUMN owner_share_weight REAL NOT NULL DEFAULT 0',
  ];
  for (const ddl of maroColumns) {
    try {
      await db.execAsync(ddl);
    } catch (error) {
      // Column already exists
    }
  }
  await db.execAsync(
    "UPDATE income SET gross_weight = gkp_weight WHERE (gross_weight IS NULL OR (gross_weight = 0 AND gkp_weight > 0)) AND COALESCE(grain_unit, 'gkp') = 'gkp'"
  );

  // Migrate: budgets table (Tier 3A - Anggaran/RAB per kategori)
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS budgets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season_code TEXT NOT NULL,
      category TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      UNIQUE(season_code, category)
    );
    CREATE TABLE IF NOT EXISTS budget_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season_code TEXT NOT NULL,
      category TEXT NOT NULL,
      old_amount REAL NOT NULL,
      new_amount REAL NOT NULL,
      action TEXT NOT NULL,
      changed_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_budget_logs_season
      ON budget_logs(season_code, changed_at DESC);
  `);

  // Backfill: seed default budgets for existing seasons without budgets
  try {
    const seasons = await db.getAllAsync<{ season_code: string; land_size_m2: number }>(
      'SELECT season_code, land_size_m2 FROM seasons'
    );
    for (const s of seasons) {
      const existing = await db.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) as count FROM budgets WHERE season_code = ?',
        [s.season_code]
      );
      if (!existing || existing.count === 0) {
        await seedDefaultBudgets(db, s.season_code, s.land_size_m2);
      }
    }
  } catch (error) {
    // Non-fatal: budgets table might not exist yet (fresh install)
  }

  // Migrate: Piutang Gabah (Tier 3B-1)
  try {
    await db.execAsync('ALTER TABLE income ADD COLUMN is_paid INTEGER DEFAULT 1');
  } catch (error) {
    // Column already exists
  }
  try {
    await db.execAsync('ALTER TABLE income ADD COLUMN buyer_name TEXT');
  } catch (error) {
    // Column already exists
  }
  try {
    await db.execAsync('ALTER TABLE income ADD COLUMN payment_date TEXT');
  } catch (error) {
    // Column already exists
  }
  await db.execAsync('UPDATE income SET is_paid = 1 WHERE is_paid IS NULL');

  // Migrate: Hutang Saprotan (Tier 3B-2)
  try {
    await db.execAsync('ALTER TABLE expenses ADD COLUMN is_paid INTEGER DEFAULT 1');
  } catch (error) {
    // Column already exists
  }
  try {
    await db.execAsync('ALTER TABLE expenses ADD COLUMN vendor_name TEXT');
  } catch (error) {
    // Column already exists
  }
  try {
    await db.execAsync('ALTER TABLE expenses ADD COLUMN payment_date TEXT');
  } catch (error) {
    // Column already exists
  }
  await db.execAsync('UPDATE expenses SET is_paid = 1 WHERE is_paid IS NULL');

  // Migrate: debts & debt_payments (Tier 3B-3)
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS debts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season_code TEXT NOT NULL,
      type TEXT NOT NULL,
      counterparty TEXT NOT NULL,
      amount REAL NOT NULL,
      paid_amount REAL DEFAULT 0,
      interest_rate REAL DEFAULT 0,
      due_date TEXT,
      note TEXT,
      date TEXT NOT NULL,
      is_settled INTEGER DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS debt_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      debt_id INTEGER NOT NULL,
      amount REAL NOT NULL,
      payment_date TEXT NOT NULL,
      note TEXT,
      FOREIGN KEY (debt_id) REFERENCES debts(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_debts_season ON debts(season_code);
    CREATE INDEX IF NOT EXISTS idx_debt_payments_debt ON debt_payments(debt_id);
  `);

  // Migrate: bawa saldo ke musim baru (gabah bawaan, hutang lintas musim)
  for (const ddl of [
    'ALTER TABLE seasons ADD COLUMN opening_gkg REAL DEFAULT 0',
    'ALTER TABLE seasons ADD COLUMN opening_price REAL DEFAULT 0',
    'ALTER TABLE seasons ADD COLUMN opening_from TEXT',
    'ALTER TABLE debt_payments ADD COLUMN season_code TEXT',
  ]) {
    try {
      await db.execAsync(ddl);
    } catch (error) {
      // Column already exists
    }
  }
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS debt_carryovers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      debt_id INTEGER NOT NULL,
      from_season TEXT NOT NULL,
      to_season TEXT NOT NULL,
      remaining REAL NOT NULL,
      date TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_debt_carryovers_debt ON debt_carryovers(debt_id);
  `);

  // Migrate: sales table (split penjualan dari income)
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season_code TEXT NOT NULL,
      gkg_sold REAL NOT NULL,
      price_per_kg REAL NOT NULL,
      total_revenue REAL NOT NULL,
      buyer_name TEXT,
      is_paid INTEGER DEFAULT 1,
      payment_date TEXT,
      note TEXT,
      date TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sales_season ON sales(season_code, date DESC);
    CREATE TABLE IF NOT EXISTS _migrations (key TEXT PRIMARY KEY);
  `);

  const marker = await db.getFirstAsync<{ key: string }>(
    "SELECT key FROM _migrations WHERE key = 'sales_split_v1'"
  );
  if (!marker) {
    await db.execAsync(`
      INSERT INTO sales (season_code, gkg_sold, price_per_kg, total_revenue, buyer_name, is_paid, payment_date, date)
        SELECT season_code, gkg_weight, price_per_kg, total_revenue, buyer_name, is_paid, payment_date, date
        FROM income WHERE price_per_kg > 0;
      INSERT OR IGNORE INTO _migrations (key) VALUES ('sales_split_v1');
    `);
  }

  // Seed default season if no seasons exist
  const existing = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) as count FROM seasons'
  );

  if (!existing || existing.count === 0) {
    await db.runAsync(
      'INSERT INTO seasons (season_code, is_active, land_size_m2) VALUES (?, 1, 1400)',
      [DEFAULT_SEASON]
    );
  }

  // Migrate: settings table (Tier 4 - preferensi & tema)
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Migrate: multi-lahan (plots) — Tier: Multi-lahan
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS plots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season_code TEXT NOT NULL,
      name TEXT NOT NULL,
      land_size_m2 REAL NOT NULL DEFAULT 0,
      note TEXT,
      date TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_plots_season ON plots(season_code);
  `);

  // Migrate: plot_id on expenses/income/sales
  try {
    await db.execAsync('ALTER TABLE expenses ADD COLUMN plot_id INTEGER');
  } catch (error) {
    // Column already exists
  }
  try {
    await db.execAsync('ALTER TABLE income ADD COLUMN plot_id INTEGER');
  } catch (error) {
    // Column already exists
  }
  try {
    await db.execAsync('ALTER TABLE sales ADD COLUMN plot_id INTEGER');
  } catch (error) {
    // Column already exists
  }

  // Migrate: jurnal kegiatan tani (farming_activities)
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS farming_activities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season_code TEXT NOT NULL,
      activity_type TEXT NOT NULL,
      title TEXT NOT NULL,
      date TEXT NOT NULL,
      plot_id INTEGER,
      note TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_activities_season ON farming_activities(season_code, date DESC);
  `);

  // Migrate: kalender tanam (plantings) + tautan kegiatan jurnal ke jadwalnya
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS plantings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season_code TEXT NOT NULL,
      plot_id INTEGER,
      variety TEXT NOT NULL,
      planting_date TEXT NOT NULL,
      maturity_days INTEGER NOT NULL,
      seedling_age INTEGER NOT NULL DEFAULT 21,
      skipped_tasks TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_plantings_season ON plantings(season_code);
  `);
  for (const column of ['planting_id INTEGER', 'task_key TEXT']) {
    try {
      await db.execAsync(`ALTER TABLE farming_activities ADD COLUMN ${column}`);
    } catch (error) {
      // Column already exists
    }
  }

  // Migrate: receipt images for OCR feature
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS receipt_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      expense_id INTEGER,
      image_uri TEXT NOT NULL,
      thumbnail_uri TEXT,
      ocr_raw_text TEXT,
      ocr_confidence REAL,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_receipt_images_expense ON receipt_images(expense_id);
  `);

  try {
    await db.execAsync('ALTER TABLE expenses ADD COLUMN has_receipt INTEGER DEFAULT 0');
  } catch (error) {
    // Column already exists
  }

  // Migrate: location columns for geolocation feature
  try {
    await db.execAsync('ALTER TABLE plots ADD COLUMN location_type TEXT DEFAULT \'none\'');
  } catch (error) {
    // Column already exists
  }
  try {
    await db.execAsync('ALTER TABLE plots ADD COLUMN latitude REAL');
  } catch (error) {
    // Column already exists
  }
  try {
    await db.execAsync('ALTER TABLE plots ADD COLUMN longitude REAL');
  } catch (error) {
    // Column already exists
  }
  try {
    await db.execAsync('ALTER TABLE plots ADD COLUMN location_accuracy REAL');
  } catch (error) {
    // Column already exists
  }
  try {
    await db.execAsync('ALTER TABLE plots ADD COLUMN polygon_coords TEXT');
  } catch (error) {
    // Column already exists
  }
  try {
    await db.execAsync('ALTER TABLE plots ADD COLUMN calculated_area REAL');
  } catch (error) {
    // Column already exists
  }
  try {
    await db.execAsync('ALTER TABLE plots ADD COLUMN address TEXT');
  } catch (error) {
    // Column already exists
  }
  try {
    await db.execAsync('ALTER TABLE plots ADD COLUMN location_tagged_at TEXT');
  } catch (error) {
    // Column already exists
  }

  // Migrate: weather cache and alerts
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS weather_cache (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      weather_data TEXT NOT NULL,
      forecast_data TEXT,
      fetched_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_weather_cache_location ON weather_cache(latitude, longitude, expires_at);
    
    CREATE TABLE IF NOT EXISTS weather_alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season_code TEXT,
      alert_type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      priority TEXT DEFAULT 'medium',
      is_read INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (season_code) REFERENCES seasons(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_weather_alerts_season ON weather_alerts(season_code, created_at DESC);
  `);

  // Migrate: diary photos for photo diary feature
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS diary_photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season_code TEXT NOT NULL,
      plot_id INTEGER,
      image_uri TEXT NOT NULL,
      thumbnail_uri TEXT,
      caption TEXT,
      farming_stage TEXT,
      days_since_planting INTEGER,
      latitude REAL,
      longitude REAL,
      weather_condition TEXT,
      file_size INTEGER,
      taken_at TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (season_code) REFERENCES seasons(season_code) ON DELETE CASCADE,
      FOREIGN KEY (plot_id) REFERENCES plots(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_diary_photos_season_date ON diary_photos(season_code, taken_at DESC);
  `);

  // Migrate: keluhan tanaman beserta fotonya
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS complaints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season_code TEXT NOT NULL,
      plot_id INTEGER,
      date TEXT NOT NULL,
      symptoms TEXT NOT NULL DEFAULT '',
      note TEXT,
      problem_key TEXT,
      status TEXT NOT NULL DEFAULT 'baru',
      recheck_date TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_complaints_season ON complaints(season_code, date DESC);
    CREATE TABLE IF NOT EXISTS complaint_photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      complaint_id INTEGER NOT NULL,
      image_uri TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_complaint_photos ON complaint_photos(complaint_id);
  `);

  // Migrate: merek obat yang dicatat pengguna; berlaku untuk semua musim
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS pesticide_brands (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      active_ingredient TEXT NOT NULL,
      targets TEXT NOT NULL DEFAULT '',
      registration_no TEXT,
      note TEXT
    );
  `);

  // Migrate: uid per baris agar restore antar-HP tidak bergantung pada ID autoincrement
  for (const table of UID_TABLES) {
    try {
      await db.execAsync(`ALTER TABLE ${table} ADD COLUMN uid TEXT`);
    } catch (error) {
      // Column already exists
    }
  }

  // Migrate: weather and diary settings
  try {
    await db.execAsync("INSERT OR IGNORE INTO settings (key, value) VALUES ('weather_location_mode', 'auto')");
    await db.execAsync("INSERT OR IGNORE INTO settings (key, value) VALUES ('weather_manual_location', '')");
    await db.execAsync("INSERT OR IGNORE INTO settings (key, value) VALUES ('weather_alerts_enabled', '1')");
    await db.execAsync("INSERT OR IGNORE INTO settings (key, value) VALUES ('weather_cache_duration', '30')");
    await db.execAsync("INSERT OR IGNORE INTO settings (key, value) VALUES ('diary_auto_stage', '1')");
    await db.execAsync("INSERT OR IGNORE INTO settings (key, value) VALUES ('diary_compress_images', '1')");
    await db.execAsync("INSERT OR IGNORE INTO settings (key, value) VALUES ('diary_max_photo_size', '2048')");
    await db.execAsync("INSERT OR IGNORE INTO settings (key, value) VALUES ('diary_watermark_enabled', '0')");
  } catch (error) {
    // Settings might already exist
  }
}
