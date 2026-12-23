const {createHash,randomBytes}=require('node:crypto');

function wib(time=Date.now()){
  return new Date(+new Date(time)+7*3600000).toISOString();
}
function validateSettings(s){
  const hours=s.jam.split(',');
  if(hours.length!==7 || hours.some(h=>h!=='-' && (!/^([01]\d|2[0-3]):[0-5]\d-(([01]\d|2[0-3]):[0-5]\d|24:00)$/.test(h)||h.slice(0,5)>=h.slice(6))))
    throw new Error('Isi jam Senin sampai Minggu, misalnya 07:00-16:00 atau - untuk tutup.');
  if(!/^(tunai|qris|transfer)(,(tunai|qris|transfer))*$/.test(s.metode)) throw new Error('Periksa metode pembayaran.');
  if(s.libur && !/^\d{4}-\d\d-\d\d(,\d{4}-\d\d-\d\d)*$/.test(s.libur)) throw new Error('Gunakan format YYYY-MM-DD untuk libur.');
  for(const k of ['reservasi','batas_menit','biaya_layanan','diskon_mahasiswa_maks','pajak_persen','diskon_mahasiswa_persen']){
    const max=k.endsWith('persen')?100:['reservasi','batas_menit'].includes(k)?1440:1e9;
    if(!(k.endsWith("persen")?/^\d+(\.\d{1,2})?$/:/^\d+$/).test(s[k]) || +s[k]>max || +s.reservasi<1) throw new Error('Periksa nilai '+k);
  }
}
function hours(s,now=Date.now()){
  const jam=s.jam.split(','), libur=s.libur.split(',');
  const result={jam,metode:s.metode.split(','),kontak:s.kontak,reservasi:+s.reservasi,status:s.jeda==='true'?'Pemesanan Dijeda':'Tutup'};
  for(let i=0;i<366;i++){
    const local=wib(now+i*86400000),date=local.slice(0,10);
    const range=jam[(new Date(local).getUTCDay()+6)%7];
    if(range==='-'||libur.includes(date)) continue;
    const [start,end]=range.split('-');
    const mins=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
    const cut=mins(end)-Number(s.batas_menit);
    if(cut<=mins(start)) continue;
    const time=mins(local.slice(11,16));
    if(i===0 && time>=cut) continue;
    if(i===0 && time>=mins(start)){
      if(s.jeda!=='true') result.status='Buka';
    }else result.berikut=date+' '+start+' WIB';
    break;
  }
  return result;
}
function digest(key){
  if(!/^[a-f0-9]{64}$/.test(String(key))) return null;
  return createHash('sha256').update(String(key)).digest('hex');
}
function cleanup(db){
  db.prepare("UPDATE orders SET status_pembayaran='expired' WHERE status_pembayaran='pending' AND batas<=?").run(new Date().toISOString());
  db.exec("UPDATE orders SET nama_pembeli='Anonim',catatan='' WHERE waktu<strftime('%Y-%m-%dT%H:%M:%fZ','now','-30 days') AND (nama_pembeli!='Anonim' OR catatan!='')");
  db.exec("UPDATE customers SET nama='Anonim',catatan='' WHERE date(created_at)<date('now','-30 days') AND (nama!='Anonim' OR catatan!='')");
}
function held(db,id){
  return db.prepare("SELECT coalesce(sum(jumlah),0) n FROM orders JOIN order_items ON orders.id=order_id WHERE product_id=? AND status_pembayaran='pending' AND batas>?").get(id,new Date().toISOString()).n;
}
module.exports={wib,hours,validateSettings,digest,cleanup,held,randomBytes};
