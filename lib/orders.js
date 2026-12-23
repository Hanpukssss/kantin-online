const {AppError,withTransaction,getSettingsMap}=require('./pos-service');
const {logActivity,requireRole}=require('./auth');
const {normalizeConfig,hitungRincian}=require('./hitung');
const {hours,held,digest,randomBytes,wib}=require('./operations');

function check(ok,message,status=400){
  if(!ok) throw new AppError(message,status);
}
function detail(db,id,staff=false){
  const o=db.prepare(`SELECT o.id,nomor_transaksi,nomor_antrean,nama_pembeli,tipe_pesanan,catatan,
    status_pembayaran,status_dapur,subtotal,diskon,pajak,biaya_layanan,total,o.waktu,batas,dibayar,
    r.waktu refund_at, p.metode,p.uang_diterima,p.kembalian
    FROM orders o LEFT JOIN refunds r ON r.order_id=o.id
    LEFT JOIN payments p ON p.order_id=o.id AND p.status!='failed' WHERE o.id=?`).get(id);
  check(o,'Pesanan tidak ditemukan.',404);
  o.items=db.prepare('SELECT nama_snapshot nama,harga_snapshot harga,jumlah,total_item FROM order_items WHERE order_id=?').all(id);
  if(staff){
    const row=db.prepare('SELECT aturan,kanal,rekonsiliasi,u.nama nama_kasir FROM orders o LEFT JOIN users u ON o.user_id=u.id WHERE o.id=?').get(id);
    if(o.diskon && row.aturan) o.normal=hitungRincian(o.items,false,JSON.parse(row.aturan)).total;
    delete row.aturan;
    Object.assign(o,row);
  }else delete o.id;
  return o;
}
function reserve(db,b,user){
  const kanal=user?'kasir':'online',key=digest(b.idempotency_key);
  check(key,'Kunci checkout diperlukan.');
  const old=db.prepare('SELECT * FROM orders WHERE idempotency_key=?').get(key);
  if(old){
    check(old.kanal===kanal && Date.now()-Date.parse(old.waktu)<604800000,'Percobaan tidak berlaku. Hubungi kasir.',410);
    return detail(db,old.id,!!user);
  }
  const s=getSettingsMap(db), service=hours(s);
  check(service.status==='Buka',service.status+' '+(service.berikut||''),409);
  const name=String(b.nama_pembeli||'').trim(),note=String(b.catatan||'').trim();
  check(name && name.length<=60 && note.length<=200 && ['takeaway','dine_in'].includes(b.tipe_pesanan),'Periksa nama, tipe dan catatan.');
  check(Array.isArray(b.items) && b.items.length && b.items.length<=100,'Periksa keranjang.');
  const seen=new Set();
  const items=b.items.map(({id,jumlah,harga,stok})=>{
    check(Number.isInteger(id)&&!seen.has(id)&&Number.isInteger(jumlah)&&jumlah>0&&jumlah<=999,'Jumlah atau produk tidak valid.');
    seen.add(id);
    const p=db.prepare(`SELECT p.nama,p.harga_jual harga,p.harga_modal,i.stok FROM products p JOIN categories c ON c.id=p.category_id
      JOIN inventory i ON i.product_id=p.id WHERE p.id=? AND p.aktif AND c.aktif`).get(id);
    check(p,'Produk tidak tersedia. Periksa keranjang.',409);
    const available=p.stok-held(db,id);
    check(p.harga===harga && jumlah<=available && stok===available,
      p.nama+' kini Rp'+p.harga+', tersedia '+available+'. Periksa ulang keranjang.',409);
    return {...p,id,jumlah};
  });
  const student=b.mahasiswa===true;
  const cfg=normalizeConfig(s),r=hitungRincian(items,student,cfg);
  check(Number.isSafeInteger(r.total)&&r.total===b.total,'Total terbaru Rp'+r.total+'. Periksa ulang.',409);
  const now=Date.now(),deadline=new Date(now+service.reservasi*60000).toISOString();
  const code='KR-'+randomBytes(5).toString('hex').toUpperCase();
  const id=db.prepare(`INSERT INTO orders(nomor_transaksi,user_id,nama_pembeli,mahasiswa,tipe_pesanan,catatan,status_pembayaran,status_dapur,
    subtotal,diskon,pajak,biaya_layanan,total,idempotency_key,waktu,kanal,batas,aturan)
    VALUES(?,?,?,?,?,?,'pending','',?,?,?,?,?,?,?,?,?,?)`).run(code,user?.id??null,name,+student,b.tipe_pesanan,note,
      r.subtotal,r.diskon,r.pajak,r.biaya_layanan,r.total,key,new Date(now).toISOString(),kanal,deadline,JSON.stringify(cfg)).lastInsertRowid;
  for(const i of items) db.prepare(`INSERT INTO order_items(order_id,product_id,nama_snapshot,harga_snapshot,harga_modal_snapshot,jumlah,total_item)
    VALUES(?,?,?,?,?,?,?)`).run(id,i.id,i.nama,i.harga,i.harga_modal,i.jumlah,i.harga*i.jumlah);
  logActivity(db,user,'reservasi',code,kanal);
  return detail(db,id,!!user);
}
function move(db,o,user,sign,reason,now){
  for(const i of db.prepare('SELECT product_id,jumlah FROM order_items WHERE order_id=?').all(o.id)){
    const before=db.prepare('SELECT stok FROM inventory WHERE product_id=?').get(i.product_id).stok;
    const delta=sign*i.jumlah;
    check(before+delta>=0,'Stok kurang. Hubungi pemilik.',409);
    db.prepare('UPDATE inventory SET stok=?,updated_at=? WHERE product_id=?').run(before+delta,now,i.product_id);
    db.prepare(`INSERT INTO stock_movements(product_id,perubahan,stok_sebelum,stok_sesudah,jenis,alasan,referensi,user_id,created_at)
      VALUES(?,?,?,?,?,?,?,?,?)`).run(i.product_id,delta,before,before+delta,sign>0?'refund':'penjualan',reason,o.nomor_transaksi,user.id,now);
  }
}
function active(o){
  check(o && o.status_pembayaran==='pending' && Date.parse(o.batas)>Date.now(),'Reservasi berakhir atau status berubah. Periksa kode, buat ulang jika kedaluwarsa.',409);
}
function pay(db,o,b,user){
  if(o.status_pembayaran==='paid') return detail(db,o.id,true);
  active(o);
  const now=new Date().toISOString(),method=b.metode;
  check(hours(getSettingsMap(db)).metode.includes(method),'Metode tidak aktif.');
  if(b.approved===false){
    logActivity(db,user,'pembayaran_gagal',o.nomor_transaksi,method);
    return detail(db,o.id,true);
  }
  check(b.approved===true,'Konfirmasi penerimaan dana.');
  if(o.diskon && b.diskon==='tolak'){
    check(b.setuju===true,'Pembeli harus menyetujui harga baru.');
    const normal=hitungRincian(detail(db,o.id).items,false,JSON.parse(o.aturan));
    Object.assign(o,normal);
    logActivity(db,user,'diskon_ditolak',o.nomor_transaksi,String(o.total));
  }else check(!o.diskon || b.diskon==='valid','Verifikasi diskon UMM.');
  check(b.total===o.total,'Total berubah. Periksa kembali.',409);
  const cash=method==='tunai', amount=cash?b.uang_diterima:o.total,ref=cash?'':String(b.referensi||'').trim();
  check(Number.isSafeInteger(amount)&&amount>=o.total,'Uang tunai kurang.');
  check(cash||ref,'Masukkan referensi pembayaran.');
  const fee=cash?0:b.biaya??0;
  check(Number.isSafeInteger(fee)&&fee>=0&&fee<=o.total,'Biaya pembayaran tidak valid.');
  const queue=db.prepare("SELECT coalesce(max(nomor_antrean),0)+1 n FROM orders WHERE date(dibayar,'+7 hours')=?").get(wib(now).slice(0,10)).n;
  db.prepare(`INSERT INTO payments(order_id,metode,nominal,uang_diterima,kembalian,status,referensi,verified_by,waktu,biaya)
    VALUES(?,?,?,?,?,'paid',?,?,?,?)`).run(o.id,method,o.total,amount,amount-o.total,ref,user.id,now,fee);
  move(db,o,user,-1,'Lunas',now);
  db.prepare(`UPDATE orders SET status_pembayaran='paid',status_dapur='baru',nomor_antrean=?,dibayar=?,user_id=?,
    diskon=?,pajak=?,total=?,mahasiswa=? WHERE id=?`).run(queue,now,user.id,o.diskon,o.pajak,o.total,+!!o.diskon,o.id);
  logActivity(db,user,'pembayaran',o.nomor_transaksi,method+' '+o.total);
  return detail(db,o.id,true);
}
module.exports=function routes(app,db){
  const cashier=requireRole('owner','kasir'),kitchen=requireRole('owner','dapur');
  const atomic=fn=>(req,res)=>res.json(withTransaction(db,()=>fn(req)));
  const find=id=>{
    const row=db.prepare('SELECT * FROM orders WHERE id=? OR nomor_transaksi=?').get(id,String(id).toUpperCase());
    check(row,'Kode tidak ditemukan.',404);
    return row;
  };
  const privateOrder=req=>{
    const o=db.prepare("SELECT * FROM orders WHERE kanal='online' AND idempotency_key=?").get(digest(req.get('X-Order-Key')));
    check(o && Date.now()-Date.parse(o.waktu)<604800000,'Tautan tidak berlaku. Hubungi kasir.',404);
    return o;
  };
  function cancel(o,reason,user){
    if(o.status_pembayaran==='cancelled') return detail(db,o.id,!!user);
    active(o);
    check(String(reason||'').trim(),'Isi alasan pembatalan.');
    db.prepare("UPDATE orders SET status_pembayaran='cancelled',alasan_batal=? WHERE id=?").run(String(reason),o.id);
    logActivity(db,user,'batal',o.nomor_transaksi,reason);
    return detail(db,o.id,!!user);
  }
  app.post('/api/pesanan',atomic(req=>reserve(db,req.body,null)));
  app.get('/api/pesanan/status',(req,res)=>res.json(detail(db,privateOrder(req).id)));
  app.post('/api/pesanan/batal',atomic(req=>cancel(privateOrder(req),'Pelanggan',null)));
  app.post('/api/orders',cashier,atomic(req=>reserve(db,req.body,req.user)));
  app.get('/api/orders/:id',cashier,(req,res)=>res.json(detail(db,find(req.params.id).id,true)));
  app.post('/api/orders/:id/cancel',cashier,atomic(req=>cancel(find(req.params.id),req.body.alasan,req.user)));
  app.post('/api/payments/:id/verify',cashier,atomic(req=>pay(db,find(req.params.id),req.body,req.user)));
  app.post('/api/orders/:id/refund',requireRole('owner'),atomic(req=>{
    const o=find(req.params.id),{alasan,restok,returned}=req.body;
    if(o.status_pembayaran==='refunded') return detail(db,o.id,true);
    check(o.status_pembayaran==='paid' && !o.rekonsiliasi && returned===true && typeof restok==='boolean' && String(alasan||'').trim(),'Periksa pembayaran, pengembalian, alasan dan keputusan stok.');
    const now=new Date().toISOString();
    db.prepare('INSERT INTO refunds VALUES(?,?,?,?,?,?)').run(o.id,now,o.total,String(alasan),+restok,req.user.id);
    if(restok) move(db,o,req.user,1,String(alasan),now);
    db.prepare("UPDATE orders SET status_pembayaran='refunded' WHERE id=?").run(o.id);
    logActivity(db,req.user,'refund',o.nomor_transaksi,o.total+' '+alasan+' restok='+restok);
    return detail(db,o.id,true);
  }));
  app.get('/api/kitchen/orders',requireRole('owner','dapur','kasir'),(req,res)=>{
    const rows=db.prepare(`SELECT o.id,nomor_transaksi,nomor_antrean,nama_pembeli,tipe_pesanan,catatan,status_dapur,
      dibayar waktu,status_pembayaran FROM orders o LEFT JOIN refunds r ON r.order_id=o.id WHERE rekonsiliasi=0 AND
      ((status_pembayaran='paid' AND (status_dapur!='selesai' OR (? AND date(dibayar,'+7 hours')=date('now','+7 hours'))))
      OR datetime(r.waktu)>datetime('now','-1 day')) ORDER BY dibayar,o.id`).all(+(req.query.include_done==='true'));
    const items=db.prepare('SELECT nama_snapshot nama,jumlah FROM order_items WHERE order_id=?');
    res.json(rows.map(o=>({...o,items:items.all(o.id)})));
  });
  app.patch('/api/kitchen/orders/:id/status',kitchen,atomic(req=>{
    const o=find(req.params.id),next=req.body.status_dapur;
    const steps=['baru','diproses','siap_diambil','selesai'];
    check(o.status_pembayaran==='paid'&&!o.rekonsiliasi && steps.includes(next) && steps.indexOf(next)===steps.indexOf(o.status_dapur)+1,
      'Status terbaru '+o.status_pembayaran+' / '+o.status_dapur,409);
    db.prepare('UPDATE orders SET status_dapur=? WHERE id=?').run(next,o.id);
    logActivity(db,req.user,'ubah_status_dapur',o.nomor_transaksi,next);
    return {status_dapur:next};
  }));
};
