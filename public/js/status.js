const node=id=>document.getElementById(id);
const staff=new URLSearchParams(location.search).get('id');
const headers={'X-Order-Key':location.hash.slice(1)};
const time=t=>new Date(t).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB';
let loading=false;
async function refresh(cancel=false){
  if(loading)return;
  loading=true;
  try{
    const [o,s]=await Promise.all([
      apiJson(staff?'/api/orders/'+encodeURIComponent(staff):'/api/pesanan/'+(cancel?'batal':'status'),
        {method:cancel?'POST':'GET',headers,signal:AbortSignal.timeout(8000)}),
      apiJson('/api/info',{signal:AbortSignal.timeout(8000)})]);
    const paid=o.status_pembayaran==='paid',pending=o.status_pembayaran==='pending';
    const label=labelStatusBayar(o.status_pembayaran).text;
    node('ticket').innerHTML=`<p class="receipt-identity">${escHtml(s.nama_kantin)} · ${escHtml(s.alamat_kantin)}</p>
      <h2>${label}${paid?' · '+labelStatusDapur(o.status_dapur).text:''}</h2>
      <div class="ticketNumber">${paid?'Antrean #'+o.nomor_antrean:escHtml(o.nomor_transaksi)}</div>
      ${pending?'<p>Tunjukkan kode ini dan bayar di kasir sebelum <b>'+time(o.batas)+'</b>.</p>':''}
      ${paid?'<p>'+escHtml(o.nomor_transaksi)+' · Cocokkan nomor antrean saat mengambil pesanan.</p>':''}
      ${o.refund_at?'<p>Dikembalikan '+time(o.refund_at)+'</p>':''}
      <p>${escHtml(o.nama_pembeli)} · ${o.tipe_pesanan==='dine_in'?'Makan di tempat':'Dibawa pulang'}<br>${escHtml(o.catatan)}</p>
      ${o.items.map(i=>'<div class="line">'+i.jumlah+' × '+escHtml(i.nama)+' · '+formatRupiah(i.total_item)+'</div>').join('')}
      <p>Subtotal ${formatRupiah(o.subtotal)} · Diskon ${formatRupiah(o.diskon)} · Pajak ${formatRupiah(o.pajak)} · Layanan ${formatRupiah(o.biaya_layanan)}</p>
      <h2>Total ${formatRupiah(o.total)}</h2>
      ${o.dibayar?time(o.dibayar)+' · '+escHtml(o.metode||'')+' · Diterima '+formatRupiah(o.uang_diterima)+' · Kembali '+formatRupiah(o.kembalian):''}`;
    node('print').hidden=!o.dibayar;
    node('cancel').hidden=!pending||!!staff;
    node('sync').textContent=(staff?'':'Tautan privat berlaku 7 hari. ')+'Diperbarui '+time(Date.now());
    node('error').textContent='';
  }catch(e){
    node('error').textContent=e.status?e.message:'Koneksi terputus. Segarkan untuk memeriksa status terbaru.';
    if([401,403,404].includes(e.status)){
      node('ticket').replaceChildren();
      node('sync').textContent='';
      node('cancel').hidden=node('print').hidden=true;
    }
  }finally{loading=false}
}
node('refresh').onclick=()=>refresh();
node('copy').hidden=!!staff;
node('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(location.href);node('copy').textContent='Tautan tersalin'}
  catch{prompt('Salin tautan privat',location.href)}
};
node('print').onclick=()=>window.print();
node('cancel').onclick=()=>{if(confirm('Batalkan pesanan ini?'))refresh(true)};
document.onvisibilitychange=()=>{if(!document.hidden)refresh()};
setInterval(()=>{if(!document.hidden)refresh()},5000);
refresh();
