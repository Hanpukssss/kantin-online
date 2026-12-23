const {wib}=require('./operations');
const {logActivity,requireRole}=require('./auth');
function buildReportData(db,{dari='',sampai=''}={}){
  const inRange=date=>(!dari||date>=dari)&&(!sampai||date<=sampai);
  const r={jumlah_pesanan:0,total_item_terjual:0,total_subtotal:0,total_diskon:0,total_pajak:0,total_biaya_layanan:0,
    biaya_pembayaran:0,refund:0,refund_produk:0,refund_pajak:0,refund_layanan:0,pendapatan:0,modal:0,modal_kosong:0,
    online:0,kasir:0,lama:0,tertunda:0,perlu_rekonsiliasi:0,transaksi:[]};
  const days=new Map(),products=new Map();
  const items=db.prepare('SELECT * FROM order_items WHERE order_id=?');
  const rows=db.prepare(`SELECT o.*,p.metode,p.biaya,p.nominal,u.username,r.waktu kembali,r.restok,r.alasan
    FROM orders o LEFT JOIN payments p ON p.id=(SELECT max(id) FROM payments WHERE order_id=o.id AND status!='failed')
    LEFT JOIN users u ON u.id=coalesce(p.verified_by,o.user_id)
    LEFT JOIN refunds r ON r.order_id=o.id ORDER BY o.id DESC`).all();
  for(const o of rows){
    function event(time,jenis,nominal){
      const tanggal=wib(time).slice(0,10);
      if(!inRange(tanggal)) return;
      const selisih=jenis==='Lunas'?nominal-o.total:0;
      r.transaksi.push({kode:o.nomor_transaksi,wib:wib(time).slice(0,19).replace('T',' '),jenis,kanal:o.kanal,
        metode:o.metode||'-',kasir:o.username||'-',nominal,selisih,alasan:jenis==='Refund'?o.alasan:''});
      if(jenis==='Periksa'||selisih) r.perlu_rekonsiliasi++;
      if(jenis==='Tertunda') r.tertunda++;
      if(!['Lunas','Refund'].includes(jenis)) return;
      const day=days.get(tanggal)||{tanggal,omzet:0,transaksi:0};
      day.omzet+=nominal;
      days.set(tanggal,day);
      r.pendapatan+=nominal;
      r[o.kanal]+=nominal;
      const paid=jenis==='Lunas';
      if(paid){
        day.transaksi++;
        r.jumlah_pesanan++;
        r.total_subtotal+=o.subtotal;
        r.total_diskon+=o.diskon;
        r.total_pajak+=o.pajak;
        r.total_biaya_layanan+=o.biaya_layanan;
        r.biaya_pembayaran+=o.biaya||0;
      }else{
        r.refund+=o.total;
        r.refund_produk+=o.subtotal-o.diskon;
        r.refund_pajak+=o.pajak;
        r.refund_layanan+=o.biaya_layanan;
      }
      for(const i of items.all(o.id)){
        if(!i.harga_modal_snapshot) r.modal_kosong++;
        r.modal+=(paid?1:-o.restok)*i.harga_modal_snapshot*i.jumlah;
        if(!paid) continue;
        r.total_item_terjual+=i.jumlah;
        const nama=i.nama_snapshot,p=products.get(nama)||{nama,jumlah:0,omzet_item:0};
        p.jumlah+=i.jumlah;
        p.omzet_item+=i.total_item;
        products.set(nama,p);
      }
    }
    if(o.rekonsiliasi) event(o.waktu,'Periksa',o.total);
    else if(o.status_pembayaran==='pending') event(o.waktu,'Tertunda',o.total);
    else if(o.dibayar){
      event(o.dibayar,'Lunas',o.nominal??0);
      if(o.kembali) event(o.kembali,'Refund',-o.total);
    }
  }
  r.total_pengeluaran=db.prepare("SELECT coalesce(sum(nominal),0) n FROM expenses WHERE tanggal BETWEEN ? AND ?").get(dari||'',sampai||'9999-12-31').n;
  r.produk_bersih=r.total_subtotal-r.total_diskon-r.refund_produk;
  r.laba_kotor=r.produk_bersih-r.modal;
  r.laba_bersih=r.laba_kotor-r.total_pengeluaran;
  r.harian=Array.from(days.values()).sort((a,b)=>a.tanggal.localeCompare(b.tanggal));
  r.produk_terlaris=Array.from(products.values()).sort((a,b)=>b.jumlah-a.jumlah);
  return r;
}
function reports(app,db){
  app.get(['/api/laporan','/api/laporan/export.csv'],requireRole('owner'),(req,res)=>{
    const {dari='',sampai=''}=req.query;
    if([dari,sampai].some(v=>typeof v!=='string'||(v&&!/^\d{4}-\d{2}-\d{2}$/.test(v)))||(dari&&sampai&&dari>sampai))
      return res.status(400).json({error:'Rentang tanggal tidak valid.'});
    const report=buildReportData(db,{dari,sampai});
    if(!req.path.endsWith('.csv')) return res.json(report);
    const escape=v=>'"'+String(v).replace(/^[=+@\-\s]/,m=>typeof v==='number'?m:"'"+m).replaceAll('"','""')+'"';
    const rows=Object.entries(report).filter(([,v])=>typeof v==='number');
    if(report.transaksi.length) rows.push([],Object.keys(report.transaksi[0]),...report.transaksi.map(Object.values));
    logActivity(db,req.user,'unduh_laporan','CSV');
    res.attachment('laporan.csv').send('\ufeff'+rows.map(row=>row.map(escape).join(',')).join('\r\n'));
  });
}
module.exports={reports,buildReportData};
