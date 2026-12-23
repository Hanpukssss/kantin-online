module.exports=function migrate(db,file){
  db.exec("PRAGMA busy_timeout=5000");
  if(db.prepare("PRAGMA table_info(orders)").all().some(c=>c.name==="kanal")) return;
  const legacy=db.prepare("SELECT count(*) n FROM users").get().n;
  if(legacy && file!==":memory:"){
    if(!db.prepare("SELECT 1 FROM users JOIN roles ON roles.id=role_id WHERE aktif AND roles.name='owner' AND NOT(username='admin' AND email LIKE '%@kantinreyhan.id')").get() && !(process.env.OWNER_PASSWORD?.length>=12))
      throw new Error('Atur OWNER_PASSWORD minimal 12 karakter sebelum migrasi.');
    db.prepare("VACUUM INTO ?").run(file+".pre-v2-"+Date.now()+".db");
  }
  db.exec("BEGIN IMMEDIATE");
  try{
    db.exec(`
      ALTER TABLE products ADD COLUMN alergen TEXT DEFAULT '';
      ALTER TABLE products ADD COLUMN urutan INTEGER DEFAULT 0;
      ALTER TABLE orders ADD COLUMN kanal TEXT DEFAULT 'lama';
      ALTER TABLE orders ADD COLUMN batas TEXT;
      ALTER TABLE orders ADD COLUMN dibayar TEXT;
      ALTER TABLE orders ADD COLUMN aturan TEXT;
      ALTER TABLE orders ADD COLUMN rekonsiliasi INTEGER DEFAULT 0;
      ALTER TABLE payments ADD COLUMN biaya INTEGER DEFAULT 0;
      CREATE TABLE refunds(order_id INTEGER PRIMARY KEY REFERENCES orders(id), waktu TEXT NOT NULL,
        nominal INTEGER NOT NULL, alasan TEXT NOT NULL, restok INTEGER NOT NULL, user_id INTEGER REFERENCES users(id));
      UPDATE orders SET dibayar=coalesce((SELECT max(waktu) FROM payments WHERE order_id=orders.id),waktu)
        WHERE status_pembayaran='paid';
      UPDATE orders SET rekonsiliasi=1 WHERE (user_id IS NULL AND status_pembayaran='paid')
        OR status_pembayaran IN ('pending','refunded');
      CREATE INDEX holds ON orders(status_pembayaran,batas);
      CREATE INDEX order_lines ON order_items(order_id);
      CREATE INDEX order_payments ON payments(order_id);
      CREATE UNIQUE INDEX queue_day ON orders(date(dibayar,'+7 hours'),nomor_antrean)
        WHERE kanal!='lama' AND dibayar IS NOT NULL;
      DELETE FROM sessions;
      UPDATE users SET aktif=0,password_hash='' WHERE username IN ('admin','kasir','dapur') AND email LIKE '%@kantinreyhan.id';
      COMMIT;
    `);
  } catch(e){db.exec("ROLLBACK"); throw e;}
}
